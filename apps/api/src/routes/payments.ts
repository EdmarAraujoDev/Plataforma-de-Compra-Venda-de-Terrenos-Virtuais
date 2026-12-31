import crypto from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { isValidCell } from 'h3-js';
import {
  isPlotResolution,
  type CheckoutQuote,
  type LandPlot,
  type PaymentMethod,
  type PlotTransaction,
  type SupportedCurrency,
} from '@virtual-planet/shared';
import { env } from '../config/env.js';
import { pool } from '../db/postgres.js';
import { invalidatePlanetCaches } from '../db/redis.js';
import { getExchangeRatesSnapshot } from '../services/exchangeRates.js';
import { authenticateBetaUser } from '../utils/betaAuth.js';
import {
  calculateFeeSplit,
  formatMicroUnits,
  parseMicroUnits,
} from '../utils/currency.js';
import {
  getH3Center,
  getPlotMetadata,
  h3ToGeoJsonPolygon,
} from '../utils/h3.js';

const FIAT_CARD_CURRENCIES = new Set<SupportedCurrency>([
  'BRL',
  'USD',
  'EUR',
  'GBP',
]);
const CRYPTO_CURRENCIES = new Set<SupportedCurrency>(['USDC', 'ETH']);

function isValidMethodCurrencyPair(
  method: PaymentMethod,
  currency: SupportedCurrency,
): boolean {
  if (method === 'PIX') return currency === 'BRL';
  if (method === 'CRYPTO') return CRYPTO_CURRENCIES.has(currency);
  if (method === 'CARD') return FIAT_CARD_CURRENCIES.has(currency);
  if (method === 'BALANCE') return currency === 'USD';
  return false;
}

