import type { FastifyInstance } from 'fastify';
import { isValidCell } from 'h3-js';
import {
  createPublicClient,
  decodeEventLog,
  formatEther,
  http,
  type Chain,
} from 'viem';
import { baseSepolia, hardhat } from 'viem/chains';
import {
  h3IndexToUint64,
  PLANET_LAND_ABI,
  type LandPlot,
  type LandPlotStatus,
} from '@virtual-planet/shared';
import { env } from '../config/env.js';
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
  tx_hash: string | null;
  token_id: string | null;
  chain_id: number | null;
  updated_at: Date;
}

const TX_HASH_REGEX = /^0x[a-fA-F0-9]{64}$/;

const targetChain: Chain = env.chainId === 31337 ? hardhat : baseSepolia;

const publicClient = createPublicClient({
  chain: targetChain,
  transport: http(env.rpcUrl),
});

function mapRowToLandPlot(row: LandPlotRow): LandPlot {
  return {
    h3Index: row.h3_index,
    ownerAddress: row.owner_address,
    status: row.status,
    price: row.price,
    ...(row.token_id ? { tokenId: row.token_id } : {}),
    ...(row.tx_hash ? { txHash: row.tx_hash } : {}),
    ...(row.chain_id !== null ? { chainId: row.chain_id } : {}),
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
      SELECT h3_index, owner_address, status, price, tx_hash, token_id, chain_id, updated_at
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
        SELECT h3_index, owner_address, status, price, tx_hash, token_id, chain_id, updated_at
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
        price: '0.001',
        center: getH3Center(h3Index),
      };

      return reply.status(200).send(defaultPlot);
    },
  );

  app.post<{
    Params: { h3Index: string };
    Body: { txHash?: string };
  }>('/api/plots/:h3Index/sync-mint', async (request, reply) => {
    const { h3Index } = request.params;
    const txHash = request.body?.txHash?.trim();

    if (!isValidCell(h3Index)) {
      return reply.status(400).send({
        error: 'Invalid h3Index',
        h3Index,
      });
    }

    if (!txHash || !TX_HASH_REGEX.test(txHash)) {
      return reply.status(400).send({
        error: 'Invalid txHash format',
      });
    }

    // Idempotência rápida antes da consulta RPC
    const existingResult = await pool.query<LandPlotRow>(
      `
      SELECT h3_index, owner_address, status, price, tx_hash, token_id, chain_id, updated_at
      FROM land_plots
      WHERE h3_index = $1
      `,
      [h3Index],
    );

    if (existingResult.rows.length > 0) {
      const existing = existingResult.rows[0];
      if (
        existing.tx_hash &&
        existing.tx_hash.toLowerCase() === txHash.toLowerCase()
      ) {
        return reply.status(200).send(mapRowToLandPlot(existing));
      }

      return reply.status(409).send({
        error: 'Plot already sold with a different transaction',
        h3Index,
      });
    }

    let receipt;
    try {
      receipt = await publicClient.waitForTransactionReceipt({
        hash: txHash as `0x${string}`,
        confirmations: 1,
        timeout: 25_000,
      });
    } catch (error) {
      app.log.warn(error, 'Failed to fetch transaction receipt');
      return reply.status(400).send({
        error: 'Transaction receipt not found or timed out',
        txHash,
      });
    }

    if (receipt.status !== 'success') {
      return reply.status(400).send({
        error: 'Transaction reverted on-chain',
        txHash,
      });
    }

    const contractAddress = env.planetLandContractAddress.toLowerCase();
    if (!receipt.to || receipt.to.toLowerCase() !== contractAddress) {
      return reply.status(400).send({
        error: 'Transaction target does not match PlanetLand contract',
        expected: env.planetLandContractAddress,
        actual: receipt.to,
      });
    }

    const expectedH3Id = h3IndexToUint64(h3Index);
    let mintedEvent: {
      buyer: string;
      tokenId: string;
      price: string;
    } | null = null;

    for (const log of receipt.logs) {
      if (log.address.toLowerCase() !== contractAddress) continue;

      try {
        const decoded = decodeEventLog({
          abi: PLANET_LAND_ABI,
          data: log.data,
          topics: log.topics,
        });

        if (
          decoded.eventName === 'PlotMinted' &&
          decoded.args.h3Id === expectedH3Id
        ) {
          mintedEvent = {
            buyer: decoded.args.buyer,
            tokenId: decoded.args.tokenId.toString(),
            price: formatEther(decoded.args.price),
          };
          break;
        }
      } catch {
        // Ignora logs de outros eventos
      }
    }

    if (!mintedEvent) {
      return reply.status(400).send({
        error: 'Matching PlotMinted event not found in transaction logs',
        h3Index,
        txHash,
      });
    }

    const geoJson = h3ToGeoJsonPolygon(h3Index);

    const insertResult = await pool.query<LandPlotRow>(
      `
      INSERT INTO land_plots (
        h3_index,
        owner_address,
        status,
        price,
        geom,
        tx_hash,
        token_id,
        chain_id,
        updated_at
      )
      VALUES ($1, $2, 'SOLD', $3, ST_SetSRID(ST_GeomFromGeoJSON($4), 4326), $5, $6, $7, NOW())
      ON CONFLICT (h3_index) DO NOTHING
      RETURNING h3_index, owner_address, status, price, tx_hash, token_id, chain_id, updated_at
      `,
      [
        h3Index,
        mintedEvent.buyer,
        mintedEvent.price,
        geoJson,
        txHash,
        mintedEvent.tokenId,
        env.chainId,
      ],
    );

    if (insertResult.rows.length === 0) {
      const retryExisting = await pool.query<LandPlotRow>(
        `
        SELECT h3_index, owner_address, status, price, tx_hash, token_id, chain_id, updated_at
        FROM land_plots
        WHERE h3_index = $1
        `,
        [h3Index],
      );

      if (
        retryExisting.rows[0]?.tx_hash?.toLowerCase() === txHash.toLowerCase()
      ) {
        return reply.status(200).send(mapRowToLandPlot(retryExisting.rows[0]));
      }

      return reply.status(409).send({
        error: 'Plot already sold with a different transaction',
        h3Index,
      });
    }

    await invalidatePlotsCache();
    return reply.status(201).send(mapRowToLandPlot(insertResult.rows[0]));
  });

  app.post<{
    Params: { h3Index: string };
    Body: { ownerAddress?: string };
  }>('/api/plots/:h3Index/claim-beta', async (request, reply) => {
    if (!env.enableClaimBeta) {
      return reply.status(403).send({
        error: 'Beta claim endpoint is disabled. Use on-chain mint + /sync-mint.',
      });
    }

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
      RETURNING h3_index, owner_address, status, price, tx_hash, token_id, chain_id, updated_at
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
