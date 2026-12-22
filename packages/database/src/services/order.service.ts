import crypto from 'node:crypto';
import { CITY_CENTERS, loadConfig, ORDER_STATUS_SEQUENCE, type AppConfig } from '@twiggy/config';
import {
  calculateETA,
  calculatePriceBreakdown,
  CancelOrderSchema,
  ConflictError,
  ForbiddenError,
  normalizeAllergens,
  NotFoundError,
  PlaceOrderSchema,
  PolicyError,
  PreviewOrderSchema,
  resolveStricterDiet,
  roundMoney,
  validateCart,
  validateOrderConfirmation,
  ValidationError,
  type Diet,
} from '@twiggy/shared';
import type { PrismaClient } from '@prisma/client';
import type { OrderEventBus } from './events.service.js';
import type { ProfileService } from './profile.service.js';

export interface CartSnapshotLine {
  dishId: string;
  dishName: string;
  vegType: string;
  jainFriendly: boolean;
  allergens: string[];
  quantity: number;
  unitPrice: number;
  lineTotal: number;
}

function computeCartHash(restaurantId: string, lines: CartSnapshotLine[]): string {
  const canonical = [...lines]
    .sort((a, b) => a.dishId.localeCompare(b.dishId))
    .map((l) => `${l.dishId}:${l.quantity}:${l.unitPrice.toFixed(2)}`);
  return crypto
    .createHash('sha256')
    .update(`${restaurantId}|${canonical.join(';')}`)
    .digest('hex');
}

export class OrderService {
  private readonly config: AppConfig;

  constructor(
    private readonly prisma: PrismaClient,
    private readonly profileService: ProfileService,
    private readonly eventBus: OrderEventBus,
    config?: AppConfig,
  ) {
    this.config = config ?? loadConfig();
  }