export async function paymentsRoutes(app: FastifyInstance): Promise<void> {
  /**
   * GET /api/rates
   * Retorna cotações reais cacheadas no Redis (âncora USD).
   */
  app.get('/api/rates', async (_request, reply) => {
    const snapshot = await getExchangeRatesSnapshot();
    return reply.status(200).send(snapshot);
  });

  /**
   * POST /api/payments/quote
   * Trava cotação por 3 minutos para compra primária ou revenda no mercado.
   */
  app.post<{
    Body: {
      h3Index?: string;
      paymentMethod?: PaymentMethod;
      payCurrency?: SupportedCurrency;
    };
  }>(
    '/api/payments/quote',
    { config: { rateLimit: { max: 60, timeWindow: '1 minute' } } },
    async (request, reply) => {
      const user = await authenticateBetaUser(request);
      if (!user) {
        return reply.status(401).send({
          error: 'Autenticação Beta necessária para gerar cotação.',
        });
      }

      const h3Index = (request.body?.h3Index ?? '').trim().toLowerCase();
      const paymentMethod = request.body?.paymentMethod;
      const payCurrency = request.body?.payCurrency;

      if (!isValidCell(h3Index) || !isPlotResolution(h3Index)) {
        return reply.status(400).send({
          error: 'Índice H3 inválido ou fora da escala de lote (Resolução 5).',
        });
      }

      if (
        !paymentMethod ||
        !payCurrency ||
        !isValidMethodCurrencyPair(paymentMethod, payCurrency)
      ) {
        return reply.status(400).send({
          error:
            'Combinação inválida de método de pagamento e moeda selecionada.',
        });
      }

      const meta = getPlotMetadata(h3Index, env.activeReleasePhase);
      if (meta.biome === 'OCEAN') {
        return reply.status(403).send({
          error: 'Área oceânica não disponível para compra.',
        });
      }
      if (meta.locked) {
        return reply.status(403).send({
          error: `Lote bloqueado: aguardando abertura da Fase ${meta.releasePhase}.`,
        });
      }

      const existingPlotRes = await pool.query<{
        h3_index: string;
        owner_address: string | null;
        listing_price: string | null;
        seller_address: string | null;
      }>(
        `
        SELECT
          lp.h3_index,
          lp.owner_address,
          pl.price::text AS listing_price,
          pl.seller_address
        FROM land_plots lp
        LEFT JOIN plot_listings pl
          ON pl.h3_index = lp.h3_index AND pl.status = 'ACTIVE'
        WHERE lp.h3_index = $1
        LIMIT 1
        `,
        [h3Index],
      );

      let purchaseType: 'PRIMARY_CLAIM' | 'SECONDARY_SALE' = 'PRIMARY_CLAIM';
      let anchorAmountUsd = meta.basePrice;
      let platformFeeUsd = '0.000000';

      if (existingPlotRes.rows.length > 0) {
        const row = existingPlotRes.rows[0];
        if (!row.listing_price || !row.seller_address) {
          return reply.status(409).send({
            error: 'Este terreno já possui proprietário e não está à venda.',
          });
        }
        if (
          row.seller_address.toLowerCase() === user.walletAddress.toLowerCase()
        ) {
          return reply.status(400).send({
            error: 'Você não pode comprar o seu próprio anúncio.',
          });
        }

        purchaseType = 'SECONDARY_SALE';
        anchorAmountUsd = row.listing_price;
        const grossMicro = parseMicroUnits(anchorAmountUsd) ?? 0n;
        const { platformFeeMicro } = calculateFeeSplit(
          grossMicro,
          env.platformFeeBps,
        );
        platformFeeUsd = formatMicroUnits(platformFeeMicro);
      }

      const snapshot = await getExchangeRatesSnapshot();
      const fxRate = snapshot.rates[payCurrency] ?? 1;
      const anchorNum = Number(anchorAmountUsd);
      const rawConverted = Math.max(0.000001, anchorNum * fxRate);
      const payAmount = rawConverted.toFixed(6);

      const quoteId = crypto.randomUUID();
      const insertRes = await pool.query<{ expires_at: Date }>(
        `
        INSERT INTO payment_quotes (
          id, user_id, h3_index, purchase_type, payment_method,
          anchor_amount_usd, pay_currency, pay_amount, fx_rate,
          status, expires_at
        )
        VALUES (
          $1, $2, $3, $4, $5,
          $6, $7, $8, $9,
          'PENDING', NOW() + INTERVAL '3 minutes'
        )
        RETURNING expires_at
        `,
        [
          quoteId,
          user.id,
          h3Index,
          purchaseType,
          paymentMethod,
          anchorAmountUsd,
          payCurrency,
          payAmount,
          fxRate,
        ],
      );

      const quote: CheckoutQuote = {
        quoteId,
        h3Index,
        purchaseType,
        paymentMethod,
        anchorAmountUsd,
        payCurrency,
        payAmount,
        fxRate,
        platformFeeUsd,
        expiresAt: insertRes.rows[0].expires_at.toISOString(),
      };

      return reply.status(201).send(quote);
    },
  );

  /**
   * POST /api/payments/confirm-beta
   * Liquida uma cotação travada em transação atômica PostgreSQL.
   */
  app.post<{ Body: { quoteId?: string } }>(
    '/api/payments/confirm-beta',
    { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } },
    async (request, reply) => {
      if (!env.enableClaimBeta) {
        return reply.status(403).send({
          error: 'Checkout Beta off-chain desabilitado neste ambiente.',
        });
      }

      const user = await authenticateBetaUser(request);
      if (!user) {
        return reply.status(401).send({
          error: 'Autenticação Beta necessária.',
        });
      }

      const quoteId = request.body?.quoteId?.trim();
      if (!quoteId) {
        return reply.status(400).send({ error: 'quoteId é obrigatório.' });
      }

      const client = await pool.connect();
      try {
        await client.query('BEGIN');

        const quoteRes = await client.query<{
          id: string;
          user_id: string;
          h3_index: string;
          purchase_type: 'PRIMARY_CLAIM' | 'SECONDARY_SALE';
          payment_method: PaymentMethod;
          anchor_amount_usd: string;
          pay_currency: SupportedCurrency;
          pay_amount: string;
          fx_rate: string;
          status: 'PENDING' | 'COMPLETED' | 'EXPIRED';
          is_expired: boolean;
        }>(
          `
          SELECT
            id,
            user_id,
            h3_index,
            purchase_type,
            payment_method,
            anchor_amount_usd::text,
            pay_currency,
            pay_amount::text,
            fx_rate::text,
            status,
            (expires_at <= NOW()) AS is_expired
          FROM payment_quotes
          WHERE id = $1
          FOR UPDATE
          `,
          [quoteId],
        );

        if (quoteRes.rows.length === 0) {
          await client.query('ROLLBACK');
          return reply.status(404).send({ error: 'Cotação não encontrada.' });
        }

        const quote = quoteRes.rows[0];
        if (quote.user_id !== user.id) {
          await client.query('ROLLBACK');
          return reply.status(403).send({
            error: 'Esta cotação pertence a outro usuário.',
          });
        }

        if (quote.status === 'COMPLETED') {
          await client.query('ROLLBACK');
          return reply.status(409).send({
            error: 'Esta cotação já foi utilizada.',
          });
        }

        if (quote.status === 'EXPIRED' || quote.is_expired) {
          await client.query(
            `UPDATE payment_quotes SET status = 'EXPIRED' WHERE id = $1`,
            [quote.id],
          );
          await client.query('COMMIT');
          return reply.status(410).send({
            error: 'Cotação expirada. Gere uma nova cotação.',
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
          return reply.status(404).send({ error: 'Usuário não encontrado.' });
        }

        let buyerBalanceMicro = parseMicroUnits(buyerRes.rows[0].balance) ?? 0n;
        const anchorMicro = parseMicroUnits(quote.anchor_amount_usd) ?? 0n;

        if (quote.payment_method === 'BALANCE') {
          if (buyerBalanceMicro < anchorMicro) {
            await client.query('ROLLBACK');
            return reply.status(400).send({
              error: 'Saldo Beta insuficiente para concluir esta compra.',
            });
          }
          buyerBalanceMicro -= anchorMicro;
          await client.query(
            `UPDATE beta_users SET balance = $2 WHERE id = $1`,
            [user.id, formatMicroUnits(buyerBalanceMicro)],
          );
        }

        const nextBuyerBalance = formatMicroUnits(buyerBalanceMicro);
        const h3Index = quote.h3_index;
        const meta = getPlotMetadata(h3Index, env.activeReleasePhase);
        const center = getH3Center(h3Index);
        const txId = crypto.randomUUID();
        const fxRateNum = Number(quote.fx_rate);

        let resultPlot: LandPlot;
        let transaction: PlotTransaction;

        if (quote.purchase_type === 'PRIMARY_CLAIM') {
          const existingRes = await client.query<{ h3_index: string }>(
            `SELECT h3_index FROM land_plots WHERE h3_index = $1 FOR UPDATE`,
            [h3Index],
          );
          if (existingRes.rows.length > 0) {
            await client.query('ROLLBACK');
            return reply.status(409).send({
              error: 'Este lote acabou de ser adquirido por outro usuário.',
            });
          }

          const geoJson = h3ToGeoJsonPolygon(h3Index);
          const insertedPlot = await client.query<{ updated_at: Date }>(
            `
            INSERT INTO land_plots (
              h3_index, owner_address, status, price, geom, updated_at
            )
            VALUES (
              $1, $2, 'SOLD', $3, ST_SetSRID(ST_GeomFromGeoJSON($4), 4326), NOW()
            )
            RETURNING updated_at
            `,
            [h3Index, user.walletAddress, quote.anchor_amount_usd, geoJson],
          );

          const insertedTx = await client.query<{ created_at: Date }>(
            `
            INSERT INTO plot_transactions (
              id, h3_index, type, seller_address, buyer_address,
              gross_price, platform_fee, net_to_seller,
              payment_method, paid_currency, paid_amount, fx_rate
            )
            VALUES (
              $1, $2, 'PRIMARY_CLAIM', NULL, $3,
              $4, 0, 0,
              $5, $6, $7, $8
            )
            RETURNING created_at
            `,
            [
              txId,
              h3Index,
              user.walletAddress,
              quote.anchor_amount_usd,
              quote.payment_method,
              quote.pay_currency,
              quote.pay_amount,
              fxRateNum,
            ],
          );

          resultPlot = {
            h3Index,
            ownerAddress: user.walletAddress,
            ownerName: user.displayName,
            status: 'SOLD',
            price: quote.anchor_amount_usd,
            biome: meta.biome,
            rarity: meta.rarity,
            releasePhase: meta.releasePhase,
            locked: false,
            listing: null,
            center,
            updatedAt: insertedPlot.rows[0].updated_at.toISOString(),
          };

          transaction = {
            id: txId,
            h3Index,
            type: 'PRIMARY_CLAIM',
            buyerAddress: user.walletAddress,
            buyerName: user.displayName,
            grossPrice: quote.anchor_amount_usd,
            platformFee: '0.000000',
            netToSeller: '0.000000',
            paymentMethod: quote.payment_method,
            paidCurrency: quote.pay_currency,
            paidAmount: quote.pay_amount,
            fxRate: fxRateNum,
            createdAt: insertedTx.rows[0].created_at.toISOString(),
          };
        } else {
          // SECONDARY_SALE
          const listingRes = await client.query<{
            id: string;
            seller_address: string;
            price: string;
          }>(
            `
            SELECT id, seller_address, price::text
            FROM plot_listings
            WHERE h3_index = $1 AND status = 'ACTIVE'
            FOR UPDATE
            `,
            [h3Index],
          );

          if (listingRes.rows.length === 0) {
            await client.query('ROLLBACK');
            return reply.status(409).send({
              error: 'Anúncio não está mais ativo.',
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

          if (
            plotRes.rows.length === 0 ||
            !plotRes.rows[0].owner_address ||
            plotRes.rows[0].owner_address.toLowerCase() !==
              listing.seller_address.toLowerCase()
          ) {
            await client.query('ROLLBACK');
            return reply.status(409).send({
              error: 'O vendedor não é mais o proprietário deste lote.',
            });
          }

          if (
            listing.seller_address.toLowerCase() ===
            user.walletAddress.toLowerCase()
          ) {
            await client.query('ROLLBACK');
            return reply.status(400).send({
              error: 'Você não pode comprar o seu próprio anúncio.',
            });
          }

          const grossMicro = parseMicroUnits(listing.price) ?? anchorMicro;
          const { platformFeeMicro, netToSellerMicro } = calculateFeeSplit(
            grossMicro,
            env.platformFeeBps,
          );
          const platformFeeStr = formatMicroUnits(platformFeeMicro);
          const netToSellerStr = formatMicroUnits(netToSellerMicro);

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
            const sellerBalMicro = parseMicroUnits(sellerRow.balance) ?? 0n;
            await client.query(
              `UPDATE beta_users SET balance = $2 WHERE id = $1`,
              [sellerRow.id, formatMicroUnits(sellerBalMicro + netToSellerMicro)],
            );
          }

          const updatedPlotRes = await client.query<{ updated_at: Date }>(
            `
            UPDATE land_plots
            SET
              owner_address = $2,
              price = $3,
              label = NULL,
              description = NULL,
              custom_color = NULL,
              updated_at = NOW()
            WHERE h3_index = $1
            RETURNING updated_at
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

          const insertedTx = await client.query<{ created_at: Date }>(
            `
            INSERT INTO plot_transactions (
              id, h3_index, type, seller_address, buyer_address,
              gross_price, platform_fee, net_to_seller,
              payment_method, paid_currency, paid_amount, fx_rate
            )
            VALUES (
              $1, $2, 'SECONDARY_SALE', $3, $4,
              $5, $6, $7,
              $8, $9, $10, $11
            )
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
              quote.payment_method,
              quote.pay_currency,
              quote.pay_amount,
              fxRateNum,
            ],
          );

          resultPlot = {
            h3Index,
            ownerAddress: user.walletAddress,
            ownerName: user.displayName,
            status: 'SOLD',
            price: listing.price,
            biome: meta.biome,
            rarity: meta.rarity,
            releasePhase: meta.releasePhase,
            locked: false,
            listing: null,
            center,
            updatedAt: updatedPlotRes.rows[0].updated_at.toISOString(),
          };

          transaction = {
            id: txId,
            h3Index,
            type: 'SECONDARY_SALE',
            sellerAddress: listing.seller_address,
            sellerName,
            buyerAddress: user.walletAddress,
            buyerName: user.displayName,
            grossPrice: listing.price,
            platformFee: platformFeeStr,
            netToSeller: netToSellerStr,
            paymentMethod: quote.payment_method,
            paidCurrency: quote.pay_currency,
            paidAmount: quote.pay_amount,
            fxRate: fxRateNum,
            createdAt: insertedTx.rows[0].created_at.toISOString(),
          };
        }

        await client.query(
          `UPDATE payment_quotes SET status = 'COMPLETED' WHERE id = $1`,
          [quote.id],
        );

        await client.query('COMMIT');
        await invalidatePlanetCaches();

        return reply.status(200).send({
          plot: resultPlot,
          transaction,
          buyerBalance: nextBuyerBalance,
        });
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      } finally {
        client.release();
      }
    },
  );
}
