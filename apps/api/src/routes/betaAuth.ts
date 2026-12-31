import crypto from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import {
  DEFAULT_BETA_BALANCE,
  type BetaSessionResponse,
  type BetaUser,
} from '@virtual-planet/shared';
import { env } from '../config/env.js';
import { pool } from '../db/postgres.js';
import { authenticateBetaUser, normalizeHandle } from '../utils/betaAuth.js';
import { formatMicroUnits, parseMicroUnits } from '../utils/currency.js';

interface BetaUserFullRow {
  id: string;
  handle: string;
  display_name: string;
  wallet_address: string;
  balance: string;
  session_token: string;
}

const MAX_FAUCET_BALANCE_MICRO = 2_000_000_000n;
const FAUCET_AMOUNT_MICRO = 100_000_000n;

export async function betaAuthRoutes(app: FastifyInstance): Promise<void> {
  app.post<{
    Body: { displayName?: string; sessionToken?: string };
  }>(
    '/api/beta-auth/session',
    { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } },
    async (request, reply) => {
    const rawName = request.body?.displayName?.trim() ?? '';
    const providedToken = request.body?.sessionToken?.trim();

    if (rawName.length < 3 || rawName.length > 32) {
      return reply.status(400).send({
        error: 'O apelido deve ter entre 3 e 32 caracteres.',
      });
    }

    const handle = normalizeHandle(rawName);
    if (handle.length < 2) {
      return reply.status(400).send({
        error: 'Escolha um apelido com letras ou números válidos.',
      });
    }

    const existingResult = await pool.query<BetaUserFullRow>(
      `
      SELECT id, handle, display_name, wallet_address, balance::text AS balance, session_token
      FROM beta_users
      WHERE handle = $1
      LIMIT 1
      `,
      [handle],
    );

    if (existingResult.rows.length > 0) {
      const existing = existingResult.rows[0];
      if (providedToken && providedToken === existing.session_token) {
        const payload: BetaSessionResponse = {
          user: {
            id: existing.id,
            handle: existing.handle,
            displayName: existing.display_name,
            walletAddress: existing.wallet_address,
            balance: existing.balance,
          },
          token: existing.session_token,
        };
        return reply.status(200).send(payload);
      }

      return reply.status(409).send({
        error: `O apelido "${rawName}" já está em uso. Escolha outro apelido.`,
      });
    }

    const id = crypto.randomUUID();
    const walletAddress = `0x${crypto.randomBytes(20).toString('hex')}`;
    const sessionToken = crypto.randomBytes(32).toString('hex');

    const insertResult = await pool.query<BetaUserFullRow>(
      `
      INSERT INTO beta_users (id, handle, display_name, wallet_address, session_token, balance)
      VALUES ($1, $2, $3, $4, $5, $6)
      RETURNING id, handle, display_name, wallet_address, balance::text AS balance, session_token
      `,
      [id, handle, rawName, walletAddress, sessionToken, DEFAULT_BETA_BALANCE],
    );

    const created = insertResult.rows[0];
    const response: BetaSessionResponse = {
      user: {
        id: created.id,
        handle: created.handle,
        displayName: created.display_name,
        walletAddress: created.wallet_address,
        balance: created.balance,
      },
      token: created.session_token,
    };

    return reply.status(201).send(response);
  });

  app.get('/api/beta-auth/me', async (request, reply) => {
    const user: BetaUser | null = await authenticateBetaUser(request);
    if (!user) {
      return reply.status(401).send({
        error: 'Sessão Beta inválida ou expirada.',
      });
    }

    return reply.status(200).send(user);
  });

  app.post(
    '/api/beta-auth/faucet',
    { config: { rateLimit: { max: 6, timeWindow: '1 minute' } } },
    async (request, reply) => {
    if (!env.enableClaimBeta) {
      return reply.status(403).send({
        error: 'Faucet Beta desabilitado.',
      });
    }

    const user = await authenticateBetaUser(request);
    if (!user) {
      return reply.status(401).send({
        error: 'Autenticação Beta necessária.',
      });
    }

    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      const lockedRes = await client.query<{ balance: string }>(
        `
        SELECT balance::text AS balance
        FROM beta_users
        WHERE id = $1
        FOR UPDATE
        `,
        [user.id],
      );

      if (lockedRes.rows.length === 0) {
        await client.query('ROLLBACK');
        return reply.status(404).send({ error: 'Usuário não encontrado.' });
      }

      const currentMicro = parseMicroUnits(lockedRes.rows[0].balance) ?? 0n;
      if (currentMicro >= MAX_FAUCET_BALANCE_MICRO) {
        await client.query('ROLLBACK');
        return reply.status(400).send({
          error: 'Limite máximo de saldo Beta ($2,000.00 USD) atingido.',
        });
      }

      const nextBalance = formatMicroUnits(currentMicro + FAUCET_AMOUNT_MICRO);
      await client.query(
        `
        UPDATE beta_users
        SET balance = $2
        WHERE id = $1
        `,
        [user.id, nextBalance],
      );

      await client.query('COMMIT');
      return reply.status(200).send({
        ...user,
        balance: nextBalance,
      });
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  });

  app.post('/api/beta-auth/logout', async (_request, reply) => {
    return reply.status(200).send({ ok: true });
  });
}
