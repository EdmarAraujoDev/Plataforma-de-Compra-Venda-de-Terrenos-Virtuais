import type { FastifyRequest } from 'fastify';
import type { BetaUser } from '@virtual-planet/shared';
import { pool } from '../db/postgres.js';

interface BetaUserRow {
  id: string;
  handle: string;
  display_name: string;
  wallet_address: string;
  balance: string;
}

export function normalizeHandle(displayName: string): string {
  return displayName
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
}

export function extractBearerToken(
  authorizationHeader: string | undefined,
): string | null {
  if (!authorizationHeader) return null;
  const match = authorizationHeader.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : null;
}

export async function authenticateBetaUser(
  request: FastifyRequest,
): Promise<BetaUser | null> {
  const token = extractBearerToken(request.headers.authorization);
  if (!token) return null;

  const result = await pool.query<BetaUserRow>(
    `
    SELECT id, handle, display_name, wallet_address, balance::text AS balance
    FROM beta_users
    WHERE session_token = $1
    LIMIT 1
    `,
    [token],
  );

  if (result.rows.length === 0) return null;

  const row = result.rows[0];
  return {
    id: row.id,
    handle: row.handle,
    displayName: row.display_name,
    walletAddress: row.wallet_address,
    balance: row.balance,
  };
}
