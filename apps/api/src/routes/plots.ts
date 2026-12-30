import type { FastifyInstance } from 'fastify';
import { isValidCell } from 'h3-js';
import type { LandPlot, LandPlotStatus } from '@virtual-planet/shared';
import { pool } from '../db/postgres.js';
import {
  getCachedPlots,
  invalidatePlotsCache,
  setCachedPlots,
} from '../db/redis.js';
import { getH3Center, h3ToGeoJsonPolygon } from '../utils/h3.js';

interface LandPlotRow {
  h3_index: string;
  owner_address: string | null;
  status: LandPlotStatus;
  price: string;
  updated_at: Date;
}

function mapRowToLandPlot(row: LandPlotRow): LandPlot {
  return {
    h3Index: row.h3_index,
    ownerAddress: row.owner_address,
    status: row.status,
    price: row.price,
    center: getH3Center(row.h3_index),
    updatedAt: row.updated_at.toISOString(),
  };
}

export async function plotsRoutes(app: FastifyInstance): Promise<void> {
  app.get('/api/plots', async (_request, reply) => {
    const cached = await getCachedPlots();
    if (cached) {
      reply.header('X-Cache', 'HIT');
      return reply.status(200).send(JSON.parse(cached) as LandPlot[]);
    }

    const result = await pool.query<LandPlotRow>(
      `
      SELECT h3_index, owner_address, status, price, updated_at
      FROM land_plots
      ORDER BY updated_at DESC
      `,
    );

    const plots = result.rows.map(mapRowToLandPlot);
    await setCachedPlots(JSON.stringify(plots));

    reply.header('X-Cache', 'MISS');
    return reply.status(200).send(plots);
  });

  app.get<{ Params: { h3Index: string } }>(
    '/api/plots/:h3Index',
    async (request, reply) => {
      const { h3Index } = request.params;

      if (!isValidCell(h3Index)) {
        return reply.status(400).send({
          error: 'Invalid h3Index',
          h3Index,
        });
      }

      const result = await pool.query<LandPlotRow>(
        `
        SELECT h3_index, owner_address, status, price, updated_at
        FROM land_plots
        WHERE h3_index = $1
        `,
        [h3Index],
      );

      if (result.rows.length > 0) {
        return reply.status(200).send(mapRowToLandPlot(result.rows[0]));
      }

      const defaultPlot: LandPlot = {
        h3Index,
        ownerAddress: null,
        status: 'AVAILABLE',
        price: '0.05',
        center: getH3Center(h3Index),
      };

      return reply.status(200).send(defaultPlot);
    },
  );

  app.post<{
    Params: { h3Index: string };
    Body: { ownerAddress?: string };
  }>('/api/plots/:h3Index/claim-beta', async (request, reply) => {
    const { h3Index } = request.params;
    const ownerAddress = request.body?.ownerAddress?.trim();

    if (!isValidCell(h3Index)) {
      return reply.status(400).send({
        error: 'Invalid h3Index',
        h3Index,
      });
    }

    if (!ownerAddress) {
      return reply.status(400).send({
        error: 'ownerAddress is required',
      });
    }

    const geoJson = h3ToGeoJsonPolygon(h3Index);

    const result = await pool.query<LandPlotRow>(
      `
      INSERT INTO land_plots (h3_index, owner_address, status, price, geom, updated_at)
      VALUES ($1, $2, 'SOLD', '0.05', ST_SetSRID(ST_GeomFromGeoJSON($3), 4326), NOW())
      ON CONFLICT (h3_index) DO NOTHING
      RETURNING h3_index, owner_address, status, price, updated_at
      `,
      [h3Index, ownerAddress, geoJson],
    );

    if (result.rows.length === 0) {
      return reply.status(409).send({
        error: 'Plot already claimed or sold',
        h3Index,
      });
    }

    await invalidatePlotsCache();

    return reply.status(201).send(mapRowToLandPlot(result.rows[0]));
  });
}
