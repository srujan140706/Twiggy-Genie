import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import bcrypt from 'bcryptjs';
import { createPrismaClient, type PrismaClient } from '../src/client.js';
import type { ProcessedDish, ProcessedRestaurant } from './ingest.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '../../..');
const PROCESSED_DIR = path.join(REPO_ROOT, 'data/processed');

export async function seedDatabase(prisma: PrismaClient, options: { quiet?: boolean } = {}) {
  const restaurantsPath = path.join(PROCESSED_DIR, 'restaurants.json');
  const dishesPath = path.join(PROCESSED_DIR, 'dishes.json');

  if (!fs.existsSync(restaurantsPath) || !fs.existsSync(dishesPath)) {
    throw new Error('Processed dataset not found. Run `npm run db:ingest` first.');
  }

  const restaurants = JSON.parse(
    fs.readFileSync(restaurantsPath, 'utf-8'),
  ) as ProcessedRestaurant[];
  const dishes = JSON.parse(fs.readFileSync(dishesPath, 'utf-8')) as ProcessedDish[];

  if (!options.quiet) {
    console.log(`[seed] Seeding ${restaurants.length} restaurants and ${dishes.length} dishes...`);
  }

  // Upsert restaurants in batches
  const restBatch = 30;
  for (let i = 0; i < restaurants.length; i += restBatch) {
    const chunk = restaurants.slice(i, i + restBatch);
    await prisma.$transaction(
      chunk.map((r) =>
        prisma.restaurant.upsert({
          where: { id: r.id },
          update: {
            name: r.name,
            city: r.city,
            cuisine: r.cuisine,
            description: r.description,
            injectionFlagged: r.injectionFlagged,
            lat: r.lat,
            lng: r.lng,
            rating: r.rating,
            openHours: r.openHours,
            isOpen: r.isOpen,
            priceBand: r.priceBand,
          },
          create: {
            id: r.id,
            name: r.name,
            city: r.city,
            cuisine: r.cuisine,
            description: r.description,
            injectionFlagged: r.injectionFlagged,
            lat: r.lat,
            lng: r.lng,
            rating: r.rating,
            openHours: r.openHours,
            isOpen: r.isOpen,
            priceBand: r.priceBand,
          },
        }),
      ),
    );
  }

  // Seed dishes idempotently using createMany(skipDuplicates) + fast upsert check
  const existingDishCount = await prisma.dish.count();
  if (existingDishCount === 0) {
    const dishBatch = 200;
    for (let i = 0; i < dishes.length; i += dishBatch) {
      const chunk = dishes.slice(i, i + dishBatch);
      await prisma.dish.createMany({
        data: chunk.map((d) => ({
          id: d.id,
          restaurantId: d.restaurantId,
          name: d.name,
          vegType: d.vegType,
          jainFriendly: d.jainFriendly,
          spiceLevel: d.spiceLevel,
          allergens: d.allergens,
          allergenStatus: d.allergenStatus,
          price: d.price,
          prepMinutes: d.prepMinutes,
          rating: d.rating,
          isAvailable: d.isAvailable,
        })),
        skipDuplicates: true,
      });
    }
  } else {
    // Repeatable idempotent sync for existing DBs
    const dishBatch = 100;
    for (let i = 0; i < dishes.length; i += dishBatch) {
      const chunk = dishes.slice(i, i + dishBatch);
      await prisma.$transaction(
        chunk.map((d) =>
          prisma.dish.upsert({
            where: { id: d.id },
            update: {
              restaurantId: d.restaurantId,
              name: d.name,
              vegType: d.vegType,
              jainFriendly: d.jainFriendly,
              spiceLevel: d.spiceLevel,
              allergens: d.allergens,
              allergenStatus: d.allergenStatus,
              price: d.price,
              prepMinutes: d.prepMinutes,
              rating: d.rating,
              isAvailable: d.isAvailable,
            },
            create: {
              id: d.id,
              restaurantId: d.restaurantId,
              name: d.name,
              vegType: d.vegType,
              jainFriendly: d.jainFriendly,
              spiceLevel: d.spiceLevel,
              allergens: d.allergens,
              allergenStatus: d.allergenStatus,
              price: d.price,
              prepMinutes: d.prepMinutes,
              rating: d.rating,
              isAvailable: d.isAvailable,
            },
          }),
        ),
      );
    }
  }

  // Optional demo user (ONLY for local manual exploration; eval tokens ALWAYS create fresh users)
  const demoEmail = 'demo@twiggygenie.local';
  const existingDemo = await prisma.user.findUnique({ where: { email: demoEmail } });
  if (!existingDemo) {
    const passwordHash = await bcrypt.hash('DemoPass123!', 10);
    await prisma.user.create({
      data: {
        email: demoEmail,
        passwordHash,
        name: 'Aarav Sharma',
        isEvalUser: false,
        profile: {
          create: {
            diet: 'veg',
            allergens: ['peanut'],
            city: 'Bengaluru',
            budget: 500,
            spicePreference: 3,
            preferredCuisines: ['South Indian', 'North Indian'],
          },
        },
        locations: {
          create: {
            label: 'Home',
            addressLine: '100 Feet Road, Indiranagar, Bengaluru',
            city: 'Bengaluru',
            lat: 12.9716,
            lng: 77.6412,
            isDefault: true,
          },
        },
        cart: { create: {} },
      },
    });
  }

  const finalCounts = {
    restaurants: await prisma.restaurant.count(),
    dishes: await prisma.dish.count(),
    users: await prisma.user.count(),
  };

  if (!options.quiet) {
    console.log('[seed] Complete:', JSON.stringify(finalCounts));
  }
  return finalCounts;
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1]);
if (isMain) {
  const prisma = createPrismaClient();
  try {
    await seedDatabase(prisma);
  } finally {
    await prisma.$disconnect();
  }
}
