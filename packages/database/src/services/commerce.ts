import { loadConfig, type AppConfig } from '@twiggy/config';
import type { PrismaClient } from '@prisma/client';
import { AuthService } from './auth.service.js';
import { CartService } from './cart.service.js';
import { globalOrderEventBus, type OrderEventBus } from './events.service.js';
import { OrderService } from './order.service.js';
import { ProfileService } from './profile.service.js';
import { RestaurantService } from './restaurant.service.js';

export interface CommerceServices {
  prisma: PrismaClient;
  config: AppConfig;
  auth: AuthService;
  profile: ProfileService;
  restaurants: RestaurantService;
  cart: CartService;
  orders: OrderService;
  events: OrderEventBus;
}

export function createCommerceServices(
  prisma: PrismaClient,
  options: { config?: AppConfig; eventBus?: OrderEventBus } = {},
): CommerceServices {
  const config = options.config ?? loadConfig();
  const eventBus = options.eventBus ?? globalOrderEventBus;
  const auth = new AuthService(prisma, config);
  const profile = new ProfileService(prisma);
  const restaurants = new RestaurantService(prisma);
  const cart = new CartService(prisma, profile, config);
  const orders = new OrderService(prisma, profile, eventBus, config);

  return {
    prisma,
    config,
    auth,
    profile,
    restaurants,
    cart,
    orders,
    events: eventBus,
  };
}
