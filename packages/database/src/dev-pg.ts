import { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MIGRATION_SQL_PATH = path.resolve(
  __dirname,
  '../prisma/migrations/0001_init/migration.sql',
);

export interface EmbeddedPgHandle {
  url: string;
  port: number;
  applyMigrations: () => Promise<void>;
  stop: () => Promise<void>;
}

/**
 * Starts an embedded real PostgreSQL engine (via PGlite WASM) exposed over a local TCP
 * PostgreSQL wire-protocol socket. Automatically applies the Prisma-generated PostgreSQL
 * migration SQL (no event-loop blocking).
 * Production deployments use standard PostgreSQL via DATABASE_URL + `prisma migrate deploy`.
 */
export async function startEmbeddedPostgres(options: {
  port?: number;
  dataDir?: string | null;
  autoMigrate?: boolean;
} = {}): Promise<EmbeddedPgHandle> {
  const port = options.port ?? Number(process.env.EMBEDDED_PG_PORT ?? 5433);
  const dataDir =
    options.dataDir === undefined
      ? path.resolve(__dirname, '../../../.pglite-data')
      : options.dataDir;

  if (dataDir) {
    fs.mkdirSync(dataDir, { recursive: true });
  }

  const db = dataDir ? await PGlite.create(dataDir) : await PGlite.create();
  await db.waitReady;

  const applyMigrations = async () => {
    const check = await db.query<{ exists: boolean }>(
      `SELECT EXISTS (SELECT FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'User') AS exists`,
    );
    if (!check.rows[0]?.exists) {
      const rawSql = fs.readFileSync(MIGRATION_SQL_PATH, 'utf-8').replace(/^\uFEFF/, '');
      await db.exec(rawSql);
    }
  };

  if (options.autoMigrate !== false) {
    await applyMigrations();
  }

  const server = new PGLiteSocketServer({
    db,
    port,
    host: '127.0.0.1',
  });
  await server.start();

  const url = `postgresql://postgres:postgres@127.0.0.1:${port}/postgres?schema=public&sslmode=disable&connection_limit=1`;
  return {
    url,
    port,
    applyMigrations,
    stop: async () => {
      await server.stop();
      await db.close();
    },
  };
}

// Direct CLI execution: npm run db:dev-pg
const isMain = process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1]);
if (isMain) {
  const port = Number(process.env.EMBEDDED_PG_PORT ?? 5433);
  const useMemory = process.argv.includes('--memory');
  const handle = await startEmbeddedPostgres({ port, dataDir: useMemory ? null : undefined });
  console.log(`[dev-pg] Embedded PostgreSQL listening at ${handle.url}`);
  const shutdown = async () => {
    await handle.stop();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}
