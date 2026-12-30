import { Pool } from 'pg';
import { env } from '../config/env.js';

export const pool = new Pool({
  connectionString: env.databaseUrl,
});

export async function initDatabase(): Promise<void> {
  await pool.query('CREATE EXTENSION IF NOT EXISTS postgis;');

  await pool.query(`
    CREATE TABLE IF NOT EXISTS land_plots (
      h3_index VARCHAR(20) PRIMARY KEY,
      owner_address VARCHAR(66),
      status VARCHAR(20) NOT NULL DEFAULT 'AVAILABLE'
        CHECK (status IN ('AVAILABLE', 'RESERVED', 'SOLD')),
      price VARCHAR(32) NOT NULL DEFAULT '0.05',
      geom GEOMETRY(Polygon, 4326) NOT NULL,
      tx_hash VARCHAR(66),
      token_id VARCHAR(32),
      chain_id INTEGER,
      updated_at TIMESTAMP DEFAULT NOW()
    );
  `);

  // Migração não destrutiva para bancos já inicializados
  await pool.query(`
    ALTER TABLE land_plots
      ADD COLUMN IF NOT EXISTS tx_hash VARCHAR(66),
      ADD COLUMN IF NOT EXISTS token_id VARCHAR(32),
      ADD COLUMN IF NOT EXISTS chain_id INTEGER;
  `);

  await pool.query(`
    CREATE INDEX IF NOT EXISTS idx_land_plots_geom
    ON land_plots USING GIST (geom);
  `);
}
