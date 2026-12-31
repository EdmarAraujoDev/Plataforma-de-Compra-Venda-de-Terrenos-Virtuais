import crypto from 'node:crypto';
import { cellToChildren } from 'h3-js';
import {
  getPhase1MacroCells,
  PLOT_RESOLUTION,
} from '@virtual-planet/shared';
import { env } from './config/env.js';
import { initDatabase, pool } from './db/postgres.js';
import { invalidatePlanetCaches, redis } from './db/redis.js';
import { getPlotMetadata, h3ToGeoJsonPolygon } from './utils/h3.js';

const MOCK_OWNERS = [
  '0x71C7656EC7ab88b098defB751B7401B5f6d8976F',
  '0x3f5CE5FBFe3E9af3971dD833D26bA9b5C936f0bE',
  '0x95222290DD7278Aa3Ddd389Cc1E1d165CC4BAfe5',
  '0xBE0eB53F46cd790Cd13851d5EFf43D12404d33E8',
  '0xDA9dfA130Df4dE4673b89022EE50ff26f6EA73Cf',
];

async function runSeed() {
  console.log(
    `Inicializando banco PostGIS e executando seed da Fase 1 (Resolução ${PLOT_RESOLUTION})...`,
  );
  await initDatabase();

  const macroCells = getPhase1MacroCells();
  const candidates: string[] = [];

  for (const macroCell of macroCells) {
    const children = cellToChildren(macroCell, PLOT_RESOLUTION);
    for (const plotCell of children) {
      const meta = getPlotMetadata(plotCell, env.activeReleasePhase);
      if (meta.biome !== 'OCEAN' && meta.releasePhase === 1) {
        candidates.push(plotCell);
      }
    }
  }

  let inserted = 0;
  const targetCount = 15;
  const step = Math.max(1, Math.floor(candidates.length / targetCount));

  for (let i = 0; i < targetCount && i < candidates.length; i++) {
    const h3Index = candidates[(i * step + 11) % candidates.length];
    const meta = getPlotMetadata(h3Index, env.activeReleasePhase);
    const geoJson = h3ToGeoJsonPolygon(h3Index);
    const ownerAddress = MOCK_OWNERS[i % MOCK_OWNERS.length];

    const result = await pool.query(
      `
      INSERT INTO land_plots (h3_index, owner_address, status, price, geom, updated_at)
      VALUES ($1, $2, 'SOLD', $3, ST_SetSRID(ST_GeomFromGeoJSON($4), 4326), NOW())
      ON CONFLICT (h3_index) DO NOTHING
      `,
      [h3Index, ownerAddress, meta.basePrice, geoJson],
    );

    if (result.rowCount && result.rowCount > 0) {
      await pool.query(
        `
        INSERT INTO plot_transactions (
          id, h3_index, type, seller_address, buyer_address, gross_price, platform_fee, net_to_seller, payment_method, paid_currency, paid_amount, fx_rate
        )
        VALUES ($1, $2, 'PRIMARY_CLAIM', NULL, $3, $4, 0, 0, 'BALANCE', 'USD', $4, 1)
        `,
        [crypto.randomUUID(), h3Index, ownerAddress, meta.basePrice],
      );
      inserted++;
    }
  }

  await invalidatePlanetCaches();
  console.log(
    `Seed concluído: ${inserted} novos lotes Res ${PLOT_RESOLUTION} da Fase 1 inseridos (beta_users preservado).`,
  );
}

runSeed()
  .catch((error) => {
    console.error('Erro ao executar seed:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
    redis.disconnect();
  });
