import crypto from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import {
  isPlotResolution,
  PLOT_RESOLUTION,
  type BuyListingResponse,
  type MarketplaceListing,
  type PlotTransaction,
} from '@virtual-planet/shared';
import { env } from '../config/env.js';
import { pool } from '../db/postgres.js';
import {
  getCachedListings,
  invalidatePlanetCaches,
  setCachedListings,
  type ListingsSort,
} from '../db/redis.js';
import { authenticateBetaUser } from '../utils/betaAuth.js';
import {
  calculateFeeSplit,
  formatMicroUnits,
  parseMicroUnits,
} from '../utils/currency.js';
import { getPlotMetadata } from '../utils/h3.js';
import {
  mapRowToLandPlot,
  PLOT_FROM_JOINS,
  PLOT_SELECT_FIELDS,
  type LandPlotRow,
} from './plots.js';

interface MarketplaceListingRow {
  id: string;
  h3_index: string;
  price: string;
  seller_address: string;
  seller_name: string | null;
  created_at: Date;
  label: string | null;
  custom_color: string | null;
}

const MAX_LISTING_PRICE_MICRO = 10_000_000_000n; // 10,000 ETH Beta

function normalizeSort(raw: string | undefined): ListingsSort {
  if (raw === 'price_asc' || raw === 'price_desc') return raw;
  return 'recent';
}

function mapListingRow(row: MarketplaceListingRow): MarketplaceListing {
  const meta = getPlotMetadata(row.h3_index, env.activeReleasePhase);
  return {
    id: row.id,
    h3Index: row.h3_index,
    price: row.price,
    sellerAddress: row.seller_address,
    ...(row.seller_name ? { sellerName: row.seller_name } : {}),
    createdAt: row.created_at.toISOString(),
    ...(row.label ? { label: row.label } : {}),
    ...(row.custom_color ? { customColor: row.custom_color } : {}),
    biome: meta.biome,
    rarity: meta.rarity,
    releasePhase: meta.releasePhase,
  };
}

