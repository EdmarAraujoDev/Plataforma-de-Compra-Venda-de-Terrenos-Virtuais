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
  type PlanetStats,
  type UpdatePlotCustomizationInput,
} from '@virtual-planet/shared';
import { env } from '../config/env.js';
import { pool } from '../db/postgres.js';
import {
  getCachedPlanetStats,
  getCachedPlots,
  invalidatePlotsCache,
  setCachedPlanetStats,
  setCachedPlots,
} from '../db/redis.js';
import { authenticateBetaUser } from '../utils/betaAuth.js';
import {
  getH3Center,
  getPlotMetadata,
  getStaticPlanetCounts,
  h3ToGeoJsonPolygon,
} from '../utils/h3.js';

interface LandPlotRow {
  h3_index: string;
  owner_address: string | null;
  owner_name: string | null;
  status: LandPlotStatus;
  price: string;
  tx_hash: string | null;
  token_id: string | null;
  chain_id: number | null;
  label: string | null;
  description: string | null;
  custom_color: string | null;
  updated_at: Date;
}

const TX_HASH_REGEX = /^0x[a-fA-F0-9]{64}$/;
const HEX_COLOR_REGEX = /^#[0-9A-Fa-f]{6}$/;

const targetChain: Chain = env.chainId === 31337 ? hardhat : baseSepolia;

const publicClient = createPublicClient({
  chain: targetChain,
  transport: http(env.rpcUrl),
});

function mapRowToLandPlot(row: LandPlotRow): LandPlot {
  const meta = getPlotMetadata(row.h3_index, env.activeReleasePhase);
  return {
    h3Index: row.h3_index,
    ownerAddress: row.owner_address,
    ...(row.owner_name ? { ownerName: row.owner_name } : {}),
    status: row.status,
    price: row.price,
    biome: meta.biome,
    rarity: meta.rarity,
    releasePhase: meta.releasePhase,
    locked: meta.locked,
    ...(row.label ? { label: row.label } : {}),
    ...(row.description ? { description: row.description } : {}),
    ...(row.custom_color ? { customColor: row.custom_color } : {}),
    ...(row.token_id ? { tokenId: row.token_id } : {}),
    ...(row.tx_hash ? { txHash: row.tx_hash } : {}),
    ...(row.chain_id !== null ? { chainId: row.chain_id } : {}),
    center: getH3Center(row.h3_index),
    updatedAt: row.updated_at.toISOString(),
  };
}

const PLOT_SELECT_FIELDS = `
  lp.h3_index,
  lp.owner_address,
  u.display_name AS owner_name,
  lp.status,
  lp.price,
  lp.tx_hash,
  lp.token_id,
  lp.chain_id,
  lp.label,
  lp.description,
  lp.custom_color,
  lp.updated_at
`;

