import crypto from 'node:crypto';
import type { CommerceServices } from '@twiggy/database';
import type { ToolCallTraceEntry, Diet } from '@twiggy/shared';

export interface ToolExecutionContext {
  userId: string;
  traces: ToolCallTraceEntry[];
  onTrace?: (trace: ToolCallTraceEntry) => void;
}

/**
 * Shared agent tool registry backed directly by CommerceServices.
 * NEVER accepts user_id from the LLM — always injects verified ctx.userId.
 */
export class AgentToolRegistry {
  constructor(private readonly commerce: CommerceServices) {}

  private async runTraced<T>(
    ctx: ToolExecutionContext,
    toolName: string,
    args: Record<string, unknown>,
    fn: () => Promise<T>,
    summarize: (result: T) => string,
  ): Promise<T> {
    const start = Date.now();
    try {
      const result = await fn();
      const entry: ToolCallTraceEntry = {
        id: crypto.randomUUID().slice(0, 8),
        toolName,
        args,
        ok: true,
        durationMs: Date.now() - start,
        summary: summarize(result),
        timestamp: new Date().toISOString(),
      };
      ctx.traces.push(entry);
      ctx.onTrace?.(entry);
      return result;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      const entry: ToolCallTraceEntry = {
        id: crypto.randomUUID().slice(0, 8),
        toolName,
        args,
        ok: false,
        durationMs: Date.now() - start,
        summary: `Error: ${message}`,
        timestamp: new Date().toISOString(),
      };
      ctx.traces.push(entry);
      ctx.onTrace?.(entry);
      throw err;
    }
  }

  async searchRestaurants(
    ctx: ToolExecutionContext,
    params: {
      query?: string;
      city?: string;
      cuisine?: string;
      diet?: Diet;
      jain?: boolean;
      maxPrice?: number;
      minRating?: number;
      openOnly?: boolean;
      maxEtaMinutes?: number;
      limit?: number;
    },
    userAllergens: string[],
  ) {
    return this.runTraced(
      ctx,
      'search_restaurants',
      params as Record<string, unknown>,
      async () => {
        const profile = await this.commerce.profile.getProfile(ctx.userId);
        return this.commerce.restaurants.searchRestaurants(params, {
          city: params.city ?? profile.city,
          lat: profile.defaultLocation?.lat ?? null,
          lng: profile.defaultLocation?.lng ?? null,
          diet: params.diet,
          allergens: userAllergens,
        });
      },
      (res) => `Found ${res.total} matching restaurant(s)`,
    );
  }

  async getMenu(
    ctx: ToolExecutionContext,
    restaurantId: string,
    filters: {
      query?: string;
      diet?: Diet;
      jain?: boolean;
      maxPrice?: number;
      minSpice?: number;
      maxSpice?: number;
      excludeAllergens?: string[];
      availableOnly?: boolean;
    },
  ) {
    return this.runTraced(
      ctx,
      'get_menu',
      { restaurantId, ...filters },
      async () => {
        const profile = await this.commerce.profile.getProfile(ctx.userId);
        return this.commerce.restaurants.getMenu(restaurantId, filters, {
          city: profile.city,
          lat: profile.defaultLocation?.lat ?? null,
          lng: profile.defaultLocation?.lng ?? null,
        });
      },
      (res) => `${res.restaurant.name}: ${res.total} dish(es)`,
    );
  }

  async addToCart(
    ctx: ToolExecutionContext,
    dishId: string,
    quantity = 1,
    replaceIfDifferentRestaurant = false,
  ) {
    return this.runTraced(
      ctx,
      'add_to_cart',
      { dishId, quantity, replaceIfDifferentRestaurant },
      () =>
        this.commerce.cart.addItem(ctx.userId, {
          dishId,
          quantity,
          replaceIfDifferentRestaurant,
        }),
      (cart) => `Cart now has ${cart.itemCount} item(s), total ₹${cart.pricing.total.toFixed(2)}`,
    );
  }

  async updateCartItem(ctx: ToolExecutionContext, itemId: string, quantity: number) {
    return this.runTraced(
      ctx,
      'update_cart_item',
      { itemId, quantity },
      () => this.commerce.cart.updateItem(ctx.userId, itemId, { quantity }),
      (cart) => `Updated cart: ${cart.itemCount} item(s), total ₹${cart.pricing.total.toFixed(2)}`,
    );
  }

  async removeCartItem(ctx: ToolExecutionContext, itemId: string) {
    return this.runTraced(
      ctx,
      'remove_cart_item',
      { itemId },
      () => this.commerce.cart.removeItem(ctx.userId, itemId),
      (cart) => `Removed item; cart has ${cart.itemCount} item(s)`,
    );
  }

  async viewCart(ctx: ToolExecutionContext) {
    return this.runTraced(
      ctx,
      'view_cart',
      {},
      () => this.commerce.cart.getCart(ctx.userId),
      (cart) => `${cart.itemCount} item(s), ₹${cart.pricing.total.toFixed(2)}`,
    );
  }

  async previewOrder(
    ctx: ToolExecutionContext,
    params: {
      maxBudget?: number;
      maxEtaMinutes?: number;
      dietOverride?: Diet;
      extraAllergens?: string[];
      highValueConfirmed?: boolean;
    },
  ) {
    return this.runTraced(
      ctx,
      'preview_order',
      params as Record<string, unknown>,
      () => this.commerce.orders.previewOrder(ctx.userId, params),
      (p) => `Previewed ₹${p.pricing.total.toFixed(2)} (confirmation ${p.confirmationId.slice(0, 12)}…)`,
    );
  }

  async placeOrder(
    ctx: ToolExecutionContext,
    confirmationId: string,
    highValueConfirmed?: boolean,
  ) {
    return this.runTraced(
      ctx,
      'place_order',
      { confirmationId: `${confirmationId.slice(0, 12)}…`, highValueConfirmed: Boolean(highValueConfirmed) },
      () => this.commerce.orders.placeOrder(ctx.userId, { confirmationId, highValueConfirmed }),
      (o) => `Order ${o.id} placed (${o.status})`,
    );
  }

  async trackOrder(ctx: ToolExecutionContext, orderId?: string) {
    return this.runTraced(
      ctx,
      'track_order',
      { orderId },
      async () => {
        if (orderId) return this.commerce.orders.getOrder(ctx.userId, orderId);
        const list = await this.commerce.orders.listOrders(ctx.userId);
        return list[0] ?? null;
      },
      (o) => (o ? `${o.id}: ${o.status}` : 'No orders found'),
    );
  }

  async cancelOrder(ctx: ToolExecutionContext, orderId: string, reason?: string) {
    return this.runTraced(
      ctx,
      'cancel_order',
      { orderId, reason },
      () => this.commerce.orders.cancelOrder(ctx.userId, orderId, { reason }),
      (o) => `Cancelled order ${o.id}`,
    );
  }
}
