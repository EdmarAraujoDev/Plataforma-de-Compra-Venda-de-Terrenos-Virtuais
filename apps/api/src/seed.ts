import { cellToChildren, getRes0Cells } from 'h3-js';
import { env } from './config/env.js';
import { initDatabase, pool } from './db/postgres.js';
import { invalidatePlotsCache, redis } from './db/redis.js';
import { getPlotMetadata, h3ToGeoJsonPolygon } from './utils/h3.js';

const MOCK_OWNERS = [
  '0x71C7656EC7ab88b098defB751B7401B5f6d8976F',
  '0x3f5CE5FBFe3E9af3971dD833D26bA9b5C936f0bE',
  '0x95222290DD7278Aa3Ddd389Cc1E1d165CC4BAfe5',
  '0xBE0eB53F46cd790Cd13851d5EFf43D12404d33E8',
  '0xDA9dfA130Df4dE4673b89022EE50ff26f6EA73Cf',
];

async function runSeed() {
  console.log('Inicializando banco PostGIS e executando seed da Fase 1...');
  await initDatabase();

  const phase1Candidates: string[] = [];
  for (const rootCell of getRes0Cells()) {
    for (const h3Index of cellToChildren(rootCell, 2)) {
      const meta = getPlotMetadata(h3Index, env.activeReleasePhase);
      if (meta.biome !== 'OCEAN' && meta.releasePhase === 1) {
        phase1Candidates.push(h3Index);
      }
    }
  }

  let inserted = 0;
  const targetCount = 10;
  const step = Math.max(1, Math.floor(phase1Candidates.length / targetCount));

  for (let i = 0; i < targetCount; i++) {
    const h3Index = phase1Candidates[(i * step + 7) % phase1Candidates.length];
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
      inserted++;
    }
  }

  await invalidatePlotsCache();
  console.log(`Seed concluído: ${inserted} novos lotes da Fase 1 inseridos.`);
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
