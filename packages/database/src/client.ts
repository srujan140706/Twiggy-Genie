import { PrismaClient } from '@prisma/client';

let singleton: PrismaClient | null = null;

export function createPrismaClient(databaseUrl?: string): PrismaClient {
  return new PrismaClient(
    databaseUrl
      ? {
          datasources: {
            db: { url: databaseUrl },
          },
        }
      : undefined,
  );
}

export function getPrisma(databaseUrl?: string): PrismaClient {
  if (!singleton) {
    singleton = createPrismaClient(databaseUrl);
  }
  return singleton;
}

export async function disconnectPrisma(): Promise<void> {
  if (singleton) {
    await singleton.$disconnect();
    singleton = null;
  }
}

export type { PrismaClient };
