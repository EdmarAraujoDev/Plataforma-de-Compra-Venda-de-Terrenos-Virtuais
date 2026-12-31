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
      label VARCHAR(40),
      description VARCHAR(240),
      custom_color VARCHAR(7),
      updated_at TIMESTAMP DEFAULT NOW()
    );
  `);

  // Migração não destrutiva para bancos já inicializados
  await pool.query(`
    ALTER TABLE land_plots
      ADD COLUMN IF NOT EXISTS tx_hash VARCHAR(66),
      ADD COLUMN IF NOT EXISTS token_id VARCHAR(32),
      ADD COLUMN IF NOT EXISTS chain_id INTEGER,
      ADD COLUMN IF NOT EXISTS label VARCHAR(40),
      ADD COLUMN IF NOT EXISTS description VARCHAR(240),
      ADD COLUMN IF NOT EXISTS custom_color VARCHAR(7);
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS beta_users (
      id UUID PRIMARY KEY,
      handle VARCHAR(32) UNIQUE NOT NULL,
      display_name VARCHAR(40) NOT NULL,
      wallet_address VARCHAR(42) UNIQUE NOT NULL,
      session_token VARCHAR(64) UNIQUE NOT NULL,
      balance NUMERIC(18, 6) NOT NULL DEFAULT 5.000000,
      created_at TIMESTAMP DEFAULT NOW()
    );
  `);

  await pool.query(`
    ALTER TABLE beta_users
      ADD COLUMN IF NOT EXISTS balance NUMERIC(18, 6) NOT NULL DEFAULT 5.000000;
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS plot_listings (
      id UUID PRIMARY KEY,
      h3_index VARCHAR(20) NOT NULL REFERENCES land_plots(h3_index) ON DELETE CASCADE,
      seller_address VARCHAR(42) NOT NULL,
      price NUMERIC(18, 6) NOT NULL CHECK (price > 0),
      status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE'
        CHECK (status IN ('ACTIVE', 'SOLD', 'CANCELLED')),
      created_at TIMESTAMP DEFAULT NOW(),
      updated_at TIMESTAMP DEFAULT NOW()
    );
  `);

  await pool.query(`
    CREATE UNIQUE INDEX IF NOT EXISTS idx_plot_listings_active_h3
    ON plot_listings (h3_index)
    WHERE status = 'ACTIVE';
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS plot_transactions (
      id UUID PRIMARY KEY,
      h3_index VARCHAR(20) NOT NULL,
      type VARCHAR(24) NOT NULL
        CHECK (type IN ('PRIMARY_CLAIM', 'SECONDARY_SALE')),
      seller_address VARCHAR(42),
      buyer_address VARCHAR(42) NOT NULL,
      gross_price NUMERIC(18, 6) NOT NULL,
      platform_fee NUMERIC(18, 6) NOT NULL DEFAULT 0,
      net_to_seller NUMERIC(18, 6) NOT NULL DEFAULT 0,
      created_at TIMESTAMP DEFAULT NOW()
    );
  `);

  await pool.query(`
    CREATE INDEX IF NOT EXISTS idx_plot_transactions_h3_created
    ON plot_transactions (h3_index, created_at DESC);
  `);

  await pool.query(`
    CREATE INDEX IF NOT EXISTS idx_plot_transactions_created
    ON plot_transactions (created_at DESC);
  `);

  await pool.query(`
    CREATE INDEX IF NOT EXISTS idx_land_plots_geom
    ON land_plots USING GIST (geom);
  `);

  // Multi-Moeda & Checkout Universal (migração não destrutiva)
  await pool.query(`
    ALTER TABLE beta_users ALTER COLUMN balance SET DEFAULT 500.000000;
  `);

  await pool.query(`
    ALTER TABLE plot_transactions
      ADD COLUMN IF NOT EXISTS payment_method VARCHAR(16) DEFAULT 'BALANCE';
    ALTER TABLE plot_transactions
      ADD COLUMN IF NOT EXISTS paid_currency VARCHAR(8) DEFAULT 'USD';
    ALTER TABLE plot_transactions
      ADD COLUMN IF NOT EXISTS paid_amount NUMERIC(18, 6);
    ALTER TABLE plot_transactions
      ADD COLUMN IF NOT EXISTS fx_rate NUMERIC(18, 8) DEFAULT 1;
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS payment_quotes (
      id UUID PRIMARY KEY,
      user_id UUID NOT NULL REFERENCES beta_users(id) ON DELETE CASCADE,
      h3_index VARCHAR(20) NOT NULL,
      purchase_type VARCHAR(24) NOT NULL
        CHECK (purchase_type IN ('PRIMARY_CLAIM', 'SECONDARY_SALE')),
      payment_method VARCHAR(16) NOT NULL,
      anchor_amount_usd NUMERIC(18, 6) NOT NULL,
      pay_currency VARCHAR(8) NOT NULL,
      pay_amount NUMERIC(18, 6) NOT NULL,
      fx_rate NUMERIC(18, 8) NOT NULL,
      status VARCHAR(16) NOT NULL DEFAULT 'PENDING'
        CHECK (status IN ('PENDING', 'COMPLETED', 'EXPIRED')),
      expires_at TIMESTAMP NOT NULL,
      created_at TIMESTAMP DEFAULT NOW()
    );
  `);

  await pool.query(`
    CREATE INDEX IF NOT EXISTS idx_payment_quotes_user_status
    ON payment_quotes (user_id, status, expires_at DESC);
  `);
}
