import type { FastifyInstance } from 'fastify';
import { cellToChildren, gridDisk, isValidCell } from 'h3-js';
import {
  getParentCell,
  getPhase1MacroCells,
  isPlotResolution,
  MACRO_RESOLUTION,
  PLOT_RESOLUTION,
  resolvePlotLocationName,
  type CuratedPlotItem,
  type LandPlotStatus,
  type LandRarity,
  type NeighborCellStatus,
  type PlotNeighborhoodAnalytics,
  type ProOpportunityItem,
  type ProStrategyOverview,
  type ReleasePhase,
} from '@virtual-planet/shared';
import { env } from '../config/env.js';
import { pool } from '../db/postgres.js';
import {
  getCachedCurated,
  getCachedPlotAnalytics,
  getCachedProStrategy,
  setCachedCurated,
  setCachedPlotAnalytics,
  setCachedProStrategy,
} from '../db/redis.js';
import { formatMicroUnits, parseMicroUnits } from '../utils/currency.js';
import { getH3Center, getPlotMetadata } from '../utils/h3.js';

interface Phase1Candidate {
  h3Index: string;
  lat: number;
  lng: number;
  biome: Exclude<ReturnType<typeof getPlotMetadata>['biome'], 'OCEAN'>;
  rarity: LandRarity;
  basePrice: string;
  macroCell: string;
}

let cachedPhase1Candidates: Phase1Candidate[] | null = null;
const phase1ByMacroMap = new Map<string, number>();

function getPhase1Candidates(activeReleasePhase: ReleasePhase): Phase1Candidate[] {
  if (cachedPhase1Candidates) return cachedPhase1Candidates;

  const list: Phase1Candidate[] = [];
  phase1ByMacroMap.clear();

  for (const macroCell of getPhase1MacroCells()) {
    let macroLandCount = 0;
    for (const plotCell of cellToChildren(macroCell, PLOT_RESOLUTION)) {
      const meta = getPlotMetadata(plotCell, activeReleasePhase);
      if (meta.biome === 'OCEAN' || meta.locked) continue;
      macroLandCount++;
      const { lat, lng } = getH3Center(plotCell);
      list.push({
        h3Index: plotCell,
        lat,
        lng,
        biome: meta.biome,
        rarity: meta.rarity,
        basePrice: meta.basePrice,
        macroCell,
      });
    }
    phase1ByMacroMap.set(macroCell, macroLandCount);
  }

  cachedPhase1Candidates = list;
  return list;
}

function getMacroPhase1Count(
  macroCell: string,
  activeReleasePhase: ReleasePhase,
): number {
  getPhase1Candidates(activeReleasePhase);
  return phase1ByMacroMap.get(macroCell) ?? 0;
}

function computeSpreadPercent(
  priceStr: string,
  floorPriceStr: string | null,
): number | null {
  if (!floorPriceStr) return null;
  const priceMicro = parseMicroUnits(priceStr);
  const floorMicro = parseMicroUnits(floorPriceStr);
  if (priceMicro === null || floorMicro === null || floorMicro <= 0n) {
    return null;
  }
  const diff = Number(priceMicro - floorMicro);
  const floorNum = Number(floorMicro);
  return Math.round((diff / floorNum) * 1000) / 10;
}