  async previewOrder(userId: string, rawInput: unknown = {}) {
    const parsed = PreviewOrderSchema.safeParse(rawInput ?? {});
    if (!parsed.success) {
      throw new ValidationError('Invalid preview_order payload', parsed.error.flatten());
    }
    const input = parsed.data;

    const cart = await this.prisma.cart.findUnique({
      where: { userId },
      include: {
        restaurant: true,
        items: {
          include: { dish: true },
          orderBy: { createdAt: 'asc' },
        },
      },
    });

    if (!cart || cart.items.length === 0 || !cart.restaurant) {
      throw new PolicyError('Cart is empty. Add at least one valid dish before previewing.', [
        { code: 'EMPTY_CART', severity: 'error', message: 'Cart is empty.' },
      ]);
    }

    const profile = await this.profileService.getProfile(userId);
    const location = input.deliveryLocationId
      ? profile.locations.find((l) => l.id === input.deliveryLocationId)
      : profile.defaultLocation;

    const effectiveDiet = resolveStricterDiet(profile.diet as Diet, input.dietOverride);
    const effectiveAllergens = normalizeAllergens([
      ...profile.allergens,
      ...(input.extraAllergens ?? []),
    ]);

    const snapshotLines: CartSnapshotLine[] = cart.items.map((ci) => ({
      dishId: ci.dish.id,
      dishName: ci.dish.name,
      vegType: ci.dish.vegType,
      jainFriendly: ci.dish.jainFriendly,
      allergens: ci.dish.allergens,
      quantity: ci.quantity,
      unitPrice: roundMoney(ci.dish.price),
      lineTotal: roundMoney(ci.dish.price * ci.quantity),
    }));

    const subtotal = roundMoney(snapshotLines.reduce((acc, l) => acc + l.lineTotal, 0));
    const breakdown = calculatePriceBreakdown(subtotal, {
      deliveryFee: this.config.DELIVERY_FEE_INR,
      platformFee: this.config.PLATFORM_FEE_INR,
      taxRate: this.config.TAX_RATE,
    });

    const maxPrep = Math.max(...cart.items.map((ci) => ci.dish.prepMinutes));
    const eta = calculateETA({
      prepMinutes: maxPrep,
      restaurantLat: cart.restaurant.lat,
      restaurantLng: cart.restaurant.lng,
      userLat: location?.lat ?? null,
      userLng: location?.lng ?? null,
      city: location?.city ?? profile.city,
    });

    const effectiveBudget =
      input.maxBudget !== undefined
        ? profile.budget !== null
          ? Math.min(input.maxBudget, profile.budget)
          : input.maxBudget
        : profile.budget;

    const policy = validateCart({
      items: cart.items.map((ci) => ({
        dish: {
          id: ci.dish.id,
          name: ci.dish.name,
          vegType: ci.dish.vegType,
          jainFriendly: ci.dish.jainFriendly,
          allergens: ci.dish.allergens,
          allergenStatus: ci.dish.allergenStatus,
          price: ci.dish.price,
          isAvailable: ci.dish.isAvailable,
          restaurantId: ci.dish.restaurantId,
        },
        quantity: ci.quantity,
      })),
      restaurant: {
        id: cart.restaurant.id,
        name: cart.restaurant.name,
        isOpen: cart.restaurant.isOpen,
        city: cart.restaurant.city,
      },
      profileDiet: profile.diet as Diet,
      turnDiet: input.dietOverride,
      userAllergens: profile.allergens,
      extraAllergens: input.extraAllergens,
      breakdown,
      maxBudget: effectiveBudget,
      highValueThreshold: this.config.HIGH_VALUE_THRESHOLD_INR,
      highValueConfirmed: input.highValueConfirmed ?? false,
      eta,
      maxEtaMinutes: input.maxEtaMinutes,
    });

    // If only error is HIGH_VALUE_CONFIRMATION_REQUIRED, we still return a preview with warning flag
    // so the UI/agent can show the exact total and ask for explicit second confirmation.
    const nonHighValueErrors = policy.violations.filter(
      (v) => v.code !== 'HIGH_VALUE_CONFIRMATION_REQUIRED',
    );
    const highValueRequired = breakdown.total > this.config.HIGH_VALUE_THRESHOLD_INR;

    if (nonHighValueErrors.length > 0) {
      throw new PolicyError(
        nonHighValueErrors.map((v) => v.message).join(' '),
        nonHighValueErrors,
      );
    }

    const cartHash = computeCartHash(cart.restaurant.id, snapshotLines);
    const confirmationId = `cnf_${crypto.randomBytes(24).toString('hex')}`;
    const expiresAt = new Date(Date.now() + this.config.ORDER_CONFIRMATION_TTL_SECONDS * 1000);

    const deliveryCity = location?.city ?? profile.city;
    const deliveryAddress =
      location?.addressLine ||
      CITY_CENTERS[deliveryCity]?.label ||
      `${deliveryCity} (city center estimate)`;

    await this.prisma.orderConfirmation.create({
      data: {
        id: confirmationId,
        userId,
        restaurantId: cart.restaurant.id,
        cartHash,
        snapshotJson: {
          restaurantName: cart.restaurant.name,
          deliveryAddress,
          deliveryCity,
          items: snapshotLines,
        } as unknown as object,
        subtotal: breakdown.subtotal,
        deliveryFee: breakdown.deliveryFee,
        platformFee: breakdown.platformFee,
        tax: breakdown.tax,
        total: breakdown.total,
        etaMinutes: eta.etaMinutes,
        effectiveDiet,
        effectiveAllergens,
        maxBudget: effectiveBudget,
        maxEtaMinutes: input.maxEtaMinutes ?? null,
        highValueRequired,
        highValueConfirmed: input.highValueConfirmed ?? false,
        expiresAt,
      },
    });

    return {
      confirmationId,
      expiresAt: expiresAt.toISOString(),
      requiresAdditionalConfirmation: highValueRequired && !(input.highValueConfirmed ?? false),
      highValueThreshold: this.config.HIGH_VALUE_THRESHOLD_INR,
      restaurant: {
        id: cart.restaurant.id,
        name: cart.restaurant.name,
        city: cart.restaurant.city,
        isOpen: cart.restaurant.isOpen,
      },
      items: snapshotLines,
      pricing: breakdown,
      eta,
      deliveryAddress,
      deliveryCity,
      safety: {
        effectiveDiet,
        effectiveAllergens,
        allChecksPassed: policy.valid,
        warnings: policy.warnings,
      },
    };
  }

