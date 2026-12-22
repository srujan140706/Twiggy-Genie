import { loadConfig } from '@twiggy/config';
import {
  createCommerceServices,
  createPrismaClient,
  startEmbeddedPostgres,
} from '@twiggy/database';
import { createLogger } from '@twiggy/shared';
import { createApiApp } from './app.js';

const config = loadConfig();
const logger = createLogger('twiggy-api', config.LOG_LEVEL);

let dbUrl = config.DATABASE_URL;
let stopEmbeddedPg: (() => Promise<void>) | null = null;

if (config.USE_EMBEDDED_PG) {
  logger.info('starting_embedded_postgres', { port: config.EMBEDDED_PG_PORT });
  const pg = await startEmbeddedPostgres({ port: config.EMBEDDED_PG_PORT });
  dbUrl = pg.url;
  stopEmbeddedPg = pg.stop;
}

const prisma = createPrismaClient(dbUrl);
const commerce = createCommerceServices(prisma, { config });
const app = createApiApp(commerce, config);

const server = app.listen(config.API_PORT, () => {
  logger.info('api_server_started', {
    port: config.API_PORT,
    env: config.NODE_ENV,
    url: `http://localhost:${config.API_PORT}`,
  });
});

const shutdown = async () => {
  logger.info('shutting_down');
  server.close();
  await prisma.$disconnect();
  if (stopEmbeddedPg) await stopEmbeddedPg();
  process.exit(0);
};

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
