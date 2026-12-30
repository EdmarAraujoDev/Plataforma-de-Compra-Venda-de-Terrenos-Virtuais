import Fastify from 'fastify';
import cors from '@fastify/cors';
import { env } from './config/env.js';
import { initDatabase, pool } from './db/postgres.js';
import { redis } from './db/redis.js';
import { betaAuthRoutes } from './routes/betaAuth.js';
import { marketplaceRoutes } from './routes/marketplace.js';
import { plotsRoutes } from './routes/plots.js';

const app = Fastify({ logger: true });

await app.register(cors, {
  origin: [env.corsOrigin, 'http://127.0.0.1:5173'],
  methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
});

app.addHook('onClose', async () => {
  await pool.end();
  redis.disconnect();
});

app.get('/health', async (_request, reply) => {
  try {
    await pool.query('SELECT 1');
    return reply.status(200).send({
      status: 'ok',
      database: 'connected',
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    app.log.error(error, 'PostgreSQL health check failed');
    return reply.status(503).send({
      status: 'error',
      database: 'disconnected',
      error: error instanceof Error ? error.message : 'Unknown database error',
      timestamp: new Date().toISOString(),
    });
  }
});

await app.register(betaAuthRoutes);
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
