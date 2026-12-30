import { latLngToCell } from 'h3-js';
import { initDatabase, pool } from './db/postgres.js';
import { invalidatePlotsCache, redis } from './db/redis.js';
import { h3ToGeoJsonPolygon } from './utils/h3.js';

const SEED_COORDINATES: Array<{
  lat: number;
  lng: number;
  ownerAddress: string;
  price: string;
}> = [
  {
    lat: -23.5505,
    lng: -46.6333,
    ownerAddress: '0x71C7656EC7ab88b098defB751B7401B5f6d8976F',
    price: '0.05',
  },
  {
    lat: -22.9068,
    lng: -43.1729,
    ownerAddress: '0x3f5CE5FBFe3E9af3971dD833D26bA9b5C936f0bE',
    price: '0.05',
  },
  {
    lat: 40.7128,
    lng: -74.006,
    ownerAddress: '0x95222290DD7278Aa3Ddd389Cc1E1d165CC4BAfe5',
    price: '0.08',
  },
  {
    lat: 37.7749,
    lng: -122.4194,
    ownerAddress: '0xBE0eB53F46cd790Cd13851d5EFf43D12404d33E8',
    price: '0.08',
  },
  {
    lat: 51.5072,
    lng: -0.1276,
    ownerAddress: '0xDA9dfA130Df4dE4673b89022EE50ff26f6EA73Cf',
    price: '0.07',
  },
  {
    lat: 48.8566,
    lng: 2.3522,
    ownerAddress: '0x71C7656EC7ab88b098defB751B7401B5f6d8976F',
    price: '0.06',
  },
  {
    lat: 35.6762,
    lng: 139.6503,
    ownerAddress: '0x3f5CE5FBFe3E9af3971dD833D26bA9b5C936f0bE',
    price: '0.09',
  },
  {
    lat: 1.3521,
    lng: 103.8198,
    ownerAddress: '0x95222290DD7278Aa3Ddd389Cc1E1d165CC4BAfe5',
    price: '0.06',
  },
  {
    lat: -33.8688,
    lng: 151.2093,
    ownerAddress: '0xBE0eB53F46cd790Cd13851d5EFf43D12404d33E8',
    price: '0.05',
  },
  {
    lat: 25.2048,
    lng: 55.2708,
    ownerAddress: '0xDA9dfA130Df4dE4673b89022EE50ff26f6EA73Cf',
    price: '0.07',
  },
];

async function runSeed() {
  console.log('Inicializando banco PostGIS e executando seed...');
  await initDatabase();

  let inserted = 0;

  for (const item of SEED_COORDINATES) {
    const h3Index = latLngToCell(item.lat, item.lng, 2);
    const geoJson = h3ToGeoJsonPolygon(h3Index);

    const result = await pool.query(
      `
      INSERT INTO land_plots (h3_index, owner_address, status, price, geom, updated_at)
      VALUES ($1, $2, 'SOLD', $3, ST_SetSRID(ST_GeomFromGeoJSON($4), 4326), NOW())
      ON CONFLICT (h3_index) DO NOTHING
      `,
      [h3Index, item.ownerAddress, item.price, geoJson],
    );

    if (result.rowCount && result.rowCount > 0) {
      inserted++;
    }
  }

  await invalidatePlotsCache();
  console.log(`Seed concluído: ${inserted} novos lotes inseridos.`);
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
