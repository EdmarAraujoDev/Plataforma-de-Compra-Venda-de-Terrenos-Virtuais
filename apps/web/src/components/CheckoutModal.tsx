import { useCallback, useEffect, useMemo, useState } from 'react';
import { cellToLatLng } from 'h3-js';
import {
  formatRawCurrencyAmount,
  PLATFORM_FEE_BPS,
  resolvePlotLocationName,
  type CheckoutQuote,
  type LandPlot,
  type PaymentMethod,
  type PlotTransaction,
  type SupportedCurrency,
} from '@virtual-planet/shared';
import { useBetaSession } from '../contexts/BetaSessionContext';
import { useCurrency } from '../contexts/CurrencyContext';
import { useExperienceMode } from '../contexts/ExperienceModeContext';
import {
  ApiError,
  confirmBetaPayment,
  createPaymentQuote,
} from '../services/plotsApi';

interface CheckoutModalProps {
  plot: LandPlot | null;
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (updatedPlot: LandPlot, transaction: PlotTransaction) => void;
  onNotify?: (message: string) => void;
}

const CARD_CURRENCIES: SupportedCurrency[] = ['BRL', 'USD', 'EUR', 'GBP'];
const CRYPTO_CURRENCIES: SupportedCurrency[] = ['USDC', 'ETH'];
const SIMULATED_CRYPTO_ADDRESS = '0xB37A00000000000000000000000000000000BA5E';

function getDefaultMethod(currency: SupportedCurrency): PaymentMethod {
  if (currency === 'BRL') return 'PIX';
  if (currency === 'ETH' || currency === 'USDC') return 'CRYPTO';
  return 'CARD';
}

function getDefaultPayCurrency(
  method: PaymentMethod,
  appCurrency: SupportedCurrency,
): SupportedCurrency {
  if (method === 'PIX') return 'BRL';
  if (method === 'BALANCE') return 'USD';
  if (method === 'CRYPTO') {
    return appCurrency === 'ETH' ? 'ETH' : 'USDC';
  }
  return CARD_CURRENCIES.includes(appCurrency) ? appCurrency : 'USD';
}