export async function analyticsRoutes(app: FastifyInstance) {
  /**
   * GET /api/plots/curated
   * Recomendações rápidas reais da Fase 1 para o Modo Explorar.
   */
  app.get('/api/plots/curated', async (_request, reply) => {
    const cached = await getCachedCurated();
    if (cached) {
      return reply
        .header('Content-Type', 'application/json')
        .header('X-Cache', 'HIT')
        .send(cached);
    }

    const candidates = getPhase1Candidates(env.activeReleasePhase);
    const [soldResult, listingResult] = await Promise.all([
      pool.query<{ h3_index: string }>('SELECT h3_index FROM land_plots'),
      pool.query<{
        h3_index: string;
        price: string;
        seller_address: string;
      }>(
        `SELECT h3_index, price::text, seller_address
         FROM plot_listings
         WHERE status = 'ACTIVE'
         ORDER BY price ASC, created_at DESC
         LIMIT 5`,
      ),
    ]);

    const soldSet = new Set(soldResult.rows.map((r) => r.h3_index));
    const available = candidates.filter((c) => !soldSet.has(c.h3Index));

    const curated: CuratedPlotItem[] = [];
    const usedIds = new Set<string>();

    // 1. Destaque (EPIC ou RARE em região conhecida)
    const epicOrRare =
      available.find((c) => c.rarity === 'EPIC') ??
      available.find((c) => c.rarity === 'RARE') ??
      available[0];
    if (epicOrRare) {
      usedIds.add(epicOrRare.h3Index);
      curated.push({
        category: 'destaque',
        label: 'Destaque',
        h3Index: epicOrRare.h3Index,
        lat: epicOrRare.lat,
        lng: epicOrRare.lng,
        locationName: resolvePlotLocationName(
          epicOrRare.lat,
          epicOrRare.lng,
          epicOrRare.h3Index,
        ),
        rarity: epicOrRare.rarity,
        biome: epicOrRare.biome,
        price: epicOrRare.basePrice,
        reason: 'Lote em região de destaque disponível na Fase 1',
      });
    }

    // 2. Mais acessível (COMMON)
    const commonPick = available.find(
      (c) => c.rarity === 'COMMON' && !usedIds.has(c.h3Index),
    );
    if (commonPick) {
      usedIds.add(commonPick.h3Index);
      curated.push({
        category: 'maisAcessivel',
        label: 'Mais acessível',
        h3Index: commonPick.h3Index,
        lat: commonPick.lat,
        lng: commonPick.lng,
        locationName: resolvePlotLocationName(
          commonPick.lat,
          commonPick.lng,
          commonPick.h3Index,
        ),
        rarity: commonPick.rarity,
        biome: commonPick.biome,
        price: commonPick.basePrice,
        reason: 'Menor preço base da Fase 1 para começar no planeta',
      });
    }

    // 3. Raro disponível
    const rarePick = available.find(
      (c) =>
        (c.rarity === 'RARE' || c.rarity === 'EPIC') &&
        !usedIds.has(c.h3Index),
    );
    if (rarePick) {
      usedIds.add(rarePick.h3Index);
      curated.push({
        category: 'raroDisponivel',
        label: 'Raro',
        h3Index: rarePick.h3Index,
        lat: rarePick.lat,
        lng: rarePick.lng,
        locationName: resolvePlotLocationName(
          rarePick.lat,
          rarePick.lng,
          rarePick.h3Index,
        ),
        rarity: rarePick.rarity,
        biome: rarePick.biome,
        price: rarePick.basePrice,
        reason: 'Terreno costeiro ou especial com menor oferta',
      });
    }

    // 4. À venda agora (marketplace secundário ou 4º disponível)
    const activeListing = listingResult.rows.find(
      (r) =>
        isValidCell(r.h3_index) &&
        isPlotResolution(r.h3_index) &&
        !usedIds.has(r.h3_index),
    );
    if (activeListing) {
      const { lat, lng } = getH3Center(activeListing.h3_index);
      const meta = getPlotMetadata(
        activeListing.h3_index,
        env.activeReleasePhase,
      );
      usedIds.add(activeListing.h3_index);
      curated.push({
        category: 'aVendaAgora',
        label: 'À venda',
        h3Index: activeListing.h3_index,
        lat,
        lng,
        locationName: resolvePlotLocationName(lat, lng, activeListing.h3_index),
        rarity: meta.rarity,
        biome: meta.biome,
        price: activeListing.price,
        reason: 'Anunciado por outro jogador no mercado secundário',
      });
    } else {
      const extraAvailable = available.find((c) => !usedIds.has(c.h3Index));
      if (extraAvailable) {
        curated.push({
          category: 'aVendaAgora',
          label: 'Explorar',
          h3Index: extraAvailable.h3Index,
          lat: extraAvailable.lat,
          lng: extraAvailable.lng,
          locationName: resolvePlotLocationName(
            extraAvailable.lat,
            extraAvailable.lng,
            extraAvailable.h3Index,
          ),
          rarity: extraAvailable.rarity,
          biome: extraAvailable.biome,
          price: extraAvailable.basePrice,
          reason: 'Região aberta da Fase 1 pronta para registro',
        });
      }
    }

    const payload = JSON.stringify(curated);
    await setCachedCurated(payload);
    return reply
      .header('Content-Type', 'application/json')
      .header('X-Cache', 'MISS')
      .send(payload);
  });

  /**
   * GET /api/plots/:h3Index/analytics
   * Inteligência espacial e de vizinhança para o Modo Pro.
   */
  app.get<{ Params: { h3Index: string } }>(
    '/api/plots/:h3Index/analytics',
    async (request, reply) => {
      const h3Index = request.params.h3Index.trim().toLowerCase();
      if (!isValidCell(h3Index) || !isPlotResolution(h3Index)) {
        return reply.status(400).send({
          error: 'Índice H3 inválido ou fora da Resolução 5.',
        });
      }

      const cached = await getCachedPlotAnalytics(h3Index);
      if (cached) {
        return reply
          .header('Content-Type', 'application/json')
          .header('X-Cache', 'HIT')
          .send(cached);
      }

      const meta = getPlotMetadata(h3Index, env.activeReleasePhase);
      const ring1WithSelf = gridDisk(h3Index, 1);
      const ring1Neighbors = ring1WithSelf.filter((id) => id !== h3Index);
      const ring2All = gridDisk(h3Index, 2);
      const ring1Set = new Set(ring1WithSelf);
      const ring2Neighbors = ring2All.filter((id) => !ring1Set.has(id));
      const allNeighborhoodIds = [...ring1Neighbors, ...ring2Neighbors];

      const macroCell = getParentCell(h3Index, MACRO_RESOLUTION);
      const macroTotalPhase1 = getMacroPhase1Count(
        macroCell,
        env.activeReleasePhase,
      );

      const [
        neighborsResult,
        selfListingResult,
        floorResult,
        sectorSoldResult,
        recentTxResult,
      ] = await Promise.all([
        pool.query<{
          h3_index: string;
          status: LandPlotStatus;
          has_listing: boolean;
          listing_price: string | null;
        }>(
          `SELECT
             lp.h3_index,
             lp.status,
             (pl.id IS NOT NULL) AS has_listing,
             pl.price::text AS listing_price
           FROM land_plots lp
           LEFT JOIN plot_listings pl
             ON pl.h3_index = lp.h3_index AND pl.status = 'ACTIVE'
           WHERE lp.h3_index = ANY($1::varchar[])`,
          [allNeighborhoodIds],
        ),
        pool.query<{ price: string }>(
          `SELECT price::text
           FROM plot_listings
           WHERE h3_index = $1 AND status = 'ACTIVE'
           LIMIT 1`,
          [h3Index],
        ),
        pool.query<{ h3_index: string; price: string }>(
          `SELECT h3_index, price::text
           FROM plot_listings
           WHERE status = 'ACTIVE'`,
        ),
        pool.query<{ h3_index: string }>('SELECT h3_index FROM land_plots'),
        pool.query<{
          created_at: Date;
          gross_price: string;
          type: 'PRIMARY_CLAIM' | 'SECONDARY_SALE';
          h3_index: string;
        }>(
          `SELECT created_at, gross_price::text, type, h3_index
           FROM plot_transactions
           ORDER BY created_at DESC
           LIMIT 80`,
        ),
      ]);

      const neighborMap = new Map(
        neighborsResult.rows.map((r) => [r.h3_index, r]),
      );

      let ring1Sold = 0;
      let ring1Listed = 0;
      let ring1Available = 0;
      const ring1NeighborsList: NeighborCellStatus[] = [];

      for (const nId of ring1Neighbors) {
        const nRow = neighborMap.get(nId);
        const nMeta = getPlotMetadata(nId, env.activeReleasePhase);
        let status: NeighborCellStatus['status'] = 'AVAILABLE';
        if (nMeta.biome === 'OCEAN') {
          status = 'OCEAN';
        } else if (nRow?.has_listing) {
          status = 'LISTED';
          ring1Listed++;
          ring1Sold++;
        } else if (nRow?.status === 'SOLD') {
          status = 'SOLD';
          ring1Sold++;
        } else {
          ring1Available++;
        }

        ring1NeighborsList.push({
          h3Index: nId,
          status,
        });
      }

      let ring2Sold = 0;
      for (const nId of ring2Neighbors) {
        if (neighborMap.has(nId)) {
          ring2Sold++;
        }
      }

      // Floor price for the same rarity
      let rarityFloorMicro: bigint | null = null;
      for (const row of floorResult.rows) {
        if (!isValidCell(row.h3_index) || !isPlotResolution(row.h3_index)) {
          continue;
        }
        const rowMeta = getPlotMetadata(row.h3_index, env.activeReleasePhase);
        if (rowMeta.rarity !== meta.rarity) continue;
        const pMicro = parseMicroUnits(row.price);
        if (pMicro !== null && (rarityFloorMicro === null || pMicro < rarityFloorMicro)) {
          rarityFloorMicro = pMicro;
        }
      }

      const rarityFloorPrice =
        rarityFloorMicro !== null ? formatMicroUnits(rarityFloorMicro) : null;
      const activeListingPrice = selfListingResult.rows[0]?.price ?? null;
      const referencePrice = activeListingPrice ?? meta.basePrice;
      const spreadVsFloorPercent = computeSpreadPercent(
        referencePrice,
        rarityFloorPrice,
      );

      // Sector occupation percentage
      let sectorSoldCount = 0;
      for (const row of sectorSoldResult.rows) {
        if (!isValidCell(row.h3_index) || !isPlotResolution(row.h3_index)) {
          continue;
        }
        if (getParentCell(row.h3_index, MACRO_RESOLUTION) === macroCell) {
          sectorSoldCount++;
        }
      }

      const sectorOccupationPercent =
        macroTotalPhase1 > 0
          ? Math.min(
              100,
              Math.round((sectorSoldCount / macroTotalPhase1) * 1000) / 10,
            )
          : 0;

      // Transparent factual occupation score (0-100):
      // 50% ring1 occupancy + 30% sector occupation + 20% rarity scarcity tier
      const ring1Ratio =
        ring1Neighbors.length > 0 ? ring1Sold / ring1Neighbors.length : 0;
      const sectorRatio = sectorOccupationPercent / 100;
      const rarityWeight =
        meta.rarity === 'EPIC' ? 1 : meta.rarity === 'RARE' ? 0.65 : 0.3;
      const occupationScore = Math.min(
        100,
        Math.round(ring1Ratio * 50 + sectorRatio * 30 + rarityWeight * 20),
      );

      const recentPricePoints = recentTxResult.rows
        .filter((tx) => {
          if (!isValidCell(tx.h3_index) || !isPlotResolution(tx.h3_index)) {
            return false;
          }
          const txMeta = getPlotMetadata(tx.h3_index, env.activeReleasePhase);
          return (
            txMeta.rarity === meta.rarity ||
            getParentCell(tx.h3_index, MACRO_RESOLUTION) === macroCell
          );
        })
        .slice(0, 15)
        .reverse()
        .map((tx) => ({
          date: tx.created_at.toISOString(),
          price: tx.gross_price,
          type: tx.type,
        }));

      const analytics: PlotNeighborhoodAnalytics = {
        ring1Total: ring1Neighbors.length,
        ring1Sold,
        ring1Listed,
        ring1Available,
        ring1Neighbors: ring1NeighborsList,
        ring2Total: ring2Neighbors.length,
        ring2Sold,
        occupationScore,
        rarityFloorPrice,
        primaryBasePrice: meta.basePrice,
        spreadVsFloorPercent,
        sectorOccupationPercent,
        recentPricePoints,
      };

      const payload = JSON.stringify(analytics);
      await setCachedPlotAnalytics(h3Index, payload);

      return reply
        .header('Content-Type', 'application/json')
        .header('X-Cache', 'MISS')
        .send(payload);
    },
  );

  /**
   * GET /api/planet/pro-strategy
   * Visão agregada de tendência, setores quentes e oportunidades para o Modo Pro.
   */
  app.get('/api/planet/pro-strategy', async (_request, reply) => {
    const cached = await getCachedProStrategy();
    if (cached) {
      return reply
        .header('Content-Type', 'application/json')
        .header('X-Cache', 'HIT')
        .send(cached);
    }

    getPhase1Candidates(env.activeReleasePhase);

    const [timelineResult, plotsResult, listingsResult] = await Promise.all([
      pool.query<{
        bucket: string;
        avg_price: string;
        volume: string;
        sales_count: string;
      }>(
        `SELECT
           TO_CHAR(DATE_TRUNC('day', created_at), 'YYYY-MM-DD') AS bucket,
           ROUND(AVG(gross_price), 6)::text AS avg_price,
           ROUND(SUM(gross_price), 6)::text AS volume,
           COUNT(*)::text AS sales_count
         FROM plot_transactions
         GROUP BY DATE_TRUNC('day', created_at)
         ORDER BY DATE_TRUNC('day', created_at) ASC
         LIMIT 30`,
      ),
      pool.query<{ h3_index: string }>('SELECT h3_index FROM land_plots'),
      pool.query<{
        id: string;
        h3_index: string;
        price: string;
        seller_address: string;
        created_at: Date;
        label: string | null;
        custom_color: string | null;
        seller_name: string | null;
      }>(
        `SELECT
           pl.id,
           pl.h3_index,
           pl.price::text,
           pl.seller_address,
           pl.created_at,
           lp.label,
           lp.custom_color,
           bu.display_name AS seller_name
         FROM plot_listings pl
         JOIN land_plots lp ON lp.h3_index = pl.h3_index
         LEFT JOIN beta_users bu ON LOWER(bu.wallet_address) = LOWER(pl.seller_address)
         WHERE pl.status = 'ACTIVE'
         ORDER BY pl.created_at DESC
         LIMIT 50`,
      ),
    ]);

    const soldSet = new Set(plotsResult.rows.map((r) => r.h3_index));

    // Macro sector aggregation
    const sectorStats = new Map<
      string,
      { soldCount: number; listedCount: number; floorMicro: bigint | null }
    >();

    for (const macroCell of getPhase1MacroCells()) {
      sectorStats.set(macroCell, {
        soldCount: 0,
        listedCount: 0,
        floorMicro: null,
      });
    }

    for (const row of plotsResult.rows) {
      if (!isValidCell(row.h3_index) || !isPlotResolution(row.h3_index)) {
        continue;
      }
      const macroCell = getParentCell(row.h3_index, MACRO_RESOLUTION);
      const entry = sectorStats.get(macroCell);
      if (entry) {
        entry.soldCount++;
      }
    }

    const floorByRarity: Record<LandRarity, bigint | null> = {
      COMMON: null,
      RARE: null,
      EPIC: null,
    };

    for (const listing of listingsResult.rows) {
      if (
        !isValidCell(listing.h3_index) ||
        !isPlotResolution(listing.h3_index)
      ) {
        continue;
      }
      const meta = getPlotMetadata(listing.h3_index, env.activeReleasePhase);
      const pMicro = parseMicroUnits(listing.price);
      if (pMicro !== null) {
        const curFloor = floorByRarity[meta.rarity];
        if (curFloor === null || pMicro < curFloor) {
          floorByRarity[meta.rarity] = pMicro;
        }
        const macroCell = getParentCell(listing.h3_index, MACRO_RESOLUTION);
        const sector = sectorStats.get(macroCell);
        if (sector) {
          sector.listedCount++;
          if (sector.floorMicro === null || pMicro < sector.floorMicro) {
            sector.floorMicro = pMicro;
          }
        }
      }
    }

    const hotSectors = Array.from(sectorStats.entries())
      .map(([macroCell, stats]) => {
        const { lat, lng } = getH3Center(macroCell);
        const totalPhase1 = getMacroPhase1Count(
          macroCell,
          env.activeReleasePhase,
        );
        const occupationPercent =
          totalPhase1 > 0
            ? Math.min(
                100,
                Math.round((stats.soldCount / totalPhase1) * 1000) / 10,
              )
            : 0;
        return {
          macroCell,
          locationName: resolvePlotLocationName(lat, lng, macroCell),
          centerLat: lat,
          centerLng: lng,
          soldCount: stats.soldCount,
          totalPhase1,
          occupationPercent,
          listedCount: stats.listedCount,
          floorPrice:
            stats.floorMicro !== null ? formatMicroUnits(stats.floorMicro) : null,
        };
      })
      .sort(
        (a, b) =>
          b.occupationPercent - a.occupationPercent ||
          b.soldCount - a.soldCount ||
          b.listedCount - a.listedCount,
      )
      .slice(0, 8);

    const opportunities: ProOpportunityItem[] = listingsResult.rows
      .filter(
        (row) => isValidCell(row.h3_index) && isPlotResolution(row.h3_index),
      )
      .map((row) => {
        const { lat, lng } = getH3Center(row.h3_index);
        const meta = getPlotMetadata(row.h3_index, env.activeReleasePhase);
        const floorMicro = floorByRarity[meta.rarity];
        const rarityFloorPrice =
          floorMicro !== null ? formatMicroUnits(floorMicro) : null;
        const spreadVsFloorPercent = computeSpreadPercent(
          row.price,
          rarityFloorPrice,
        );
        const ring1 = gridDisk(row.h3_index, 1).filter(
          (id) => id !== row.h3_index,
        );
        const ring1Sold = ring1.filter((id) => soldSet.has(id)).length;

        return {
          id: row.id,
          h3Index: row.h3_index,
          price: row.price,
          sellerAddress: row.seller_address,
          sellerName: row.seller_name ?? undefined,
          createdAt: row.created_at.toISOString(),
          label: row.label ?? undefined,
          customColor: row.custom_color ?? undefined,
          biome: meta.biome,
          rarity: meta.rarity,
          releasePhase: meta.releasePhase,
          locationName: resolvePlotLocationName(lat, lng, row.h3_index),
          rarityFloorPrice,
          spreadVsFloorPercent,
          ring1Sold,
          ring1Total: ring1.length,
        };
      })
      .sort((a, b) => {
        const spreadA = a.spreadVsFloorPercent ?? 999;
        const spreadB = b.spreadVsFloorPercent ?? 999;
        if (spreadA !== spreadB) return spreadA - spreadB;
        return b.ring1Sold - a.ring1Sold;
      })
      .slice(0, 20);

    const overview: ProStrategyOverview = {
      priceTimeline: timelineResult.rows.map((r) => ({
        bucket: r.bucket,
        avgPrice: r.avg_price,
        volume: r.volume,
        salesCount: Number(r.sales_count),
      })),
      hotSectors,
      opportunities,
      updatedAt: new Date().toISOString(),
    };

    const payload = JSON.stringify(overview);
    await setCachedProStrategy(payload);

    return reply
      .header('Content-Type', 'application/json')
      .header('X-Cache', 'MISS')
      .send(payload);
  });
}
