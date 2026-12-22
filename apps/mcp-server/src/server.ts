import { loadConfig } from '@twiggy/config';
import {
  createCommerceServices,
  createPrismaClient,
  startEmbeddedPostgres,
} from '@twiggy/database';
import { createLogger } from '@twiggy/shared';
import { createMcpApp } from './app.js';

const config = loadConfig();
const logger = createLogger('twiggy-mcp-server', config.LOG_LEVEL);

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
const app = createMcpApp(commerce, config);

const server = app.listen(config.MCP_PORT, () => {
  logger.info('mcp_server_started', {
    port: config.MCP_PORT,
    endpoint: `http://localhost:${config.MCP_PORT}/mcp`,
    health: `http://localhost:${config.MCP_PORT}/health`,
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
