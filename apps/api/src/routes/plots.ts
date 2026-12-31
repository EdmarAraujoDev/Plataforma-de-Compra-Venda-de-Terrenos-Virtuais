import crypto from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { getResolution, isValidCell } from 'h3-js';
import {
  createPublicClient,
  decodeEventLog,
  formatEther,
  http,
  type Chain,
} from 'viem';
import { baseSepolia, hardhat } from 'viem/chains';
import {
  getParentCell,
  h3IndexToUint64,
  isPlotResolution,
  PLANET_LAND_ABI,
  PLOT_RESOLUTION,
  type EconomyBiomeBreakdown,
  type EconomyRarityBreakdown,
  type LandBiome,
  type LandPlot,
  type LandPlotStatus,
  type LandRarity,
  type PlanetEconomyStats,
  type PlanetStats,
  type PlotActivityItem,
  type PlotOverviewItem,
  type PlotSearchResult,
  type PlotTransaction,
  type PlotTransactionType,
  type UpdatePlotCustomizationInput,
} from '@virtual-planet/shared';
import { env } from '../config/env.js';
import { pool } from '../db/postgres.js';
import {
  getCachedActivity,
  getCachedEconomy,
  getCachedOverview,
  getCachedPlanetStats,
  getCachedPlots,
  invalidatePlanetCaches,
  setCachedActivity,
  setCachedEconomy,
  setCachedOverview,
  setCachedPlanetStats,
  setCachedPlots,
} from '../db/redis.js';
import { authenticateBetaUser } from '../utils/betaAuth.js';
import { formatMicroUnits, parseMicroUnits } from '../utils/currency.js';
import {
  getH3Center,
  getPlotMetadata,
  getStaticPlanetCounts,
  h3ToGeoJsonPolygon,
} from '../utils/h3.js';

export interface LandPlotRow {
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
  listing_id: string | null;
  listing_price: string | null;
  listing_seller_address: string | null;
  listing_seller_name: string | null;
  listing_created_at: Date | null;
}

interface PlotTransactionRow {
  id: string;
  h3_index: string;
  type: PlotTransactionType;
  seller_address: string | null;
  seller_name: string | null;
  buyer_address: string;
  buyer_name: string | null;
  gross_price: string;
  platform_fee: string;
  net_to_seller: string;
  created_at: Date;
}

const TX_HASH_REGEX = /^0x[a-fA-F0-9]{64}$/;
const HEX_COLOR_REGEX = /^#[0-9A-Fa-f]{6}$/;

const targetChain: Chain = env.chainId === 31337 ? hardhat : baseSepolia;

const publicClient = createPublicClient({
  chain: targetChain,
  transport: http(env.rpcUrl),
});

export function mapRowToLandPlot(row: LandPlotRow): LandPlot {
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
    listing:
      row.listing_id && row.listing_price && row.listing_seller_address
        ? {
            id: row.listing_id,
            price: row.listing_price,
            sellerAddress: row.listing_seller_address,
            ...(row.listing_seller_name
              ? { sellerName: row.listing_seller_name }
              : {}),
            createdAt: (
              row.listing_created_at ?? row.updated_at
            ).toISOString(),
          }
        : null,
    ...(row.token_id ? { tokenId: row.token_id } : {}),
    ...(row.tx_hash ? { txHash: row.tx_hash } : {}),
    ...(row.chain_id !== null ? { chainId: row.chain_id } : {}),
    center: getH3Center(row.h3_index),
    updatedAt: row.updated_at.toISOString(),
  };
}

export const PLOT_SELECT_FIELDS = `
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
  lp.updated_at,
  pl.id AS listing_id,
  pl.price::text AS listing_price,
  pl.seller_address AS listing_seller_address,
  su.display_name AS listing_seller_name,
  pl.created_at AS listing_created_at
`;

