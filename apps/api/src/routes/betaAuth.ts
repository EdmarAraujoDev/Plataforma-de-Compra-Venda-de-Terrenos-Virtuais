import crypto from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import type { BetaSessionResponse, BetaUser } from '@virtual-planet/shared';
import { pool } from '../db/postgres.js';
import { authenticateBetaUser, normalizeHandle } from '../utils/betaAuth.js';

interface BetaUserFullRow {
  id: string;
  handle: string;
  display_name: string;
  wallet_address: string;
  session_token: string;
}

export async function betaAuthRoutes(app: FastifyInstance): Promise<void> {
  app.post<{
    Body: { displayName?: string; sessionToken?: string };
  }>('/api/beta-auth/session', async (request, reply) => {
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
      SELECT id, handle, display_name, wallet_address, session_token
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
      INSERT INTO beta_users (id, handle, display_name, wallet_address, session_token)
      VALUES ($1, $2, $3, $4, $5)
      RETURNING id, handle, display_name, wallet_address, session_token
      `,
      [id, handle, rawName, walletAddress, sessionToken],
    );

    const created = insertResult.rows[0];
    const response: BetaSessionResponse = {
      user: {
        id: created.id,
        handle: created.handle,
        displayName: created.display_name,
        walletAddress: created.wallet_address,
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

  app.post('/api/beta-auth/logout', async (_request, reply) => {
    return reply.status(200).send({ ok: true });
  });
}