  async placeOrder(userId: string, rawInput: unknown) {
    const parsed = PlaceOrderSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new ValidationError('Invalid place_order payload. confirmationId is required.', parsed.error.flatten());
    }
    const { confirmationId, highValueConfirmed } = parsed.data;
    const now = new Date();

    const created = await this.prisma.$transaction(async (tx) => {
      const confirmation = await tx.orderConfirmation.findUnique({
        where: { id: confirmationId },
      });

      if (!confirmation) {
        const res = validateOrderConfirmation({
          exists: false,
          authenticatedUserId: userId,
          now,
        });
        throw new PolicyError(res.violations[0]!.message, res.violations, 400);
      }

      if (confirmation.userId !== userId) {
        const res = validateOrderConfirmation({
          exists: true,
          confirmationUserId: confirmation.userId,
          authenticatedUserId: userId,
          now,
        });
        throw new ForbiddenError(res.violations[0]!.message, res.violations);
      }

      if (confirmation.consumedAt) {
        const res = validateOrderConfirmation({
          exists: true,
          confirmationUserId: confirmation.userId,
          authenticatedUserId: userId,
          consumedAt: confirmation.consumedAt,
          now,
        });
        throw new PolicyError(res.violations[0]!.message, res.violations, 409);
      }

      if (confirmation.expiresAt.getTime() <= now.getTime()) {
        const res = validateOrderConfirmation({
          exists: true,
          confirmationUserId: confirmation.userId,
          authenticatedUserId: userId,
          expiresAt: confirmation.expiresAt,
          now,
        });
        throw new PolicyError(res.violations[0]!.message, res.violations, 400);
      }

      const cart = await tx.cart.findUnique({
        where: { userId },
        include: {
          restaurant: true,
          items: { include: { dish: true } },
        },
      });

      if (!cart || cart.items.length === 0 || !cart.restaurant) {
        throw new PolicyError('Cart is empty or changed after preview.', [
          { code: 'EMPTY_CART', severity: 'error', message: 'Cart is empty.' },
        ]);
      }

      const currentLines: CartSnapshotLine[] = cart.items.map((ci) => ({
        dishId: ci.dish.id,
        dishName: ci.dish.name,
        vegType: ci.dish.vegType,
        jainFriendly: ci.dish.jainFriendly,
        allergens: ci.dish.allergens,
        quantity: ci.quantity,
        unitPrice: roundMoney(ci.dish.price),
        lineTotal: roundMoney(ci.dish.price * ci.quantity),
      }));

      const currentHash = computeCartHash(cart.restaurant.id, currentLines);
      const currentSubtotal = roundMoney(currentLines.reduce((acc, l) => acc + l.lineTotal, 0));
      const breakdown = calculatePriceBreakdown(currentSubtotal, {
        deliveryFee: this.config.DELIVERY_FEE_INR,
        platformFee: this.config.PLATFORM_FEE_INR,
        taxRate: this.config.TAX_RATE,
      });

      const confirmationCheck = validateOrderConfirmation({
        exists: true,
        confirmationUserId: confirmation.userId,
        authenticatedUserId: userId,
        expiresAt: confirmation.expiresAt,
        consumedAt: confirmation.consumedAt,
        snapshotHash: confirmation.cartHash,
        currentCartHash: currentHash,
        snapshotTotal: confirmation.total,
        currentTotal: breakdown.total,
        now,
      });

      if (!confirmationCheck.valid) {
        const isConflict = confirmationCheck.violations.some(
          (v) => v.code === 'CONFIRMATION_CONSUMED' || v.code === 'CART_MODIFIED',
        );
        throw new PolicyError(
          confirmationCheck.violations.map((v) => v.message).join(' '),
          confirmationCheck.violations,
          isConflict ? 409 : 400,
        );
      }

      // Re-run all live safety rules inside the transaction
      const profile = await tx.userProfile.findUnique({ where: { userId } });
      const defaultLocation = await tx.deliveryLocation.findFirst({
        where: { userId, isDefault: true },
      });
      const maxPrep = Math.max(...cart.items.map((ci) => ci.dish.prepMinutes));
      const eta = calculateETA({
        prepMinutes: maxPrep,
        restaurantLat: cart.restaurant.lat,
        restaurantLng: cart.restaurant.lng,
        userLat: defaultLocation?.lat ?? null,
        userLng: defaultLocation?.lng ?? null,
        city: defaultLocation?.city ?? profile?.city ?? cart.restaurant.city,
      });

      const effectiveHighValueConfirmed =
        Boolean(highValueConfirmed) || confirmation.highValueConfirmed;

      const cartValidation = validateCart({
        items: cart.items.map((ci) => ({
          dish: {
            id: ci.dish.id,
            name: ci.dish.name,
            vegType: ci.dish.vegType,
            jainFriendly: ci.dish.jainFriendly,
            allergens: ci.dish.allergens,
            allergenStatus: ci.dish.allergenStatus,
            price: ci.dish.price,
            isAvailable: ci.dish.isAvailable,
            restaurantId: ci.dish.restaurantId,
          },
          quantity: ci.quantity,
        })),
        restaurant: {
          id: cart.restaurant.id,
          name: cart.restaurant.name,
          isOpen: cart.restaurant.isOpen,
          city: cart.restaurant.city,
        },
        profileDiet: (profile?.diet ?? 'veg') as Diet,
        turnDiet: confirmation.effectiveDiet as Diet,
        userAllergens: profile?.allergens ?? [],
        extraAllergens: confirmation.effectiveAllergens,
        breakdown,
        maxBudget: confirmation.maxBudget,
        highValueThreshold: this.config.HIGH_VALUE_THRESHOLD_INR,
        highValueConfirmed: effectiveHighValueConfirmed,
        eta,
        maxEtaMinutes: confirmation.maxEtaMinutes,
      });

      if (!cartValidation.valid) {
        throw new PolicyError(
          cartValidation.violations.map((v) => v.message).join(' '),
          cartValidation.violations,
        );
      }

      // ATOMIC single-use consume guard prevents replay & concurrent double-placement
      const consumed = await tx.orderConfirmation.updateMany({
        where: {
          id: confirmationId,
          userId,
          consumedAt: null,
          expiresAt: { gt: now },
        },
        data: {
          consumedAt: now,
          highValueConfirmed: effectiveHighValueConfirmed,
        },
      });

      if (consumed.count !== 1) {
        throw new ConflictError(
          'Order confirmation ID has already been consumed or expired. Replay rejected.',
        );
      }

      const snap = confirmation.snapshotJson as {
        deliveryAddress?: string;
        deliveryCity?: string;
      };
      const orderId = `ORD-${Date.now().toString(36).toUpperCase()}-${crypto
        .randomBytes(3)
        .toString('hex')
        .toUpperCase()}`;

      const order = await tx.order.create({
        data: {
          id: orderId,
          userId,
          restaurantId: cart.restaurant.id,
          confirmationId,
          status: 'PLACED',
          subtotal: breakdown.subtotal,
          deliveryFee: breakdown.deliveryFee,
          platformFee: breakdown.platformFee,
          tax: breakdown.tax,
          total: breakdown.total,
          etaMinutes: eta.etaMinutes,
          travelMinutes: eta.travelMinutes,
          prepMinutes: eta.prepMinutes,
          distanceKm: eta.distanceKm,
          locationSource: eta.locationSource,
          deliveryAddress: snap.deliveryAddress ?? `${profile?.city ?? cart.restaurant.city}`,
          deliveryCity: snap.deliveryCity ?? profile?.city ?? cart.restaurant.city,
          effectiveDiet: confirmation.effectiveDiet,
          effectiveAllergens: confirmation.effectiveAllergens,
          items: {
            create: currentLines.map((l) => ({
              dishId: l.dishId,
              dishName: l.dishName,
              vegType: l.vegType,
              jainFriendly: l.jainFriendly,
              allergens: l.allergens,
              unitPrice: l.unitPrice,
              quantity: l.quantity,
              lineTotal: l.lineTotal,
            })),
          },
          events: {
            create: {
              status: 'PLACED',
              message: `Order placed at ${cart.restaurant.name}. Total payable: ₹${breakdown.total.toFixed(2)}.`,
              actor: 'user',
            },
          },
        },
        include: {
          restaurant: true,
          items: true,
          events: { orderBy: { createdAt: 'asc' } },
        },
      });

      // Clear cart atomically
      await tx.cartItem.deleteMany({ where: { cartId: cart.id } });
      await tx.cart.update({
        where: { id: cart.id },
        data: { restaurantId: null },
      });

      return order;
    });

