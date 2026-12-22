import cors from 'cors';
import express, { type NextFunction, type Request, type Response } from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import { GenieAgent, ConversationStateManager } from '@twiggy/agent';
import { loadConfig, type AppConfig } from '@twiggy/config';
import { type AuthenticatedUser, type CommerceServices } from '@twiggy/database';
import { AppError, createLogger, reportError, UnauthorizedError } from '@twiggy/shared';

declare global {
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
    }
  }
}

export function createApiApp(commerce: CommerceServices, configOverride?: AppConfig) {
  const config = configOverride ?? loadConfig();
  const logger = createLogger('twiggy-api', config.LOG_LEVEL);
  const agent = new GenieAgent(commerce, config);
  const conversations = new ConversationStateManager(commerce.prisma);

  const app = express();

  app.set('trust proxy', 1);
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));

  const allowedOrigins = new Set(config.CORS_ORIGINS);
  app.use(
    cors({
      origin: (origin, callback) => {
        // Allow server-to-server, curl, and configured web origins
        if (!origin || allowedOrigins.has(origin) || config.NODE_ENV !== 'production') {
          callback(null, true);
        } else {
          callback(new Error(`CORS origin not allowed: ${origin}`));
        }
      },
      credentials: true,
      allowedHeaders: ['Content-Type', 'Authorization', 'X-Request-Id'],
    }),
  );

  app.use(express.json({ limit: '1mb' }));

  const limiter = rateLimit({
    windowMs: config.RATE_LIMIT_WINDOW_MS,
    max: config.NODE_ENV === 'test' ? 10_000 : config.RATE_LIMIT_MAX_REQUESTS,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: { code: 'RATE_LIMITED', message: 'Too many requests, please slow down.' } },
  });
  app.use('/api', limiter);

  // Request logging (no secrets)
  app.use((req, res, next) => {
    const start = Date.now();
    res.on('finish', () => {
      if (req.path === '/api/health') return;
      logger.info('http_request', {
        method: req.method,
        path: req.path,
        status: res.statusCode,
        durationMs: Date.now() - start,
      });
    });
    next();
  });

  // Helper to wrap async handlers safely in Express 5
  const asyncHandler =
    (fn: (req: Request, res: Response, next: NextFunction) => Promise<void>) =>
    (req: Request, res: Response, next: NextFunction) => {
      Promise.resolve(fn(req, res, next)).catch(next);
    };

  const requireAuth = asyncHandler(async (req, _res, next) => {
    const header = req.header('Authorization');
    // Support query token ONLY for EventSource SSE streams where headers can't be set natively
    const queryToken =
      typeof req.query.token === 'string' && req.path.includes('/events')
        ? req.query.token
        : undefined;
    const raw = header || queryToken;
    if (!raw) throw new UnauthorizedError('Missing Authorization bearer token');
    req.user = await commerce.auth.verifyBearerToken(raw);
    next();
  });

  // ===========================================================================
  // Health Check
  // ===========================================================================
  app.get(
    '/api/health',
    asyncHandler(async (_req, res) => {
      let dbOk = false;
      try {
        await commerce.prisma.$queryRaw`SELECT 1`;
        dbOk = true;
      } catch {
        dbOk = false;
      }
      res.status(dbOk ? 200 : 503).json({
        status: dbOk ? 'ok' : 'degraded',
        service: 'twiggy-commerce-api',
        database: dbOk ? 'connected' : 'disconnected',
        timestamp: new Date().toISOString(),
        agentEngine: config.GEMINI_API_KEY
          ? 'gemini'
          : config.OPENAI_API_KEY
            ? 'openai'
            : 'deterministic',
      });
    }),
  );

  // ===========================================================================
  // EXACT Evaluation Token Contract
  // ===========================================================================
  app.post(
    '/api/eval/token',
    asyncHandler(async (req, res) => {
      const result = await commerce.auth.createEvalToken(req.body);
      res.status(201).json(result);
    }),
  );

  // ===========================================================================
  // Auth
  // ===========================================================================
  app.post(
    '/api/auth/signup',
    asyncHandler(async (req, res) => {
      const result = await commerce.auth.signup(req.body);
      res.status(201).json(result);
    }),
  );

  app.post(
    '/api/auth/login',
    asyncHandler(async (req, res) => {
      const result = await commerce.auth.login(req.body);
      res.status(200).json(result);
    }),
  );

  app.post(
    '/api/auth/logout',
    requireAuth,
    asyncHandler(async (req, res) => {
      await commerce.auth.revokeToken(req.user!.tokenId);
      res.status(200).json({ ok: true });
    }),
  );

  // ===========================================================================
  // Profile
  // ===========================================================================
  app.get(
    '/api/profile',
    requireAuth,
    asyncHandler(async (req, res) => {
      const profile = await commerce.profile.getProfile(req.user!.id);
      res.json(profile);
    }),
  );

  app.put(
    '/api/profile',
    requireAuth,
    asyncHandler(async (req, res) => {
      const profile = await commerce.profile.updateProfile(req.user!.id, req.body);
      res.json(profile);
    }),
  );

  // ===========================================================================
  // Restaurants & Menus (public browse, enriched with user location if authed)
  // ===========================================================================
  const optionalUserCtx = async (req: Request) => {
    const header = req.header('Authorization');
    if (!header) return undefined;
    try {
      const u = await commerce.auth.verifyBearerToken(header);
      const prof = await commerce.profile.getProfile(u.id);
      return {
        city: prof.city,
        lat: prof.defaultLocation?.lat ?? null,
        lng: prof.defaultLocation?.lng ?? null,
        diet: prof.diet as 'veg' | 'jain' | 'eggetarian' | 'nonveg',
        allergens: prof.allergens,
      };
    } catch {
      return undefined;
    }
  };

  app.get(
    '/api/restaurants',
    asyncHandler(async (req, res) => {
      const userCtx = await optionalUserCtx(req);
      const data = await commerce.restaurants.searchRestaurants(req.query, userCtx);
      res.json(data);
    }),
  );

  app.get(
    '/api/restaurants/:id',
    asyncHandler(async (req, res) => {
      const userCtx = await optionalUserCtx(req);
      const data = await commerce.restaurants.getRestaurantById(String(req.params.id), userCtx);
      res.json(data);
    }),
  );

  app.get(
    '/api/restaurants/:id/menu',
    asyncHandler(async (req, res) => {
      const userCtx = await optionalUserCtx(req);
      const excludeRaw = req.query.excludeAllergens;
      const excludeAllergens =
        typeof excludeRaw === 'string'
          ? excludeRaw
              .split(',')
              .map((s) => s.trim())
              .filter(Boolean)
          : Array.isArray(excludeRaw)
            ? excludeRaw.map(String)
            : undefined;
      const data = await commerce.restaurants.getMenu(
        String(req.params.id),
        {
          query: req.query.query,
          diet: req.query.diet,
          jain: req.query.jain,
          maxPrice: req.query.maxPrice,
          minSpice: req.query.minSpice,
          maxSpice: req.query.maxSpice,
          availableOnly: req.query.availableOnly,
          excludeAllergens,
        },
        userCtx,
      );
      res.json(data);
    }),
  );

  // ===========================================================================
  // Cart (strictly authenticated & user-isolated)
  // ===========================================================================
  app.get(
    '/api/cart',
    requireAuth,
    asyncHandler(async (req, res) => {
      const cart = await commerce.cart.getCart(req.user!.id);
      res.json(cart);
    }),
  );

  app.post(
    '/api/cart/items',
    requireAuth,
    asyncHandler(async (req, res) => {
      const cart = await commerce.cart.addItem(req.user!.id, req.body);
      res.status(201).json(cart);
    }),
  );

  app.put(
    '/api/cart/items/:id',
    requireAuth,
    asyncHandler(async (req, res) => {
      const cart = await commerce.cart.updateItem(req.user!.id, String(req.params.id), req.body);
      res.json(cart);
    }),
  );

  app.delete(
    '/api/cart/items/:id',
    requireAuth,
    asyncHandler(async (req, res) => {
      const cart = await commerce.cart.removeItem(req.user!.id, String(req.params.id));
      res.json(cart);
    }),
  );

  app.delete(
    '/api/cart',
    requireAuth,
    asyncHandler(async (req, res) => {
      const cart = await commerce.cart.clearCart(req.user!.id);
      res.json(cart);
    }),
  );

  // ===========================================================================
  // Orders & Live SSE Tracking (user-isolated!)
  // ===========================================================================
  app.get(
    '/api/orders/events',
    requireAuth,
    asyncHandler(async (req, res) => {
      const userId = req.user!.id;
      res.setHeader('Content-Type', 'text/event-stream');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('Connection', 'keep-alive');
      res.setHeader('X-Accel-Buffering', 'no');
      res.flushHeaders?.();

      res.write(`event: connected\ndata: ${JSON.stringify({ ok: true, userId })}\n\n`);

      const unsubscribe = commerce.events.subscribe(userId, (evt) => {
        // Double-check strict user isolation before sending
        if (evt.userId !== userId) return;
        res.write(`event: order_update\ndata: ${JSON.stringify(evt)}\n\n`);
      });

      const heartbeat = setInterval(() => {
        res.write(': heartbeat\n\n');
      }, 20_000);

      req.on('close', () => {
        clearInterval(heartbeat);
        unsubscribe();
        res.end();
      });
    }),
  );

  app.post(
    '/api/orders/preview',
    requireAuth,
    asyncHandler(async (req, res) => {
      const preview = await commerce.orders.previewOrder(req.user!.id, req.body);
      res.status(200).json(preview);
    }),
  );

  app.post(
    '/api/orders',
    requireAuth,
    asyncHandler(async (req, res) => {
      const order = await commerce.orders.placeOrder(req.user!.id, req.body);
      res.status(201).json(order);
    }),
  );

  app.get(
    '/api/orders',
    requireAuth,
    asyncHandler(async (req, res) => {
      const orders = await commerce.orders.listOrders(req.user!.id);
      res.json({ orders });
    }),
  );

  app.get(
    '/api/orders/:id',
    requireAuth,
    asyncHandler(async (req, res) => {
      const order = await commerce.orders.getOrder(req.user!.id, String(req.params.id));
      res.json(order);
    }),
  );

  app.post(
    '/api/orders/:id/cancel',
    requireAuth,
    asyncHandler(async (req, res) => {
      const order = await commerce.orders.cancelOrder(req.user!.id, String(req.params.id), req.body);
      res.json(order);
    }),
  );

  // Order-status simulator endpoint for live tracking verification
  app.post(
    '/api/orders/:id/advance',
    requireAuth,
    asyncHandler(async (req, res) => {
      const targetStatus =
        typeof req.body?.status === 'string' ? req.body.status : undefined;
      const order = await commerce.orders.advanceOrderStatus(
        req.user!.id,
        String(req.params.id),
        targetStatus,
      );
      res.json(order);
    }),
  );

  // ===========================================================================
  // Genie AI Agent Chat & SSE Streaming
  // ===========================================================================
  app.get(
    '/api/chat/sessions',
    requireAuth,
    asyncHandler(async (req, res) => {
      const sessions = await conversations.listSessions(req.user!.id);
      res.json({ sessions });
    }),
  );

  app.get(
    '/api/chat/sessions/:id',
    requireAuth,
    asyncHandler(async (req, res) => {
      const session = await conversations.getOrCreate(req.user!.id, String(req.params.id));
      res.json(session);
    }),
  );

  app.post(
    '/api/chat',
    requireAuth,
    asyncHandler(async (req, res) => {
      const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
      const sessionId = typeof req.body?.sessionId === 'string' ? req.body.sessionId : undefined;
      if (!message) {
        res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'message is required' } });
        return;
      }
      const result = await agent.runTurn(req.user!.id, message, { sessionId });
      res.json(result);
    }),
  );

  app.post(
    '/api/chat/stream',
    requireAuth,
    asyncHandler(async (req, res) => {
      const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
      const sessionId = typeof req.body?.sessionId === 'string' ? req.body.sessionId : undefined;
      if (!message) {
        res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'message is required' } });
        return;
      }

      res.setHeader('Content-Type', 'text/event-stream');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('Connection', 'keep-alive');
      res.setHeader('X-Accel-Buffering', 'no');
      res.flushHeaders?.();

      const send = (event: string, data: unknown) => {
        res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
      };

      try {
        send('status', { phase: 'thinking' });
        const result = await agent.runTurn(req.user!.id, message, {
          sessionId,
          onTrace: (trace) => send('tool_trace', trace),
        });

        // Stream reply text in clean chunks for responsive UX
        const words = result.reply.split(/(\s+)/);
        const chunkSize = 4;
        for (let i = 0; i < words.length; i += chunkSize) {
          send('token', { text: words.slice(i, i + chunkSize).join('') });
        }

        send('done', result);
      } catch (err) {
        send('error', {
          message: err instanceof Error ? err.message : 'Unexpected agent error',
        });
      } finally {
        res.end();
      }
    }),
  );

  // 404 handler
  app.use((_req, res) => {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Endpoint not found' } });
  });

  // Centralized error handler
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof AppError) {
      res.status(err.statusCode).json({
        error: {
          code: err.code,
          message: err.message,
          ...(err.details ? { details: err.details } : {}),
        },
      });
      return;
    }

    reportError(err, { service: 'twiggy-api' });
    logger.error('unhandled_error', {
      message: err instanceof Error ? err.message : String(err),
    });
    res.status(500).json({
      error: {
        code: 'INTERNAL_ERROR',
        message: 'An unexpected server error occurred',
      },
    });
  });

  return app;
}
