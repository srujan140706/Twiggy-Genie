import {
  createCommerceServices,
  createPrismaClient,
  startEmbeddedPostgres,
  type CommerceServices,
} from '@twiggy/database';
import { loadConfig, resetConfigCache } from '@twiggy/config';
import { seedDatabase } from '../../packages/database/scripts/seed.js';
import { createApiApp } from '../../apps/api/src/app.js';
import { createMcpApp } from '../../apps/mcp-server/src/app.js';

export interface TestHarness {
  commerce: CommerceServices;
  apiApp: ReturnType<typeof createApiApp>;
  mcpApp: ReturnType<typeof createMcpApp>;
  dbUrl: string;
  cleanup: () => Promise<void>;
}

export async function createTestHarness(port = 5440): Promise<TestHarness> {
  resetConfigCache();
  process.env.NODE_ENV = 'test';
  process.env.LLM_PROVIDER = 'deterministic';

  const pg = await startEmbeddedPostgres({ port, dataDir: null, autoMigrate: true });
  const prisma = createPrismaClient(pg.url);
  await seedDatabase(prisma, { quiet: true });

  const config = loadConfig({
    NODE_ENV: 'test',
    DATABASE_URL: pg.url,
    LLM_PROVIDER: 'deterministic',
  });
  const commerce = createCommerceServices(prisma, { config });
  const apiApp = createApiApp(commerce, config);
  const mcpApp = createMcpApp(commerce, config);

  return {
    commerce,
    apiApp,
    mcpApp,
    dbUrl: pg.url,
    cleanup: async () => {
      await prisma.$disconnect();
      await pg.stop();
    },
  };
}
