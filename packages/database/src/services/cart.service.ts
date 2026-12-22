import { loadConfig, type AppConfig } from '@twiggy/config';
import {
  AddCartItemSchema,
  calculateETA,
  calculatePriceBreakdown,
  ConflictError,
  NotFoundError,
  PolicyError,
  roundMoney,
  UpdateCartItemSchema,
  validateAllergens,
  validateCart,
  validateDiet,
  validateDishAvailability,
  validateRestaurantStatus,
  ValidationError,
  type Diet,
} from '@twiggy/shared';
import type { PrismaClient } from '@prisma/client';
import type { ProfileService } from './profile.service.js';

export class CartService {
  private readonly config: AppConfig;

  constructor(
    private readonly prisma: PrismaClient,
    private readonly profileService: ProfileService,
    config?: AppConfig,
  ) {
    this.config = config ?? loadConfig();
  }

  private async ensureCart(userId: string) {
    return this.prisma.cart.upsert({
      where: { userId },
      update: {},
      create: { userId },
    });
  }

  async getCart(userId: string) {
    await this.ensureCart(userId);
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
    if (!cart) throw new NotFoundError('Cart not found');

    const profile = await this.profileService.getProfile(userId);
    const defaultLoc = profile.defaultLocation;

    const lines = cart.items.map((item) => ({
      id: item.id,
      dishId: item.dishId,
      dishName: item.dish.name,
      restaurantId: item.dish.restaurantId,
      vegType: item.dish.vegType,
      jainFriendly: item.dish.jainFriendly,
      spiceLevel: item.dish.spiceLevel,
      allergens: item.dish.allergens,
      allergenStatus: item.dish.allergenStatus,
      prepMinutes: item.dish.prepMinutes,
      isAvailable: item.dish.isAvailable,
      quantity: item.quantity,
      unitPrice: roundMoney(item.dish.price), // Always live price from DB
      lineTotal: roundMoney(item.dish.price * item.quantity),
    }));

    const subtotal = roundMoney(lines.reduce((acc, l) => acc + l.lineTotal, 0));
    const breakdown = calculatePriceBreakdown(subtotal, {
      deliveryFee: this.config.DELIVERY_FEE_INR,
      platformFee: this.config.PLATFORM_FEE_INR,
      taxRate: this.config.TAX_RATE,
    });

    const maxPrep =
      lines.length > 0 ? Math.max(...lines.map((l) => l.prepMinutes)) : 0;

    const eta = cart.restaurant
      ? calculateETA({
          prepMinutes: maxPrep,
          restaurantLat: cart.restaurant.lat,
          restaurantLng: cart.restaurant.lng,
          userLat: defaultLoc?.lat ?? null,
          userLng: defaultLoc?.lng ?? null,
          city: defaultLoc?.city ?? profile.city,
        })
      : null;

    const policy =
      lines.length > 0
        ? validateCart({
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
            restaurant: cart.restaurant
              ? {
                  id: cart.restaurant.id,
                  name: cart.restaurant.name,
                  isOpen: cart.restaurant.isOpen,
                  city: cart.restaurant.city,
                }
              : null,
            profileDiet: profile.diet as Diet,
            userAllergens: profile.allergens,
            breakdown,
            maxBudget: profile.budget,
            highValueThreshold: this.config.HIGH_VALUE_THRESHOLD_INR,
            eta,
          })
        : { valid: true, violations: [], warnings: [] };

    return {
      id: cart.id,
      restaurant: cart.restaurant
        ? {
            id: cart.restaurant.id,
            name: cart.restaurant.name,
            city: cart.restaurant.city,
            cuisine: cart.restaurant.cuisine,
            isOpen: cart.restaurant.isOpen,
            rating: cart.restaurant.rating,
          }
        : null,
      items: lines,
      itemCount: lines.reduce((acc, l) => acc + l.quantity, 0),
      pricing: breakdown,
      eta,
      policy,
    };
  }