export async function plotsRoutes(app: FastifyInstance): Promise<void> {
  app.get('/api/planet/stats', async (_request, reply) => {
    const cached = await getCachedPlanetStats();
    if (cached) {
      reply.header('X-Cache', 'HIT');
      return reply.status(200).send(JSON.parse(cached) as PlanetStats);
    }

    const counts = getStaticPlanetCounts(env.activeReleasePhase);
    const result = await pool.query<{ h3_index: string }>(
      `
      SELECT h3_index
      FROM land_plots
      WHERE status = 'SOLD'
      `,
    );

    let phase1Sold = 0;
    const soldByRarity = {
      COMMON: 0,
      RARE: 0,
      EPIC: 0,
    };

    for (const row of result.rows) {
      const meta = getPlotMetadata(row.h3_index, env.activeReleasePhase);
      if (meta.releasePhase === 1 && meta.biome !== 'OCEAN') {
        phase1Sold++;
      }
      soldByRarity[meta.rarity]++;
    }

    const scarcityPercentage =
      counts.phase1Total > 0
        ? Number(((phase1Sold / counts.phase1Total) * 100).toFixed(2))
        : 0;

    const stats: PlanetStats = {
      activeReleasePhase: env.activeReleasePhase,
      phase1Total: counts.phase1Total,
      phase1Sold,
      totalSold: result.rows.length,
      scarcityPercentage,
      phase2Locked: counts.phase2Total,
      phase3Locked: counts.phase3Total,
      soldByRarity,
    };

    await setCachedPlanetStats(JSON.stringify(stats));
    reply.header('X-Cache', 'MISS');
    return reply.status(200).send(stats);
  });

  app.get('/api/plots', async (_request, reply) => {
    const cached = await getCachedPlots();
    if (cached) {
      reply.header('X-Cache', 'HIT');
      return reply.status(200).send(JSON.parse(cached) as LandPlot[]);
    }

    const result = await pool.query<LandPlotRow>(
      `
      SELECT ${PLOT_SELECT_FIELDS}
      FROM land_plots lp
      LEFT JOIN beta_users u ON LOWER(lp.owner_address) = LOWER(u.wallet_address)
      ORDER BY lp.updated_at DESC
      `,
    );

    const plots = result.rows.map(mapRowToLandPlot);
    await setCachedPlots(JSON.stringify(plots));

    reply.header('X-Cache', 'MISS');
    return reply.status(200).send(plots);
  });

  app.get('/api/my-plots', async (request, reply) => {
    const user = await authenticateBetaUser(request);
    if (!user) {
      return reply.status(401).send({
        error: 'Autenticação Beta necessária.',
      });
    }

    const result = await pool.query<LandPlotRow>(
      `
      SELECT ${PLOT_SELECT_FIELDS}
      FROM land_plots lp
      LEFT JOIN beta_users u ON LOWER(lp.owner_address) = LOWER(u.wallet_address)
      WHERE LOWER(lp.owner_address) = LOWER($1)
      ORDER BY lp.updated_at DESC
      `,
      [user.walletAddress],
    );

    return reply.status(200).send(result.rows.map(mapRowToLandPlot));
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
        SELECT ${PLOT_SELECT_FIELDS}
        FROM land_plots lp
        LEFT JOIN beta_users u ON LOWER(lp.owner_address) = LOWER(u.wallet_address)
        WHERE lp.h3_index = $1
        `,
        [h3Index],
      );

      if (result.rows.length > 0) {
        return reply.status(200).send(mapRowToLandPlot(result.rows[0]));
      }

      const meta = getPlotMetadata(h3Index, env.activeReleasePhase);
      const defaultPlot: LandPlot = {
        h3Index,
        ownerAddress: null,
        status: 'AVAILABLE',
        price: meta.basePrice,
        biome: meta.biome,
        rarity: meta.rarity,
        releasePhase: meta.releasePhase,
        locked: meta.locked,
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

    const existingResult = await pool.query<LandPlotRow>(
      `
      SELECT ${PLOT_SELECT_FIELDS}
      FROM land_plots lp
      LEFT JOIN beta_users u ON LOWER(lp.owner_address) = LOWER(u.wallet_address)
      WHERE lp.h3_index = $1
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
      RETURNING h3_index, owner_address, NULL::text AS owner_name, status, price, tx_hash, token_id, chain_id, label, description, custom_color, updated_at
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
        SELECT ${PLOT_SELECT_FIELDS}
        FROM land_plots lp
        LEFT JOIN beta_users u ON LOWER(lp.owner_address) = LOWER(u.wallet_address)
        WHERE lp.h3_index = $1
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
  }>('/api/plots/:h3Index/claim-beta', async (request, reply) => {
    if (!env.enableClaimBeta) {
      return reply.status(403).send({
        error: 'Beta claim endpoint is disabled. Use on-chain mint + /sync-mint.',
      });
    }

    const user = await authenticateBetaUser(request);
    if (!user) {
      return reply.status(401).send({
        error: 'Entre com seu apelido no Beta para adquirir um terreno.',
      });
    }

    const { h3Index } = request.params;

    if (!isValidCell(h3Index)) {
      return reply.status(400).send({
        error: 'Invalid h3Index',
        h3Index,
      });
    }

    const meta = getPlotMetadata(h3Index, env.activeReleasePhase);

    if (meta.biome === 'OCEAN') {
      return reply.status(403).send({
        error: 'Área oceânica não disponível para compra',
        h3Index,
      });
    }

    if (meta.releasePhase > env.activeReleasePhase) {
      return reply.status(403).send({
        error: `Lote bloqueado: aguardando abertura da Fase ${meta.releasePhase}`,
        h3Index,
        releasePhase: meta.releasePhase,
      });
    }

    const geoJson = h3ToGeoJsonPolygon(h3Index);

    const result = await pool.query<LandPlotRow>(
      `
      INSERT INTO land_plots (h3_index, owner_address, status, price, geom, updated_at)
      VALUES ($1, $2, 'SOLD', $3, ST_SetSRID(ST_GeomFromGeoJSON($4), 4326), NOW())
      ON CONFLICT (h3_index) DO NOTHING
      RETURNING h3_index, owner_address, $5::text AS owner_name, status, price, tx_hash, token_id, chain_id, label, description, custom_color, updated_at
      `,
      [
        h3Index,
        user.walletAddress,
        meta.basePrice,
        geoJson,
        user.displayName,
      ],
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

  app.patch<{
    Params: { h3Index: string };
    Body: UpdatePlotCustomizationInput;
  }>('/api/plots/:h3Index', async (request, reply) => {
    const user = await authenticateBetaUser(request);
    if (!user) {
      return reply.status(401).send({
        error: 'Autenticação Beta necessária.',
      });
    }

    const { h3Index } = request.params;
    if (!isValidCell(h3Index)) {
      return reply.status(400).send({
        error: 'Invalid h3Index',
        h3Index,
      });
    }

    const existingResult = await pool.query<LandPlotRow>(
      `
      SELECT ${PLOT_SELECT_FIELDS}
      FROM land_plots lp
      LEFT JOIN beta_users u ON LOWER(lp.owner_address) = LOWER(u.wallet_address)
      WHERE lp.h3_index = $1
      `,
      [h3Index],
    );

    if (existingResult.rows.length === 0) {
      return reply.status(404).send({
        error: 'Lote ainda não foi adquirido.',
        h3Index,
      });
    }

    const existing = existingResult.rows[0];
    if (
      !existing.owner_address ||
      existing.owner_address.toLowerCase() !== user.walletAddress.toLowerCase()
    ) {
      return reply.status(403).send({
        error: 'Apenas o proprietário pode personalizar este terreno.',
        h3Index,
      });
    }

    const body = request.body ?? {};
    let nextLabel = existing.label;
    let nextDescription = existing.description;
    let nextCustomColor = existing.custom_color;

    if (body.label !== undefined) {
      if (body.label === null || body.label.trim() === '') {
        nextLabel = null;
      } else {
        const trimmed = body.label.trim();
        if (trimmed.length > 40) {
          return reply.status(400).send({
            error: 'O nome do terreno deve ter no máximo 40 caracteres.',
          });
        }
        nextLabel = trimmed;
      }
    }

    if (body.description !== undefined) {
      if (body.description === null || body.description.trim() === '') {
        nextDescription = null;
      } else {
        const trimmed = body.description.trim();
        if (trimmed.length > 240) {
          return reply.status(400).send({
            error: 'A descrição deve ter no máximo 240 caracteres.',
          });
        }
        nextDescription = trimmed;
      }
    }

    if (body.customColor !== undefined) {
      if (body.customColor === null || body.customColor.trim() === '') {
        nextCustomColor = null;
      } else {
        const trimmed = body.customColor.trim();
        if (!HEX_COLOR_REGEX.test(trimmed)) {
          return reply.status(400).send({
            error: 'Cor personalizada inválida. Use o formato #RRGGBB.',
          });
        }
        nextCustomColor = trimmed.toLowerCase();
      }
    }

    const updateResult = await pool.query<LandPlotRow>(
      `
      UPDATE land_plots
      SET label = $2,
          description = $3,
          custom_color = $4,
          updated_at = NOW()
      WHERE h3_index = $1
      RETURNING h3_index, owner_address, $5::text AS owner_name, status, price, tx_hash, token_id, chain_id, label, description, custom_color, updated_at
      `,
      [h3Index, nextLabel, nextDescription, nextCustomColor, user.displayName],
    );

    await invalidatePlotsCache();
    return reply.status(200).send(mapRowToLandPlot(updateResult.rows[0]));
  });
}