export const PLOT_FROM_JOINS = `
  FROM land_plots lp
  LEFT JOIN beta_users u ON LOWER(lp.owner_address) = LOWER(u.wallet_address)
  LEFT JOIN plot_listings pl ON pl.h3_index = lp.h3_index AND pl.status = 'ACTIVE'
  LEFT JOIN beta_users su ON LOWER(pl.seller_address) = LOWER(su.wallet_address)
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
      if (!isPlotResolution(row.h3_index)) continue;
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

  app.get('/api/planet/economy', async (_request, reply) => {
    const cached = await getCachedEconomy();
    if (cached) {
      reply.header('X-Cache', 'HIT');
      return reply.status(200).send(JSON.parse(cached) as PlanetEconomyStats);
    }

    const counts = getStaticPlanetCounts(env.activeReleasePhase);

    const [
      usersCountRes,
      txAggRes,
      listingsAggRes,
      soldPlotsRes,
      activeListingsRes,
    ] = await Promise.all([
      pool.query<{ total_users: string }>(
        `SELECT COUNT(*)::text AS total_users FROM beta_users`,
      ),
      pool.query<{
        primary_count: string;
        secondary_count: string;
        primary_volume: string;
        secondary_volume: string;
        total_volume: string;
        simulated_treasury: string;
        avg_secondary: string | null;
      }>(`
        SELECT
          COUNT(*) FILTER (WHERE type = 'PRIMARY_CLAIM')::text AS primary_count,
          COUNT(*) FILTER (WHERE type = 'SECONDARY_SALE')::text AS secondary_count,
          COALESCE(SUM(gross_price) FILTER (WHERE type = 'PRIMARY_CLAIM'), 0)::NUMERIC(18, 6)::text AS primary_volume,
          COALESCE(SUM(gross_price) FILTER (WHERE type = 'SECONDARY_SALE'), 0)::NUMERIC(18, 6)::text AS secondary_volume,
          COALESCE(SUM(gross_price), 0)::NUMERIC(18, 6)::text AS total_volume,
          COALESCE(SUM(platform_fee), 0)::NUMERIC(18, 6)::text AS simulated_treasury,
          AVG(gross_price) FILTER (WHERE type = 'SECONDARY_SALE')::NUMERIC(18, 6)::text AS avg_secondary
        FROM plot_transactions
      `),
      pool.query<{
        active_count: string;
        floor_price: string | null;
      }>(`
        SELECT
          COUNT(*)::text AS active_count,
          MIN(price)::NUMERIC(18, 6)::text AS floor_price
        FROM plot_listings
        WHERE status = 'ACTIVE'
      `),
      pool.query<{ h3_index: string }>(
        `SELECT h3_index FROM land_plots WHERE status = 'SOLD'`,
      ),
      pool.query<{ h3_index: string; price: string }>(
        `
        SELECT h3_index, price::NUMERIC(18, 6)::text AS price
        FROM plot_listings
        WHERE status = 'ACTIVE'
        `,
      ),
    ]);

    let soldPhase1Count = 0;
    const soldByRarity: Record<LandRarity, number> = {
      COMMON: 0,
      RARE: 0,
      EPIC: 0,
    };
    const soldByBiome: Record<Exclude<LandBiome, 'OCEAN'>, number> = {
      PLAINS: 0,
      FOREST: 0,
      DESERT: 0,
      MOUNTAIN: 0,
    };

    for (const row of soldPlotsRes.rows) {
      if (!isPlotResolution(row.h3_index)) continue;
      const meta = getPlotMetadata(row.h3_index, env.activeReleasePhase);
      if (meta.biome !== 'OCEAN' && meta.releasePhase === 1) {
        soldPhase1Count++;
        soldByRarity[meta.rarity]++;
        soldByBiome[meta.biome]++;
      }
    }

    const listingsByRarityCount: Record<LandRarity, number> = {
      COMMON: 0,
      RARE: 0,
      EPIC: 0,
    };
    const floorByRarityMicro: Record<LandRarity, bigint | null> = {
      COMMON: null,
      RARE: null,
      EPIC: null,
    };

    for (const row of activeListingsRes.rows) {
      if (!isPlotResolution(row.h3_index)) continue;
      const meta = getPlotMetadata(row.h3_index, env.activeReleasePhase);
      listingsByRarityCount[meta.rarity]++;
      const priceMicro = parseMicroUnits(row.price);
      if (priceMicro !== null) {
        const currentFloor = floorByRarityMicro[meta.rarity];
        if (currentFloor === null || priceMicro < currentFloor) {
          floorByRarityMicro[meta.rarity] = priceMicro;
        }
      }
    }

    const rarities: LandRarity[] = ['COMMON', 'RARE', 'EPIC'];
    const byRarity: EconomyRarityBreakdown[] = rarities.map((rarity) => ({
      rarity,
      totalPhase1: counts.phase1ByRarity[rarity],
      soldCount: soldByRarity[rarity],
      activeListings: listingsByRarityCount[rarity],
      floorPrice:
        floorByRarityMicro[rarity] !== null
          ? formatMicroUnits(floorByRarityMicro[rarity]!)
          : null,
    }));

    const biomes: Array<Exclude<LandBiome, 'OCEAN'>> = [
      'PLAINS',
      'FOREST',
      'DESERT',
      'MOUNTAIN',
    ];
    const byBiome: EconomyBiomeBreakdown[] = biomes.map((biome) => ({
      biome,
      totalPhase1: counts.phase1ByBiome[biome],
      soldCount: soldByBiome[biome],
    }));

    const txAgg = txAggRes.rows[0];
    const listingsAgg = listingsAggRes.rows[0];
    const scarcityPercent =
      counts.phase1Total > 0
        ? Number(((soldPhase1Count / counts.phase1Total) * 100).toFixed(2))
        : 0;

    const economy: PlanetEconomyStats = {
      activePhase: env.activeReleasePhase,
      totalPhase1LandPlots: counts.phase1Total,
      soldPhase1Count,
      scarcityPercent,
      totalUsers: Number(usersCountRes.rows[0]?.total_users ?? 0),
      activeListingsCount: Number(listingsAgg?.active_count ?? 0),
      floorPrice: listingsAgg?.floor_price ?? null,
      averageSecondaryPrice: txAgg?.avg_secondary ?? null,
      primarySalesCount: Number(txAgg?.primary_count ?? 0),
      secondarySalesCount: Number(txAgg?.secondary_count ?? 0),
      primaryVolume: txAgg?.primary_volume ?? '0.000000',
      secondaryVolume: txAgg?.secondary_volume ?? '0.000000',
      totalVolume: txAgg?.total_volume ?? '0.000000',
      simulatedTreasury: txAgg?.simulated_treasury ?? '0.000000',
      byRarity,
      byBiome,
      updatedAt: new Date().toISOString(),
    };

    await setCachedEconomy(JSON.stringify(economy));
    reply.header('X-Cache', 'MISS');
    return reply.status(200).send(economy);
  });

  app.get<{ Querystring: { limit?: string } }>(
    '/api/planet/activity',
    async (request, reply) => {
      const parsedLimit = Number(request.query?.limit) || 20;
      const limit = Math.max(1, Math.min(50, Math.floor(parsedLimit)));

      const cached = await getCachedActivity(limit);
      if (cached) {
        reply.header('X-Cache', 'HIT');
        return reply.status(200).send(JSON.parse(cached) as PlotActivityItem[]);
      }

      const result = await pool.query<
        PlotTransactionRow & { label: string | null }
      >(
        `
        SELECT
          t.id,
          t.h3_index,
          t.type,
          t.seller_address,
          su.display_name AS seller_name,
          t.buyer_address,
          bu.display_name AS buyer_name,
          t.gross_price::text AS gross_price,
          t.platform_fee::text AS platform_fee,
          t.net_to_seller::text AS net_to_seller,
          t.created_at,
          lp.label
        FROM plot_transactions t
        LEFT JOIN beta_users su ON LOWER(t.seller_address) = LOWER(su.wallet_address)
        LEFT JOIN beta_users bu ON LOWER(t.buyer_address) = LOWER(bu.wallet_address)
        LEFT JOIN land_plots lp ON lp.h3_index = t.h3_index
        ORDER BY t.created_at DESC
        LIMIT $1
        `,
        [limit],
      );

      const items: PlotActivityItem[] = result.rows.map((row) => {
        const meta = getPlotMetadata(row.h3_index, env.activeReleasePhase);
        return {
          id: row.id,
          h3Index: row.h3_index,
          type: row.type,
          ...(row.seller_address ? { sellerAddress: row.seller_address } : {}),
          ...(row.seller_name ? { sellerName: row.seller_name } : {}),
          buyerAddress: row.buyer_address,
          ...(row.buyer_name ? { buyerName: row.buyer_name } : {}),
          grossPrice: row.gross_price,
          platformFee: row.platform_fee,
          netToSeller: row.net_to_seller,
          createdAt: row.created_at.toISOString(),
          ...(row.label ? { label: row.label } : {}),
          biome: meta.biome,
          rarity: meta.rarity,
          releasePhase: meta.releasePhase,
        };
      });

      await setCachedActivity(limit, JSON.stringify(items));
      reply.header('X-Cache', 'MISS');
      return reply.status(200).send(items);
    },
  );

  app.get<{ Querystring: { macroRes?: string } }>(
    '/api/plots/overview',
    async (request, reply) => {
      const macroRes = Number(request.query?.macroRes) === 3 ? 3 : 2;
      const cached = await getCachedOverview(macroRes);
      if (cached) {
        reply.header('X-Cache', 'HIT');
        return reply.status(200).send(JSON.parse(cached) as PlotOverviewItem[]);
      }

      const result = await pool.query<{
        h3_index: string;
        has_listing: boolean;
      }>(`
        SELECT
          lp.h3_index,
          (pl.id IS NOT NULL) AS has_listing
        FROM land_plots lp
        LEFT JOIN plot_listings pl
          ON pl.h3_index = lp.h3_index AND pl.status = 'ACTIVE'
        WHERE lp.status = 'SOLD'
      `);

      const agg = new Map<string, PlotOverviewItem>();
      for (const row of result.rows) {
        if (!isPlotResolution(row.h3_index)) continue;
        const macroCell = getParentCell(row.h3_index, macroRes);
        const existing = agg.get(macroCell) ?? {
          macroCell,
          soldCount: 0,
          listedCount: 0,
          hasActiveListing: false,
        };
        existing.soldCount++;
        if (row.has_listing) {
          existing.listedCount++;
          existing.hasActiveListing = true;
        }
        agg.set(macroCell, existing);
      }

      const overview = Array.from(agg.values());
      await setCachedOverview(macroRes, JSON.stringify(overview));
      reply.header('X-Cache', 'MISS');
      return reply.status(200).send(overview);
    },
  );

  app.get<{ Querystring: { bbox?: string; parents?: string } }>(
    '/api/plots',
    async (request, reply) => {
      const rawBbox = request.query?.bbox?.trim();
      const rawParents = request.query?.parents?.trim();

      if (!rawBbox && !rawParents) {
        const cached = await getCachedPlots();
        if (cached) {
          reply.header('X-Cache', 'HIT');
          return reply.status(200).send(JSON.parse(cached) as LandPlot[]);
        }

        const result = await pool.query<LandPlotRow>(
          `
          SELECT ${PLOT_SELECT_FIELDS}
          ${PLOT_FROM_JOINS}
          ORDER BY lp.updated_at DESC
          LIMIT 2000
          `,
        );

        const plots = result.rows
          .filter((row) => isPlotResolution(row.h3_index))
          .map(mapRowToLandPlot);
        await setCachedPlots(JSON.stringify(plots));

        reply.header('X-Cache', 'MISS');
        return reply.status(200).send(plots);
      }

      if (rawBbox) {
        const parts = rawBbox.split(',').map(Number);
        if (parts.length !== 4 || parts.some((n) => !Number.isFinite(n))) {
          return reply.status(400).send({ error: 'Invalid bbox format' });
        }

        const clamp = (val: number, min: number, max: number) =>
          Math.max(min, Math.min(max, val));

        const minLng = clamp(parts[0], -180, 180);
        const minLat = clamp(parts[1], -85, 85);
        const maxLng = clamp(parts[2], -180, 180);
        const maxLat = clamp(parts[3], -85, 85);

        const south = Math.min(minLat, maxLat);
        const north = Math.max(minLat, maxLat);

        const result =
          minLng <= maxLng
            ? await pool.query<LandPlotRow>(
                `
                SELECT ${PLOT_SELECT_FIELDS}
                ${PLOT_FROM_JOINS}
                WHERE ST_Intersects(lp.geom, ST_MakeEnvelope($1, $2, $3, $4, 4326))
                ORDER BY lp.updated_at DESC
                LIMIT 2000
                `,
                [minLng, south, maxLng, north],
              )
            : await pool.query<LandPlotRow>(
                `
                SELECT ${PLOT_SELECT_FIELDS}
                ${PLOT_FROM_JOINS}
                WHERE (
                  ST_Intersects(lp.geom, ST_MakeEnvelope($1, $2, 180, $4, 4326))
                  OR ST_Intersects(lp.geom, ST_MakeEnvelope(-180, $2, $3, $4, 4326))
                )
                ORDER BY lp.updated_at DESC
                LIMIT 2000
                `,
                [minLng, south, maxLng, north],
              );

        return reply
          .status(200)
          .send(
            result.rows
              .filter((row) => isPlotResolution(row.h3_index))
              .map(mapRowToLandPlot),
          );
      }

      // Filtro ?parents=h3_a,h3_b,...
      const parentList = (rawParents ?? '')
        .split(',')
        .map((s) => s.trim())
        .filter((s) => isValidCell(s) && getResolution(s) < PLOT_RESOLUTION);

      if (parentList.length === 0) {
        return reply.status(200).send([]);
      }

      const parentRes = getResolution(parentList[0]);
      const parentSet = new Set(parentList);

      const result = await pool.query<LandPlotRow>(
        `
        SELECT ${PLOT_SELECT_FIELDS}
        ${PLOT_FROM_JOINS}
        ORDER BY lp.updated_at DESC
        LIMIT 2000
        `,
      );

      const filtered = result.rows
        .filter(
          (row) =>
            isPlotResolution(row.h3_index) &&
            parentSet.has(getParentCell(row.h3_index, parentRes)),
        )
        .map(mapRowToLandPlot);

      return reply.status(200).send(filtered);
    },
  );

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
      ${PLOT_FROM_JOINS}
      WHERE LOWER(lp.owner_address) = LOWER($1)
      ORDER BY lp.updated_at DESC
      `,
      [user.walletAddress],
    );

    return reply
      .status(200)
      .send(
        result.rows
          .filter((row) => isPlotResolution(row.h3_index))
          .map(mapRowToLandPlot),
      );
  });

  app.get<{ Querystring: { q?: string } }>(
    '/api/plots/search',
    async (request, reply) => {
      const rawQuery = request.query?.q?.trim() ?? '';
      if (rawQuery.length < 2) {
        return reply.status(200).send([]);
      }

      const normalizedH3 = rawQuery.toLowerCase();
      const results: PlotSearchResult[] = [];
      let exactH3Included: string | null = null;

      if (isPlotResolution(normalizedH3)) {
        exactH3Included = normalizedH3;
        const exactRes = await pool.query<LandPlotRow>(
          `
          SELECT ${PLOT_SELECT_FIELDS}
          ${PLOT_FROM_JOINS}
          WHERE lp.h3_index = $1
          LIMIT 1
          `,
          [normalizedH3],
        );

        const meta = getPlotMetadata(normalizedH3, env.activeReleasePhase);
        if (exactRes.rows.length > 0) {
          const row = exactRes.rows[0];
          results.push({
            h3Index: row.h3_index,
            status: row.status,
            ...(row.label ? { label: row.label } : {}),
            ...(row.owner_name ? { ownerName: row.owner_name } : {}),
            ownerAddress: row.owner_address,
            ...(row.custom_color ? { customColor: row.custom_color } : {}),
            biome: meta.biome,
            rarity: meta.rarity,
            releasePhase: meta.releasePhase,
            locked: meta.locked,
            price: row.listing_price ?? row.price,
            hasActiveListing: Boolean(row.listing_id),
            ...(row.listing_price ? { listingPrice: row.listing_price } : {}),
          });
        } else {
          results.push({
            h3Index: normalizedH3,
            status: 'AVAILABLE',
            ownerAddress: null,
            biome: meta.biome,
            rarity: meta.rarity,
            releasePhase: meta.releasePhase,
            locked: meta.locked,
            price: meta.basePrice,
            hasActiveListing: false,
          });
        }
      }

      const remaining = 20 - results.length;
      if (remaining > 0) {
        const pattern = `%${rawQuery}%`;
        const textRes = await pool.query<LandPlotRow>(
          `
          SELECT ${PLOT_SELECT_FIELDS}
          ${PLOT_FROM_JOINS}
          WHERE (
            lp.h3_index ILIKE $1
            OR lp.label ILIKE $1
            OR lp.owner_address ILIKE $1
            OR u.display_name ILIKE $1
            OR u.handle ILIKE $1
          )
          AND ($2::text IS NULL OR lp.h3_index <> $2)
          ORDER BY (pl.id IS NOT NULL) DESC, lp.updated_at DESC
          LIMIT $3
          `,
          [pattern, exactH3Included, remaining],
        );

        for (const row of textRes.rows) {
          if (!isPlotResolution(row.h3_index)) continue;
          const meta = getPlotMetadata(row.h3_index, env.activeReleasePhase);
          results.push({
            h3Index: row.h3_index,
            status: row.status,
            ...(row.label ? { label: row.label } : {}),
            ...(row.owner_name ? { ownerName: row.owner_name } : {}),
            ownerAddress: row.owner_address,
            ...(row.custom_color ? { customColor: row.custom_color } : {}),
            biome: meta.biome,
            rarity: meta.rarity,
            releasePhase: meta.releasePhase,
            locked: meta.locked,
            price: row.listing_price ?? row.price,
            hasActiveListing: Boolean(row.listing_id),
            ...(row.listing_price ? { listingPrice: row.listing_price } : {}),
          });
        }
      }

      return reply.status(200).send(results);
    },
  );

  app.get<{ Params: { h3Index: string } }>(
    '/api/plots/:h3Index',
    async (request, reply) => {
      const { h3Index } = request.params;

      if (!isPlotResolution(h3Index)) {
        return reply.status(400).send({
          error: `h3Index deve ser uma célula válida da Resolução ${PLOT_RESOLUTION}`,
          h3Index,
        });
      }

      const result = await pool.query<LandPlotRow>(
        `
        SELECT ${PLOT_SELECT_FIELDS}
        ${PLOT_FROM_JOINS}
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
        listing: null,
        center: getH3Center(h3Index),
      };

      return reply.status(200).send(defaultPlot);
    },
  );

  app.get<{ Params: { h3Index: string } }>(
    '/api/plots/:h3Index/history',
    async (request, reply) => {
      const { h3Index } = request.params;

      if (!isPlotResolution(h3Index)) {
        return reply.status(400).send({
          error: `h3Index deve ser uma célula válida da Resolução ${PLOT_RESOLUTION}`,
          h3Index,
        });
      }

      const result = await pool.query<PlotTransactionRow>(
        `
        SELECT
          t.id,
          t.h3_index,
          t.type,
          t.seller_address,
          su.display_name AS seller_name,
          t.buyer_address,
          bu.display_name AS buyer_name,
          t.gross_price::text AS gross_price,
          t.platform_fee::text AS platform_fee,
          t.net_to_seller::text AS net_to_seller,
          t.created_at
        FROM plot_transactions t
        LEFT JOIN beta_users su ON LOWER(t.seller_address) = LOWER(su.wallet_address)
        LEFT JOIN beta_users bu ON LOWER(t.buyer_address) = LOWER(bu.wallet_address)
        WHERE t.h3_index = $1
        ORDER BY t.created_at DESC
        LIMIT 20
        `,
        [h3Index],
      );

      const history: PlotTransaction[] = result.rows.map((row) => ({
        id: row.id,
        h3Index: row.h3_index,
        type: row.type,
        ...(row.seller_address ? { sellerAddress: row.seller_address } : {}),
        ...(row.seller_name ? { sellerName: row.seller_name } : {}),
        buyerAddress: row.buyer_address,
        ...(row.buyer_name ? { buyerName: row.buyer_name } : {}),
        grossPrice: row.gross_price,
        platformFee: row.platform_fee,
        netToSeller: row.net_to_seller,
        createdAt: row.created_at.toISOString(),
      }));

      return reply.status(200).send(history);
    },
  );

  app.post<{
    Params: { h3Index: string };
    Body: { txHash?: string };
  }>('/api/plots/:h3Index/sync-mint', async (request, reply) => {
    const { h3Index } = request.params;
    const txHash = request.body?.txHash?.trim();

    if (!isPlotResolution(h3Index)) {
      return reply.status(400).send({
        error: `h3Index deve ser uma célula válida da Resolução ${PLOT_RESOLUTION}`,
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
      ${PLOT_FROM_JOINS}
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
      RETURNING
        h3_index, owner_address, NULL::text AS owner_name, status, price,
        tx_hash, token_id, chain_id, label, description, custom_color, updated_at,
        NULL::uuid AS listing_id, NULL::text AS listing_price, NULL::text AS listing_seller_address,
        NULL::text AS listing_seller_name, NULL::timestamp AS listing_created_at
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
        ${PLOT_FROM_JOINS}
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

    await invalidatePlanetCaches();
    return reply.status(201).send(mapRowToLandPlot(insertResult.rows[0]));
  });

  app.post<{
    Params: { h3Index: string };
  }>(
    '/api/plots/:h3Index/claim-beta',
    { config: { rateLimit: { max: 40, timeWindow: '1 minute' } } },
    async (request, reply) => {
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

    if (!isPlotResolution(h3Index)) {
      return reply.status(400).send({
        error: `h3Index deve ser uma célula válida da Resolução ${PLOT_RESOLUTION}`,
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

    const priceMicro = parseMicroUnits(meta.basePrice);
    if (priceMicro === null) {
      return reply.status(500).send({ error: 'Invalid base price configuration' });
    }

    const geoJson = h3ToGeoJsonPolygon(h3Index);
    const client = await pool.connect();

    try {
      await client.query('BEGIN');

      const buyerRes = await client.query<{ balance: string }>(
        `
        SELECT balance::text AS balance
        FROM beta_users
        WHERE id = $1
        FOR UPDATE
        `,
        [user.id],
      );

      if (buyerRes.rows.length === 0) {
        await client.query('ROLLBACK');
        return reply.status(401).send({ error: 'Sessão Beta inválida.' });
      }

      const balanceMicro = parseMicroUnits(buyerRes.rows[0].balance) ?? 0n;
      if (balanceMicro < priceMicro) {
        await client.query('ROLLBACK');
        return reply.status(400).send({
          error: `Saldo Beta insuficiente. Necessário ${meta.basePrice} ETH Beta.`,
        });
      }

      const insertResult = await client.query<LandPlotRow>(
        `
        INSERT INTO land_plots (h3_index, owner_address, status, price, geom, updated_at)
        VALUES ($1, $2, 'SOLD', $3, ST_SetSRID(ST_GeomFromGeoJSON($4), 4326), NOW())
        ON CONFLICT (h3_index) DO NOTHING
        RETURNING
          h3_index, owner_address, $5::text AS owner_name, status, price,
          tx_hash, token_id, chain_id, label, description, custom_color, updated_at,
          NULL::uuid AS listing_id, NULL::text AS listing_price, NULL::text AS listing_seller_address,
          NULL::text AS listing_seller_name, NULL::timestamp AS listing_created_at
        `,
        [
          h3Index,
          user.walletAddress,
          meta.basePrice,
          geoJson,
          user.displayName,
        ],
      );

      if (insertResult.rows.length === 0) {
        await client.query('ROLLBACK');
        return reply.status(409).send({
          error: 'Plot already claimed or sold',
          h3Index,
        });
      }

      const nextBalance = formatMicroUnits(balanceMicro - priceMicro);
      await client.query(
        `
        UPDATE beta_users
        SET balance = $2
        WHERE id = $1
        `,
        [user.id, nextBalance],
      );

      await client.query(
        `
        INSERT INTO plot_transactions (
          id, h3_index, type, seller_address, buyer_address, gross_price, platform_fee, net_to_seller
        )
        VALUES ($1, $2, 'PRIMARY_CLAIM', NULL, $3, $4, 0, 0)
        `,
        [crypto.randomUUID(), h3Index, user.walletAddress, meta.basePrice],
      );

      await client.query('COMMIT');
      await invalidatePlanetCaches();

      return reply.status(201).send({
        ...mapRowToLandPlot(insertResult.rows[0]),
        buyerBalance: nextBalance,
      });
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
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
    if (!isPlotResolution(h3Index)) {
      return reply.status(400).send({
        error: `h3Index deve ser uma célula válida da Resolução ${PLOT_RESOLUTION}`,
        h3Index,
      });
    }

    const existingResult = await pool.query<LandPlotRow>(
      `
      SELECT ${PLOT_SELECT_FIELDS}
      ${PLOT_FROM_JOINS}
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

    await pool.query(
      `
      UPDATE land_plots
      SET label = $2,
          description = $3,
          custom_color = $4,
          updated_at = NOW()
      WHERE h3_index = $1
      `,
      [h3Index, nextLabel, nextDescription, nextCustomColor],
    );

    const updatedResult = await pool.query<LandPlotRow>(
      `
      SELECT ${PLOT_SELECT_FIELDS}
      ${PLOT_FROM_JOINS}
      WHERE lp.h3_index = $1
      `,
      [h3Index],
    );

    await invalidatePlanetCaches();
    return reply.status(200).send(mapRowToLandPlot(updatedResult.rows[0]));
  });
}