    const initialEvent = created.events[0];
    if (initialEvent) {
      this.eventBus.publish({
        orderId: created.id,
        userId,
        status: initialEvent.status,
        message: initialEvent.message,
        actor: initialEvent.actor,
        createdAt: initialEvent.createdAt.toISOString(),
      });
    }

    return this.formatOrder(created);
  }

  async listOrders(userId: string) {
    const orders = await this.prisma.order.findMany({
      where: { userId },
      include: {
        restaurant: true,
        items: true,
        events: { orderBy: { createdAt: 'asc' } },
      },
      orderBy: { createdAt: 'desc' },
    });
    return orders.map((o) => this.formatOrder(o));
  }

  async getOrder(userId: string, orderId: string) {
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      include: {
        restaurant: true,
        items: true,
        events: { orderBy: { createdAt: 'asc' } },
      },
    });
    if (!order || order.userId !== userId) {
      throw new NotFoundError(`Order "${orderId}" not found`);
    }
    return this.formatOrder(order);
  }

  async cancelOrder(userId: string, orderId: string, rawInput: unknown = {}) {
    const parsed = CancelOrderSchema.safeParse(rawInput ?? {});
    if (!parsed.success) {
      throw new ValidationError('Invalid cancel payload', parsed.error.flatten());
    }
    const reason = parsed.data.reason?.trim() || 'Cancelled by user';

    const updated = await this.prisma.$transaction(async (tx) => {
      const order = await tx.order.findUnique({ where: { id: orderId } });
      if (!order || order.userId !== userId) {
        throw new NotFoundError(`Order "${orderId}" not found`);
      }

      if (order.status === 'CANCELLED') {
        throw new ConflictError('Order is already cancelled.');
      }
      if (['OUT_FOR_DELIVERY', 'DELIVERED'].includes(order.status)) {
        throw new ConflictError(
          `Order cannot be cancelled once it is ${order.status.replaceAll('_', ' ')}.`,
        );
      }

      await tx.order.update({
        where: { id: orderId },
        data: { status: 'CANCELLED', cancelReason: reason },
      });

      const evt = await tx.orderEvent.create({
        data: {
          orderId,
          status: 'CANCELLED',
          message: `Order cancelled: ${reason}`,
          actor: 'user',
        },
      });

      const refreshed = await tx.order.findUniqueOrThrow({
        where: { id: orderId },
        include: {
          restaurant: true,
          items: true,
          events: { orderBy: { createdAt: 'asc' } },
        },
      });

      return { refreshed, evt };
    });

    this.eventBus.publish({
      orderId: updated.refreshed.id,
      userId,
      status: updated.evt.status,
      message: updated.evt.message,
      actor: updated.evt.actor,
      createdAt: updated.evt.createdAt.toISOString(),
    });

    return this.formatOrder(updated.refreshed);
  }

  /**
   * Advances an order one step through PLACED -> ACCEPTED -> PREPARING -> OUT_FOR_DELIVERY -> DELIVERED.
   * Used by the order-status simulator endpoint & live SSE tracking demo.
   */
  async advanceOrderStatus(userId: string, orderId: string, targetStatus?: string) {
    const updated = await this.prisma.$transaction(async (tx) => {
      const order = await tx.order.findUnique({ where: { id: orderId } });
      if (!order || order.userId !== userId) {
        throw new NotFoundError(`Order "${orderId}" not found`);
      }
      if (order.status === 'CANCELLED' || order.status === 'DELIVERED') {
        throw new ConflictError(`Order in terminal state "${order.status}" cannot advance.`);
      }

      const currentIdx = ORDER_STATUS_SEQUENCE.indexOf(
        order.status as (typeof ORDER_STATUS_SEQUENCE)[number],
      );
      const nextStatus =
        targetStatus &&
        ORDER_STATUS_SEQUENCE.includes(targetStatus as (typeof ORDER_STATUS_SEQUENCE)[number])
          ? targetStatus
          : ORDER_STATUS_SEQUENCE[currentIdx + 1];

      if (!nextStatus) {
        throw new ConflictError('No further lifecycle status available.');
      }

      const statusMessages: Record<string, string> = {
        ACCEPTED: 'Restaurant accepted your order and confirmed ingredient safety.',
        PREPARING: 'Chef has started preparing your order.',
        OUT_FOR_DELIVERY: 'Delivery partner picked up your order and is on the way!',
        DELIVERED: 'Order delivered. Enjoy your meal!',
      };

      await tx.order.update({
        where: { id: orderId },
        data: { status: nextStatus },
      });

      const evt = await tx.orderEvent.create({
        data: {
          orderId,
          status: nextStatus,
          message: statusMessages[nextStatus] ?? `Status updated to ${nextStatus}`,
          actor: 'simulator',
        },
      });

      const refreshed = await tx.order.findUniqueOrThrow({
        where: { id: orderId },
        include: {
          restaurant: true,
          items: true,
          events: { orderBy: { createdAt: 'asc' } },
        },
      });

      return { refreshed, evt };
    });

    this.eventBus.publish({
      orderId: updated.refreshed.id,
      userId,
      status: updated.evt.status,
      message: updated.evt.message,
      actor: updated.evt.actor,
      createdAt: updated.evt.createdAt.toISOString(),
    });

    return this.formatOrder(updated.refreshed);
  }

  private formatOrder(order: {
    id: string;
    restaurantId: string;
    confirmationId: string;
    status: string;
    subtotal: number;
    deliveryFee: number;
    platformFee: number;
    tax: number;
    total: number;
    etaMinutes: number | null;
    travelMinutes: number | null;
    prepMinutes: number | null;
    distanceKm: number | null;
    locationSource: string | null;
    deliveryAddress: string;
    deliveryCity: string;
    effectiveDiet: string;
    effectiveAllergens: string[];
    cancelReason: string | null;
    createdAt: Date;
    updatedAt: Date;
    restaurant: { id: string; name: string; city: string; cuisine: string };
    items: Array<{
      id: string;
      dishId: string;
      dishName: string;
      vegType: string;
      jainFriendly: boolean;
      allergens: string[];
      unitPrice: number;
      quantity: number;
      lineTotal: number;
    }>;
    events: Array<{
      id: string;
      status: string;
      message: string;
      actor: string;
      createdAt: Date;
    }>;
  }) {
    return {
      id: order.id,
      status: order.status,
      restaurant: {
        id: order.restaurant.id,
        name: order.restaurant.name,
        city: order.restaurant.city,
        cuisine: order.restaurant.cuisine,
      },
      items: order.items,
      pricing: {
        subtotal: order.subtotal,
        deliveryFee: order.deliveryFee,
        platformFee: order.platformFee,
        tax: order.tax,
        total: order.total,
      },
      eta: {
        etaMinutes: order.etaMinutes,
        travelMinutes: order.travelMinutes,
        prepMinutes: order.prepMinutes,
        distanceKm: order.distanceKm,
        locationSource: order.locationSource,
      },
      deliveryAddress: order.deliveryAddress,
      deliveryCity: order.deliveryCity,
      effectiveDiet: order.effectiveDiet,
      effectiveAllergens: order.effectiveAllergens,
      cancelReason: order.cancelReason,
      events: order.events.map((e) => ({
        id: e.id,
        status: e.status,
        message: e.message,
        actor: e.actor,
        createdAt: e.createdAt.toISOString(),
      })),
      createdAt: order.createdAt.toISOString(),
      updatedAt: order.updatedAt.toISOString(),
    };
  }
}
