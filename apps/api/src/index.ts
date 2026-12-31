import Fastify from 'fastify';
import cors from '@fastify/cors';
import rateLimit from '@fastify/rate-limit';
import { env } from './config/env.js';
import { initDatabase, pool } from './db/postgres.js';
import { redis } from './db/redis.js';
import { analyticsRoutes } from './routes/analytics.js';
import { betaAuthRoutes } from './routes/betaAuth.js';
import { marketplaceRoutes } from './routes/marketplace.js';
import { paymentsRoutes } from './routes/payments.js';
import { plotsRoutes } from './routes/plots.js';

const app = Fastify({ logger: true });

await app.register(cors, {
  origin: [env.corsOrigin, 'http://127.0.0.1:5173'],
  methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
});

await app.register(rateLimit, {
  global: false,
  errorResponseBuilder: (_request, context) => ({
    error: `Limite de requisições atingido (${context.max}/min). Aguarde um instante.`,
  }),
});

app.setErrorHandler((error, _request, reply) => {
  app.log.error(error);
  const statusCode =
    typeof (error as { statusCode?: unknown }).statusCode === 'number'
      ? (error as { statusCode: number }).statusCode
      : 500;

  if (statusCode >= 500) {
    return reply.status(500).send({
      error: 'Erro interno do servidor.',
    });
  }

  return reply.status(statusCode).send({
    error:
      error instanceof Error && error.message
        ? error.message
        : 'Requisição inválida.',
  });
});

app.addHook('onClose', async () => {
  await pool.end();
  redis.disconnect();
});

app.get('/health', async (_request, reply) => {
  let postgresStatus: 'up' | 'down' = 'down';
  let redisStatus: 'up' | 'down' = 'down';

  try {
    await pool.query('SELECT 1');
    postgresStatus = 'up';
  } catch (error) {
    app.log.error(error, 'PostgreSQL health check failed');
  }

  try {
    const pong = await redis.ping();
    if (pong === 'PONG') {
      redisStatus = 'up';
    }
  } catch (error) {
    app.log.warn(error, 'Redis health check failed');
  }

  const allUp = postgresStatus === 'up' && redisStatus === 'up';
  return reply.status(allUp ? 200 : 503).send({
    status: allUp ? 'ok' : 'degraded',
    services: {
      postgres: postgresStatus,
      redis: redisStatus,
    },
    timestamp: new Date().toISOString(),
  });
});

await app.register(betaAuthRoutes);
await app.register(paymentsRoutes);
await app.register(analyticsRoutes);
await app.register(plotsRoutes);
await app.register(marketplaceRoutes);

try {
  await initDatabase();
  app.log.info(
    'PostGIS, land_plots, beta_users, plot_listings and plot_transactions ready',
  );
} catch (error) {
  app.log.error(error, 'Failed to initialize PostgreSQL/PostGIS schema');
  process.exit(1);
}

try {
  await app.listen({ port: env.port, host: env.host });
} catch (error) {
  app.log.error(error);
  process.exit(1);
}