  async addItem(
    userId: string,
    input: unknown,
    options: { enforceSafety?: boolean } = { enforceSafety: true },
  ) {
    const parsed = AddCartItemSchema.safeParse(input);
    if (!parsed.success) {
      throw new ValidationError('Invalid cart item payload', parsed.error.flatten());
    }
    const { dishId, quantity, replaceIfDifferentRestaurant } = parsed.data;

    const dish = await this.prisma.dish.findUnique({
      where: { id: dishId },
      include: { restaurant: true },
    });
    if (!dish) {
      throw new NotFoundError(`Dish "${dishId}" not found`);
    }

    const restCheck = validateRestaurantStatus({
      id: dish.restaurant.id,
      name: dish.restaurant.name,
      isOpen: dish.restaurant.isOpen,
      city: dish.restaurant.city,
    });
    if (!restCheck.valid) {
      throw new PolicyError(restCheck.violations[0]!.message, restCheck.violations);
    }

    const dishPayload = {
      id: dish.id,
      name: dish.name,
      vegType: dish.vegType,
      jainFriendly: dish.jainFriendly,
      allergens: dish.allergens,
      allergenStatus: dish.allergenStatus,
      price: dish.price,
      isAvailable: dish.isAvailable,
      restaurantId: dish.restaurantId,
    };

    const availCheck = validateDishAvailability([dishPayload]);
    if (!availCheck.valid) {
      throw new PolicyError(availCheck.violations[0]!.message, availCheck.violations);
    }

    if (options.enforceSafety !== false) {
      const profile = await this.profileService.getProfile(userId);
      const dietCheck = validateDiet(profile.diet as Diet, [dishPayload]);
      const allergenCheck = validateAllergens(profile.allergens, [dishPayload]);
      const violations = [...dietCheck.violations, ...allergenCheck.violations];
      if (violations.length > 0) {
        throw new PolicyError(
          violations.map((v) => v.message).join(' '),
          violations,
        );
      }
    }

    await this.prisma.$transaction(async (tx) => {
      const cart = await tx.cart.upsert({
        where: { userId },
        update: {},
        create: { userId },
        include: { items: true },
      });

      if (
        cart.restaurantId &&
        cart.restaurantId !== dish.restaurantId &&
        cart.items.length > 0
      ) {
        if (!replaceIfDifferentRestaurant) {
          throw new ConflictError(
            `Your cart already contains items from another restaurant (${cart.restaurantId}). Clear the cart or set replaceIfDifferentRestaurant=true to switch restaurants.`,
          );
        }
        await tx.cartItem.deleteMany({ where: { cartId: cart.id } });
      }

      await tx.cart.update({
        where: { id: cart.id },
        data: { restaurantId: dish.restaurantId },
      });

      await tx.cartItem.upsert({
        where: {
          cartId_dishId: { cartId: cart.id, dishId: dish.id },
        },
        update: {
          quantity: { increment: quantity },
          unitPrice: dish.price,
        },
        create: {
          cartId: cart.id,
          dishId: dish.id,
          quantity,
          unitPrice: dish.price,
        },
      });
    });

    return this.getCart(userId);
  }

  async updateItem(userId: string, cartItemId: string, input: unknown) {
    const parsed = UpdateCartItemSchema.safeParse(input);
    if (!parsed.success) {
      throw new ValidationError('Invalid quantity', parsed.error.flatten());
    }

    const item = await this.prisma.cartItem.findUnique({
      where: { id: cartItemId },
      include: { cart: true, dish: true },
    });
    if (!item || item.cart.userId !== userId) {
      throw new NotFoundError('Cart item not found');
    }

    await this.prisma.cartItem.update({
      where: { id: cartItemId },
      data: {
        quantity: parsed.data.quantity,
        unitPrice: item.dish.price,
      },
    });

    return this.getCart(userId);
  }

  async removeItem(userId: string, cartItemId: string) {
    const item = await this.prisma.cartItem.findUnique({
      where: { id: cartItemId },
      include: { cart: true },
    });
    if (!item || item.cart.userId !== userId) {
      throw new NotFoundError('Cart item not found');
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.cartItem.delete({ where: { id: cartItemId } });
      const remaining = await tx.cartItem.count({ where: { cartId: item.cartId } });
      if (remaining === 0) {
        await tx.cart.update({
          where: { id: item.cartId },
          data: { restaurantId: null },
        });
      }
    });

    return this.getCart(userId);
  }

  async clearCart(userId: string) {
    const cart = await this.ensureCart(userId);
    await this.prisma.$transaction(async (tx) => {
      await tx.cartItem.deleteMany({ where: { cartId: cart.id } });
      await tx.cart.update({
        where: { id: cart.id },
        data: { restaurantId: null },
      });
    });
    return this.getCart(userId);
  }
}
