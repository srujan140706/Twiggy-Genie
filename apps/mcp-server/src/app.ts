import cors from 'cors';
import express, { type Request, type Response } from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { loadConfig, type AppConfig } from '@twiggy/config';
import type { CommerceServices } from '@twiggy/database';
import { createLogger, UnauthorizedError } from '@twiggy/shared';
import { createTwiggyMcpServer } from './mcp-tools.js';

export function createMcpApp(commerce: CommerceServices, configOverride?: AppConfig) {
  const config = configOverride ?? loadConfig();
  const logger = createLogger('twiggy-mcp-server', config.LOG_LEVEL);
  const app = express();

  app.set('trust proxy', 1);
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  app.use(
    cors({
      origin: true,
      credentials: true,
      allowedHeaders: ['Content-Type', 'Authorization', 'mcp-session-id', 'Last-Event-ID'],
      exposedHeaders: ['mcp-session-id'],
    }),
  );
  app.use(express.json({ limit: '2mb' }));

  const limiter = rateLimit({
    windowMs: config.RATE_LIMIT_WINDOW_MS,
    max: config.NODE_ENV === 'test' ? 10_000 : config.RATE_LIMIT_MAX_REQUESTS,
    standardHeaders: true,
    legacyHeaders: false,
  });
  app.use('/mcp', limiter);

  app.get('/health', async (_req, res) => {
    let dbOk = false;
    try {
      await commerce.prisma.$queryRaw`SELECT 1`;
      dbOk = true;
    } catch {
      dbOk = false;
    }
    res.status(dbOk ? 200 : 503).json({
      status: dbOk ? 'ok' : 'degraded',
      service: 'twiggy-remote-mcp-server',
      transport: 'streamable-http',
      endpoint: '/mcp',
      tools: [
        'search_restaurants',
        'get_menu',
        'add_to_cart',
        'view_cart',
        'preview_order',
        'place_order',
        'track_order',
        'cancel_order',
      ],
      database: dbOk ? 'connected' : 'disconnected',
    });
  });

  /**
   * Stateless Streamable HTTP MCP endpoint.
   * Each request authenticates via Authorization: Bearer <TOKEN>, resolves the exact user,
   * binds a fresh per-request McpServer + StreamableHTTPServerTransport, and isolates all data.
   */
  const handleMcpRequest = async (req: Request, res: Response) => {
    const authHeader = req.header('Authorization');
    let user;
    try {
      if (!authHeader || !/^Bearer\s+.+/i.test(authHeader)) {
        throw new UnauthorizedError('Missing Authorization: Bearer <TOKEN> header');
      }
      user = await commerce.auth.verifyBearerToken(authHeader);
    } catch (err) {
      res.status(401).json({
        jsonrpc: '2.0',
        error: {
          code: -32001,
          message: err instanceof Error ? err.message : 'Unauthorized',
        },
        id: null,
      });
      return;
    }

    const server = createTwiggyMcpServer(commerce, user);
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined, // stateless per-request for safe horizontal scaling & strict user isolation
    });

    res.on('close', () => {
      transport.close().catch(() => {});
      server.close().catch(() => {});
    });

    try {
      await server.connect(transport);
      await transport.handleRequest(req, res, req.body);
    } catch (err) {
      logger.error('mcp_request_error', {
        userId: user.id,
        message: err instanceof Error ? err.message : String(err),
      });
      if (!res.headersSent) {
        res.status(500).json({
          jsonrpc: '2.0',
          error: {
            code: -32603,
            message: 'Internal MCP server error',
          },
          id: null,
        });
      }
    }
  };

  app.post('/mcp', handleMcpRequest);
  app.get('/mcp', handleMcpRequest);
  app.delete('/mcp', (_req, res) => {
    res.status(405).json({
      jsonrpc: '2.0',
      error: { code: -32000, message: 'Method not allowed (stateless MCP server).' },
      id: null,
    });
  });

  return app;
}