function formatCountdown(secondsLeft: number): string {
  const clamped = Math.max(0, secondsLeft);
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function SimulatedQrSvg() {
  return (
    <svg
      viewBox="0 0 120 120"
      className="h-28 w-28 shrink-0 rounded-lg bg-white p-2 text-[#050816]"
      aria-label="QR Code ilustrativo Pix Beta"
    >
      <rect x="6" y="6" width="30" height="30" fill="none" stroke="currentColor" strokeWidth="6" />
      <rect x="15" y="15" width="12" height="12" fill="currentColor" />
      <rect x="84" y="6" width="30" height="30" fill="none" stroke="currentColor" strokeWidth="6" />
      <rect x="93" y="15" width="12" height="12" fill="currentColor" />
      <rect x="6" y="84" width="30" height="30" fill="none" stroke="currentColor" strokeWidth="6" />
      <rect x="15" y="93" width="12" height="12" fill="currentColor" />
      <rect x="46" y="10" width="8" height="8" fill="currentColor" />
      <rect x="62" y="10" width="10" height="10" fill="currentColor" />
      <rect x="46" y="28" width="14" height="8" fill="currentColor" />
      <rect x="10" y="46" width="10" height="12" fill="currentColor" />
      <rect x="28" y="48" width="12" height="8" fill="currentColor" />
      <rect x="48" y="46" width="18" height="18" fill="currentColor" />
      <rect x="74" y="48" width="12" height="10" fill="currentColor" />
      <rect x="96" y="46" width="14" height="12" fill="currentColor" />
      <rect x="46" y="74" width="12" height="10" fill="currentColor" />
      <rect x="66" y="74" width="14" height="14" fill="currentColor" />
      <rect x="90" y="72" width="18" height="12" fill="currentColor" />
      <rect x="48" y="96" width="16" height="14" fill="currentColor" />
      <rect x="74" y="96" width="10" height="14" fill="currentColor" />
      <rect x="94" y="94" width="16" height="16" fill="currentColor" />
    </svg>
  );
}

export function CheckoutModal({
  plot,
  isOpen,
  onClose,
  onSuccess,
  onNotify,
}: CheckoutModalProps) {
  const { user, token, updateBalance } = useBetaSession();
  const { currency, formatPrice } = useCurrency();
  const { isPro } = useExperienceMode();

  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>(() =>
    getDefaultMethod(currency),
  );
  const [payCurrency, setPayCurrency] = useState<SupportedCurrency>(() =>
    getDefaultPayCurrency(getDefaultMethod(currency), currency),
  );
  const [quote, setQuote] = useState<CheckoutQuote | null>(null);
  const [isLoadingQuote, setIsLoadingQuote] = useState(false);
  const [isConfirming, setIsConfirming] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [secondsLeft, setSecondsLeft] = useState<number>(180);
  const [copiedCode, setCopiedCode] = useState(false);
  const [completedPlot, setCompletedPlot] = useState<LandPlot | null>(null);

  // Visual-only simulated card fields
  const [cardNumber, setCardNumber] = useState('');
  const [cardHolder, setCardHolder] = useState('');
  const [cardExpiry, setCardExpiry] = useState('');

  useEffect(() => {
    if (!isOpen) {
      setQuote(null);
      setErrorMessage(null);
      setCompletedPlot(null);
      setCopiedCode(false);
      return;
    }
    const defaultM = getDefaultMethod(currency);
    setPaymentMethod(defaultM);
    setPayCurrency(getDefaultPayCurrency(defaultM, currency));
  }, [isOpen, plot?.h3Index]);

  const loadQuote = useCallback(
    async (method: PaymentMethod, curr: SupportedCurrency) => {
      if (!plot || !token) return;
      setIsLoadingQuote(true);
      setErrorMessage(null);
      setCopiedCode(false);
      try {
        const nextQuote = await createPaymentQuote(
          {
            h3Index: plot.h3Index,
            paymentMethod: method,
            payCurrency: curr,
          },
          token,
        );
        setQuote(nextQuote);
        const diffSec = Math.max(
          0,
          Math.floor(
            (new Date(nextQuote.expiresAt).getTime() - Date.now()) / 1000,
          ),
        );
        setSecondsLeft(diffSec);
      } catch (error) {
        setQuote(null);
        setErrorMessage(
          error instanceof ApiError
            ? error.message
            : 'Não foi possível gerar a cotação.',
        );
      } finally {
        setIsLoadingQuote(false);
      }
    },
    [plot, token],
  );

  useEffect(() => {
    if (!isOpen || !plot || !token || completedPlot) return;
    void loadQuote(paymentMethod, payCurrency);
  }, [isOpen, plot?.h3Index, token, paymentMethod, payCurrency, completedPlot, loadQuote]);

  useEffect(() => {
    if (!isOpen || !quote || completedPlot) return;
    const interval = window.setInterval(() => {
      const remaining = Math.max(
        0,
        Math.floor((new Date(quote.expiresAt).getTime() - Date.now()) / 1000),
      );
      setSecondsLeft(remaining);
    }, 1000);
    return () => window.clearInterval(interval);
  }, [isOpen, quote, completedPlot]);

  const locationName = useMemo(() => {
    if (!plot) return '';
    const [lat, lng] = cellToLatLng(plot.h3Index);
    return resolvePlotLocationName(lat, lng, plot.h3Index);
  }, [plot]);

  if (!isOpen || !plot) return null;

  const isExpired = quote !== null && secondsLeft <= 0;
  const userBalanceUsd = Number(user?.balance ?? '0');
  const anchorPriceUsd = Number(
    quote?.anchorAmountUsd ?? plot.listing?.price ?? plot.price,
  );
  const hasEnoughBalance = userBalanceUsd >= anchorPriceUsd;
  const remainingBalanceUsd = Math.max(0, userBalanceUsd - anchorPriceUsd);

  const simulatedPixCode = quote
    ? `00020126580014BR.GOV.BCB.PIX0136planetavirtual-beta-${quote.quoteId.slice(0, 8)}5204000053039865406${Number(quote.payAmount).toFixed(2)}5802BR5915PLANETA VIRTUAL6009SAO PAULO62070503***6304BETA`
    : '';

  const handleMethodSelect = (nextMethod: PaymentMethod) => {
    setPaymentMethod(nextMethod);
    setPayCurrency(getDefaultPayCurrency(nextMethod, currency));
  };

  const handleCopy = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedCode(true);
      onNotify?.(`${label} copiado!`);
      window.setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      onNotify?.('Não foi possível copiar.');
    }
  };

  const handleConfirm = async () => {
    if (!quote || !token || isConfirming) return;
    if (isExpired) {
      void loadQuote(paymentMethod, payCurrency);
      return;
    }

    setErrorMessage(null);
    setIsConfirming(true);
    try {
      const res = await confirmBetaPayment(quote.quoteId, token);
      updateBalance(res.buyerBalance);
      setCompletedPlot(res.plot);
      onSuccess(res.plot, res.transaction);
    } catch (error) {
      if (error instanceof ApiError && error.status === 410) {
        setSecondsLeft(0);
      }
      setErrorMessage(
        error instanceof ApiError
          ? error.message
          : 'Falha ao confirmar o pagamento.',
      );
    } finally {
      setIsConfirming(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Checkout Universal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
    >
      <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-400/20 bg-[#0b1120] p-5 text-slate-100 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#22D3EE]">
              Checkout Universal · Beta
            </p>
            <h2 className="mt-0.5 text-lg font-bold text-white">
              {completedPlot
                ? 'Território Garantido!'
                : plot.label || locationName}
            </h2>
            {isPro && !completedPlot && (
              <p className="font-mono text-[11px] text-slate-400">
                {plot.h3Index}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar checkout"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            ✕
          </button>
        </div>

        {completedPlot ? (
          <div className="mt-5 space-y-4 text-center">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full border border-emerald-400/40 bg-emerald-500/15 text-emerald-300">
              <svg
                className="h-7 w-7"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.5"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M4.5 12.75l6 6 9-13.5"
                />
              </svg>
            </div>
            <p className="text-sm text-slate-200">
              O território <span className="font-semibold text-white">{locationName}</span> agora está registrado em sua conta Beta.
            </p>
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] w-full rounded-xl bg-[#22D3EE] px-4 py-2.5 text-sm font-bold text-[#050816] hover:bg-cyan-300"
            >
              Ver terreno no globo
            </button>
          </div>
        ) : (
          <div className="mt-4 space-y-4">
            {/* Abas de método de pagamento */}
            <div className="grid grid-cols-4 gap-1.5 rounded-xl border border-slate-800 bg-slate-950/70 p-1">
              {(
                [
                  { id: 'PIX', label: 'Pix (BRL)' },
                  { id: 'CARD', label: 'Cartão' },
                  { id: 'CRYPTO', label: 'Cripto' },
                  { id: 'BALANCE', label: 'Saldo' },
                ] as const
              ).map((tab) => {
                const active = paymentMethod === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => handleMethodSelect(tab.id)}
                    className={`min-h-[36px] rounded-lg px-2 py-1.5 text-xs font-semibold transition ${
                      active
                        ? 'bg-[#22D3EE] text-[#050816]'
                        : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            {/* Resumo de valor + countdown */}
            <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3.5">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-[11px] text-slate-400">Valor total</p>
                  <p className="font-mono text-2xl font-bold tabular-nums text-white">
                    {isLoadingQuote
                      ? 'Calculando...'
                      : quote
                        ? formatRawCurrencyAmount(
                            quote.payAmount,
                            quote.payCurrency,
                          )
                        : formatPrice(anchorPriceUsd)}
                  </p>
                </div>
                {quote && (
                  <div className="text-right">
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-[11px] font-semibold tabular-nums ${
                        isExpired
                          ? 'border-rose-500/40 bg-rose-500/15 text-rose-300'
                          : 'border-cyan-500/30 bg-cyan-500/10 text-cyan-300'
                      }`}
                    >
                      {isExpired
                        ? 'Cotação expirada'
                        : `Cotação garantida por ${formatCountdown(secondsLeft)}`}
                    </span>
                  </div>
                )}
              </div>

              {!isPro ? (
                <p className="mt-1.5 text-[11px] text-emerald-300">
                  Taxa inclusa · Registro imediato na sua conta Beta
                </p>
              ) : (
                quote && (
                  <div className="mt-2.5 grid grid-cols-2 gap-1.5 border-t border-slate-800 pt-2 text-[10px] text-slate-400">
                    <p>
                      Âncora USD:{' '}
                      <span className="font-mono text-slate-200">
                        ${Number(quote.anchorAmountUsd).toFixed(2)} USD
                      </span>
                    </p>
                    <p>
                      Taxa FX:{' '}
                      <span className="font-mono text-slate-200">
                        1 USD = {quote.fxRate.toFixed(quote.payCurrency === 'ETH' ? 5 : 4)} {quote.payCurrency}
                      </span>
                    </p>
                    <p>
                      Método ledger:{' '}
                      <span className="font-mono text-slate-200">
                        {quote.paymentMethod}
                      </span>
                    </p>
                    <p>
                      Taxa revenda:{' '}
                      <span className="font-mono text-slate-200">
                        {quote.purchaseType === 'SECONDARY_SALE'
                          ? `${(PLATFORM_FEE_BPS / 100).toFixed(0)}% ($${Number(quote.platformFeeUsd).toFixed(2)})`
                          : '0% (Primário)'}
                      </span>
                    </p>
                  </div>
                )
              )}
            </div>

            {/* Detalhes específicos por método */}
            {paymentMethod === 'PIX' && (
              <div className="space-y-3 rounded-xl border border-slate-800 bg-slate-950/60 p-3.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-white">
                    Pagamento via Pix (BRL)
                  </span>
                  <span className="rounded-md border border-amber-400/30 bg-amber-500/10 px-2 py-0.5 text-[10px] font-medium text-amber-300">
                    Ambiente Beta — Simulação de Pix
                  </span>
                </div>
                <div className="flex flex-col items-center gap-3 sm:flex-row">
                  <SimulatedQrSvg />
                  <div className="min-w-0 flex-1 space-y-2">
                    <p className="text-[11px] text-slate-300">
                      Escaneie ou copie o código Pix abaixo e clique em{' '}
                      <strong className="text-white">Confirmar Pagamento</strong> para simular a liquidação instantânea.
                    </p>
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        readOnly
                        value={simulatedPixCode}
                        className="w-full rounded-lg border border-slate-800 bg-slate-900 px-2.5 py-1.5 font-mono text-[10px] text-slate-300 outline-none"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          void handleCopy(simulatedPixCode, 'Código Pix')
                        }
                        className="shrink-0 rounded-lg border border-cyan-400/30 bg-cyan-500/10 px-2.5 py-1.5 text-[11px] font-semibold text-cyan-300 hover:bg-cyan-500/20"
                      >
                        {copiedCode ? 'Copiado' : 'Copiar'}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {paymentMethod === 'CARD' && (
              <div className="space-y-3 rounded-xl border border-slate-800 bg-slate-950/60 p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-white">
                    Cartão (Simulação Beta)
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setCardNumber('4242 •••• •••• 4242');
                      setCardHolder(user?.displayName || 'FUNDADOR BETA');
                      setCardExpiry('12/29');
                    }}
                    className="rounded-lg border border-cyan-400/30 bg-cyan-500/10 px-2.5 py-1 text-[11px] font-semibold text-cyan-300 hover:bg-cyan-500/20"
                  >
                    Usar cartão de teste Beta
                  </button>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {CARD_CURRENCIES.map((code) => (
                    <button
                      key={code}
                      type="button"
                      onClick={() => setPayCurrency(code)}
                      className={`rounded-lg border px-2.5 py-1 font-mono text-[11px] font-semibold ${
                        payCurrency === code
                          ? 'border-[#22D3EE] bg-[#22D3EE]/15 text-[#22D3EE]'
                          : 'border-slate-700 text-slate-300 hover:border-slate-500'
                      }`}
                    >
                      {code}
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs">
                  <input
                    type="text"
                    placeholder="Número ilustrativo (ex: 4242 ...)"
                    value={cardNumber}
                    onChange={(e) => setCardNumber(e.target.value)}
                    className="col-span-2 rounded-lg border border-slate-800 bg-slate-900 px-3 py-2 font-mono text-xs text-white outline-none focus:border-cyan-400"
                  />
                  <input
                    type="text"
                    placeholder="Nome impresso"
                    value={cardHolder}
                    onChange={(e) => setCardHolder(e.target.value)}
                    className="rounded-lg border border-slate-800 bg-slate-900 px-3 py-2 text-xs text-white outline-none focus:border-cyan-400"
                  />
                  <input
                    type="text"
                    placeholder="MM/AA"
                    value={cardExpiry}
                    onChange={(e) => setCardExpiry(e.target.value)}
                    className="rounded-lg border border-slate-800 bg-slate-900 px-3 py-2 font-mono text-xs text-white outline-none focus:border-cyan-400"
                  />
                </div>
              </div>
            )}

            {paymentMethod === 'CRYPTO' && (
              <div className="space-y-3 rounded-xl border border-slate-800 bg-slate-950/60 p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-white">
                    Cripto · Rede Base (Simulação Beta)
                  </span>
                  <div className="flex gap-1.5">
                    {CRYPTO_CURRENCIES.map((code) => (
                      <button
                        key={code}
                        type="button"
                        onClick={() => setPayCurrency(code)}
                        className={`rounded-lg border px-2.5 py-1 font-mono text-[11px] font-semibold ${
                          payCurrency === code
                            ? 'border-[#22D3EE] bg-[#22D3EE]/15 text-[#22D3EE]'
                            : 'border-slate-700 text-slate-300 hover:border-slate-500'
                        }`}
                      >
                        {code}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2.5 text-xs">
                  <p className="text-[11px] text-slate-400">
                    Endereço ilustrativo de depósito (Base):
                  </p>
                  <div className="mt-1.5 flex items-center gap-2">
                    <span className="truncate font-mono text-[11px] text-cyan-300">
                      {SIMULATED_CRYPTO_ADDRESS}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        void handleCopy(SIMULATED_CRYPTO_ADDRESS, 'Endereço')
                      }
                      className="shrink-0 rounded border border-cyan-400/30 bg-cyan-500/10 px-2 py-1 text-[10px] font-semibold text-cyan-300"
                    >
                      Copiar
                    </button>
                  </div>
                </div>
              </div>
            )}

            {paymentMethod === 'BALANCE' && (
              <div className="space-y-2 rounded-xl border border-slate-800 bg-slate-950/60 p-3.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">Seu saldo atual</span>
                  <span className="font-mono font-semibold tabular-nums text-white">
                    {formatPrice(userBalanceUsd)}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">Saldo após a compra</span>
                  <span
                    className={`font-mono font-semibold tabular-nums ${
                      hasEnoughBalance ? 'text-emerald-300' : 'text-rose-400'
                    }`}
                  >
                    {hasEnoughBalance
                      ? formatPrice(remainingBalanceUsd)
                      : 'Saldo insuficiente'}
                  </span>
                </div>
              </div>
            )}

            {errorMessage && (
              <div
                role="alert"
                className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-2.5 text-xs text-rose-200"
              >
                {errorMessage}
              </div>
            )}

            <button
              type="button"
              disabled={
                isLoadingQuote ||
                isConfirming ||
                (!isExpired &&
                  paymentMethod === 'BALANCE' &&
                  !hasEnoughBalance)
              }
              onClick={() => void handleConfirm()}
              className="min-h-[46px] w-full rounded-xl bg-[#22D3EE] px-4 py-3 text-sm font-bold text-[#050816] transition hover:bg-cyan-300 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isLoadingQuote
                ? 'Gerando cotação...'
                : isExpired
                  ? 'Atualizar Cotação'
                  : isConfirming
                    ? 'Confirmando pagamento...'
                    : 'Confirmar Pagamento (Beta)'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