export async function marketplaceRoutes(app: FastifyInstance): Promise<void> {
  app.get<{ Querystring: { sort?: string } }>(
    '/api/marketplace/listings',
    async (request, reply) => {
      const sort = normalizeSort(request.query?.sort);
      const cached = await getCachedListings(sort);
      if (cached) {
        reply.header('X-Cache', 'HIT');
        return reply
          .status(200)
          .send(JSON.parse(cached) as MarketplaceListing[]);
      }

      const orderBy =
        sort === 'price_asc'
          ? 'pl.price ASC, pl.created_at DESC'
          : sort === 'price_desc'
            ? 'pl.price DESC, pl.created_at DESC'
            : 'pl.created_at DESC';

      const result = await pool.query<MarketplaceListingRow>(
        `
        SELECT
          pl.id,
          pl.h3_index,
          pl.price::text AS price,
          pl.seller_address,
          su.display_name AS seller_name,
          pl.created_at,
          lp.label,
          lp.custom_color
        FROM plot_listings pl
        INNER JOIN land_plots lp ON lp.h3_index = pl.h3_index
        LEFT JOIN beta_users su ON LOWER(pl.seller_address) = LOWER(su.wallet_address)
        WHERE pl.status = 'ACTIVE'
        ORDER BY ${orderBy}
        `,
      );

      const listings = result.rows.map(mapListingRow);
      await setCachedListings(sort, JSON.stringify(listings));

      reply.header('X-Cache', 'MISS');
      return reply.status(200).send(listings);
    },
  );

  app.post<{
    Body: { h3Index?: string; price?: string | number };
  }>(
    '/api/marketplace/listings',
    { config: { rateLimit: { max: 40, timeWindow: '1 minute' } } },
    async (request, reply) => {
    const user = await authenticateBetaUser(request);
    if (!user) {
      return reply.status(401).send({
        error: 'Autenticação Beta necessária.',
      });
    }

    const h3Index = request.body?.h3Index?.trim() ?? '';
    if (!isPlotResolution(h3Index)) {
      return reply.status(400).send({
        error: `h3Index deve ser uma célula válida da Resolução ${PLOT_RESOLUTION}.`,
      });
    }

    const priceMicro =
      request.body?.price !== undefined
        ? parseMicroUnits(request.body.price)
        : null;

    if (
      priceMicro === null ||
      priceMicro <= 0n ||
      priceMicro > MAX_LISTING_PRICE_MICRO
    ) {
      return reply.status(400).send({
        error:
          'Preço inválido. Informe um valor entre 0.000001 e 10000 ETH Beta (até 6 casas decimais).',
      });
    }

    const normalizedPrice = formatMicroUnits(priceMicro);

    const plotRes = await pool.query<{
      owner_address: string | null;
      label: string | null;
      custom_color: string | null;
    }>(
      `
      SELECT owner_address, label, custom_color
      FROM land_plots
      WHERE h3_index = $1
      `,
      [h3Index],
    );

    if (plotRes.rows.length === 0) {
      return reply.status(404).send({
        error: 'Terreno não encontrado.',
      });
    }

    const plotRow = plotRes.rows[0];
    if (
      !plotRow.owner_address ||
      plotRow.owner_address.toLowerCase() !== user.walletAddress.toLowerCase()
    ) {
      return reply.status(403).send({
        error: 'Apenas o proprietário pode anunciar este terreno.',
      });
    }

    try {
      const insertRes = await pool.query<{
        id: string;
        created_at: Date;
      }>(
        `
        INSERT INTO plot_listings (id, h3_index, seller_address, price, status)
        VALUES ($1, $2, $3, $4, 'ACTIVE')
        RETURNING id, created_at
        `,
        [crypto.randomUUID(), h3Index, user.walletAddress, normalizedPrice],
      );

      await invalidatePlanetCaches();

      const created = insertRes.rows[0];
      const listing = mapListingRow({
        id: created.id,
        h3_index: h3Index,
        price: normalizedPrice,
        seller_address: user.walletAddress,
        seller_name: user.displayName,
        created_at: created.created_at,
        label: plotRow.label,
        custom_color: plotRow.custom_color,
      });

      return reply.status(201).send(listing);
    } catch (error) {
      const pgCode = (error as { code?: string })?.code;
      if (pgCode === '23505') {
        return reply.status(409).send({
          error: 'Este terreno já possui um anúncio ativo.',
        });
      }
      throw error;
    }
  });

  app.delete<{ Params: { h3Index: string } }>(
    '/api/marketplace/listings/:h3Index',
    async (request, reply) => {
      const user = await authenticateBetaUser(request);
      if (!user) {
        return reply.status(401).send({
          error: 'Autenticação Beta necessária.',
        });
      }

      const { h3Index } = request.params;
      if (!isPlotResolution(h3Index)) {
        return reply.status(400).send({
          error: `h3Index deve ser uma célula válida da Resolução ${PLOT_RESOLUTION}.`,
        });
      }

      const activeRes = await pool.query<{
        id: string;
        seller_address: string;
      }>(
        `
        SELECT id, seller_address
        FROM plot_listings
        WHERE h3_index = $1 AND status = 'ACTIVE'
        LIMIT 1
        `,
        [h3Index],
      );

      if (activeRes.rows.length === 0) {
        return reply.status(404).send({
          error: 'Nenhum anúncio ativo encontrado para este terreno.',
        });
      }

      if (
        activeRes.rows[0].seller_address.toLowerCase() !==
        user.walletAddress.toLowerCase()
      ) {
        return reply.status(403).send({
          error: 'Apenas o anunciante pode cancelar esta oferta.',
        });
      }

      await pool.query(
        `
        UPDATE plot_listings
        SET status = 'CANCELLED', updated_at = NOW()
        WHERE id = $1
        `,
        [activeRes.rows[0].id],
      );

      await invalidatePlanetCaches();
      return reply.status(200).send({ ok: true, h3Index });
    },
  );

  app.post<{ Params: { h3Index: string } }>(
    '/api/marketplace/listings/:h3Index/buy',
    { config: { rateLimit: { max: 40, timeWindow: '1 minute' } } },
    async (request, reply) => {
      const user = await authenticateBetaUser(request);
      if (!user) {
        return reply.status(401).send({
          error: 'Entre com seu apelido no Beta para comprar este terreno.',
        });
      }

      const { h3Index } = request.params;
      if (!isPlotResolution(h3Index)) {
        return reply.status(400).send({
          error: `h3Index deve ser uma célula válida da Resolução ${PLOT_RESOLUTION}.`,
        });
      }

      const client = await pool.connect();

      try {
        await client.query('BEGIN');

        const listingRes = await client.query<{
          id: string;
          seller_address: string;
          price: string;
        }>(
          `
          SELECT id, seller_address, price::text AS price
          FROM plot_listings
          WHERE h3_index = $1 AND status = 'ACTIVE'
          FOR UPDATE
          `,
          [h3Index],
        );

        if (listingRes.rows.length === 0) {
          await client.query('ROLLBACK');
          return reply.status(404).send({
            error: 'Este terreno não está mais à venda.',
          });
        }

        const listing = listingRes.rows[0];

        const plotRes = await client.query<{ owner_address: string | null }>(
          `
          SELECT owner_address
          FROM land_plots
          WHERE h3_index = $1
          FOR UPDATE
          `,
          [h3Index],
        );

        if (plotRes.rows.length === 0) {
          await client.query('ROLLBACK');
          return reply.status(404).send({ error: 'Terreno não encontrado.' });
        }

        const currentOwner = plotRes.rows[0].owner_address;
        if (
          !currentOwner ||
          currentOwner.toLowerCase() !== listing.seller_address.toLowerCase()
        ) {
          await client.query('ROLLBACK');
          return reply.status(409).send({
            error: 'O anúncio não pertence mais ao proprietário atual.',
          });
        }

        if (
          listing.seller_address.toLowerCase() ===
          user.walletAddress.toLowerCase()
        ) {
          await client.query('ROLLBACK');
          return reply.status(400).send({
            error: 'Você não pode comprar o seu próprio terreno.',
          });
        }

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

        const priceMicro = parseMicroUnits(listing.price);
        const buyerBalanceMicro = parseMicroUnits(buyerRes.rows[0].balance);

        if (priceMicro === null || buyerBalanceMicro === null) {
          await client.query('ROLLBACK');
          return reply.status(500).send({ error: 'Erro ao processar valores.' });
        }

        if (buyerBalanceMicro < priceMicro) {
          await client.query('ROLLBACK');
          return reply.status(400).send({
            error: `Saldo Beta insuficiente. Necessário ${listing.price} ETH Beta.`,
          });
        }

        const { platformFeeMicro, netToSellerMicro } = calculateFeeSplit(
          priceMicro,
          env.platformFeeBps,
        );

        const nextBuyerBalance = formatMicroUnits(
          buyerBalanceMicro - priceMicro,
        );
        const platformFeeStr = formatMicroUnits(platformFeeMicro);
        const netToSellerStr = formatMicroUnits(netToSellerMicro);

        await client.query(
          `
          UPDATE beta_users
          SET balance = $2
          WHERE id = $1
          `,
          [user.id, nextBuyerBalance],
        );

        const sellerRes = await client.query<{
          id: string;
          display_name: string;
          balance: string;
        }>(
          `
          SELECT id, display_name, balance::text AS balance
          FROM beta_users
          WHERE LOWER(wallet_address) = LOWER($1)
          FOR UPDATE
          `,
          [listing.seller_address],
        );

        let sellerName: string | undefined;
        if (sellerRes.rows.length > 0) {
          const sellerRow = sellerRes.rows[0];
          sellerName = sellerRow.display_name;
          const sellerBalanceMicro =
            parseMicroUnits(sellerRow.balance) ?? 0n;
          const nextSellerBalance = formatMicroUnits(
            sellerBalanceMicro + netToSellerMicro,
          );

          await client.query(
            `
            UPDATE beta_users
            SET balance = $2
            WHERE id = $1
            `,
            [sellerRow.id, nextSellerBalance],
          );
        }

        await client.query(
          `
          UPDATE land_plots
          SET owner_address = $2,
              price = $3,
              label = NULL,
              description = NULL,
              custom_color = NULL,
              updated_at = NOW()
          WHERE h3_index = $1
          `,
          [h3Index, user.walletAddress, listing.price],
        );

        await client.query(
          `
          UPDATE plot_listings
          SET status = 'SOLD', updated_at = NOW()
          WHERE id = $1
          `,
          [listing.id],
        );

        const txId = crypto.randomUUID();
        const txInsertRes = await client.query<{ created_at: Date }>(
          `
          INSERT INTO plot_transactions (
            id, h3_index, type, seller_address, buyer_address, gross_price, platform_fee, net_to_seller
          )
          VALUES ($1, $2, 'SECONDARY_SALE', $3, $4, $5, $6, $7)
          RETURNING created_at
          `,
          [
            txId,
            h3Index,
            listing.seller_address,
            user.walletAddress,
            listing.price,
            platformFeeStr,
            netToSellerStr,
          ],
        );

        await client.query('COMMIT');
        await invalidatePlanetCaches();

        const updatedPlotRes = await pool.query<LandPlotRow>(
          `
          SELECT ${PLOT_SELECT_FIELDS}
          ${PLOT_FROM_JOINS}
          WHERE lp.h3_index = $1
          `,
          [h3Index],
        );

        const transaction: PlotTransaction = {
          id: txId,
          h3Index,
          type: 'SECONDARY_SALE',
          sellerAddress: listing.seller_address,
          ...(sellerName ? { sellerName } : {}),
          buyerAddress: user.walletAddress,
          buyerName: user.displayName,
          grossPrice: listing.price,
          platformFee: platformFeeStr,
          netToSeller: netToSellerStr,
          createdAt: txInsertRes.rows[0].created_at.toISOString(),
        };

        const response: BuyListingResponse = {
          plot: mapRowToLandPlot(updatedPlotRes.rows[0]),
          transaction,
          buyerBalance: nextBuyerBalance,
        };

        return reply.status(200).send(response);
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      } finally {
        client.release();
      }
    },
  );
}
