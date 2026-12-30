import { useEffect, useState, type FormEvent } from 'react';
import { cellToLatLng } from 'h3-js';
import {
  PLATFORM_FEE_BPS,
  type LandBiome,
  type LandPlot,
  type LandRarity,
  type PlotTransaction,
  type ReleasePhase,
} from '@virtual-planet/shared';
import { useBetaSession } from '../contexts/BetaSessionContext';
import {
  ApiError,
  buyListing,
  cancelListing,
  claimBetaPlot,
  createListing,
  fetchPlotHistory,
  updatePlotCustomization,
} from '../services/plotsApi';

export interface PlotInspectorProps {
  plot: LandPlot | null;
  isLoading?: boolean;
  onClose: () => void;
  onGlobalView?: () => void;
  onNotify?: (message: string) => void;
  onPlotClaimed: (updatedPlot: LandPlot) => void;
  onPlotUpdated: (updatedPlot: LandPlot) => void;
  onMarketplaceChanged: () => void;
  onSecondaryPurchase: (updatedPlot: LandPlot) => void;
}

const BIOME_LABELS: Record<LandBiome, string> = {
  OCEAN: 'Oceano',
  PLAINS: 'Planícies',
  FOREST: 'Floresta',
  DESERT: 'Deserto',
  MOUNTAIN: 'Montanha',
};

const RARITY_STYLES: Record<LandRarity, { label: string; className: string }> = {
  COMMON: {
    label: 'Comum',
    className: 'border-sky-500/30 bg-sky-500/15 text-sky-300',
  },
  RARE: {
    label: 'Raro',
    className: 'border-amber-400/40 bg-amber-500/15 text-amber-300',
  },
  EPIC: {
    label: 'Épico',
    className: 'border-fuchsia-400/40 bg-fuchsia-500/15 text-fuchsia-300',
  },
};

const COLOR_PALETTE = [
  '#f59e0b',
  '#22d3ee',
  '#10b981',
  '#c084fc',
  '#f43f5e',
  '#38bdf8',
  '#a3e635',
  '#fb7185',
];

function shortenAddress(address: string): string {
  if (address.length <= 12) return address;
  return `${address.slice(0, 6)}...${address.slice(-4)}`;
}

export function PlotInspector({
  plot,
  isLoading = false,
  onClose,
  onGlobalView,
  onNotify,
  onPlotClaimed,
  onPlotUpdated,
  onMarketplaceChanged,
  onSecondaryPurchase,
}: PlotInspectorProps) {
  const { user, token, openAuthModal, updateBalance } = useBetaSession();

  const [copied, setCopied] = useState(false);
  const [isClaiming, setIsClaiming] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [openAccordion, setOpenAccordion] = useState<
    'custom' | 'market' | 'history' | null
  >(null);

  const [labelInput, setLabelInput] = useState('');
  const [descriptionInput, setDescriptionInput] = useState('');
  const [colorInput, setColorInput] = useState<string | null>(null);
  const [isSavingCustomization, setIsSavingCustomization] = useState(false);

  const [listPriceInput, setListPriceInput] = useState('0.05');
  const [isListingBusy, setIsListingBusy] = useState(false);
  const [isConfirmingBuy, setIsConfirmingBuy] = useState(false);
  const [isBuyingListing, setIsBuyingListing] = useState(false);

  const [history, setHistory] = useState<PlotTransaction[]>([]);
  const [isLoadingHistory, setIsLoadingHistory] = useState(false);

  useEffect(() => {
    setCopied(false);
    setIsClaiming(false);
    setErrorMessage(null);
    setOpenAccordion(null);
    setIsListingBusy(false);
    setIsConfirmingBuy(false);
    setIsBuyingListing(false);
    setLabelInput(plot?.label ?? '');
    setDescriptionInput(plot?.description ?? '');
    setColorInput(plot?.customColor ?? null);
  }, [plot?.h3Index, plot?.label, plot?.description, plot?.customColor]);

  useEffect(() => {
    if (!plot?.h3Index) {
      setHistory([]);
      return;
    }

    let active = true;
    setIsLoadingHistory(true);
    fetchPlotHistory(plot.h3Index)
      .then((items) => {
        if (active) setHistory(items);
      })
      .catch(() => {
        if (active) setHistory([]);
      })
      .finally(() => {
        if (active) setIsLoadingHistory(false);
      });

    return () => {
      active = false;
    };
  }, [plot?.h3Index, plot?.ownerAddress, plot?.status]);

  useEffect(() => {
    if (!plot) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [plot, onClose]);

  if (!plot) return null;

  const isAvailable =
    plot.status === 'AVAILABLE' || plot.status === 'available';
  const biome: LandBiome = plot.biome ?? 'PLAINS';
  const rarity: LandRarity = plot.rarity ?? 'COMMON';
  const releasePhase: ReleasePhase = plot.releasePhase ?? 1;
  const isOcean = biome === 'OCEAN';
  const isLocked = Boolean(plot.locked) || isOcean || releasePhase > 1;
  const isOwner = Boolean(
    user &&
      plot.ownerAddress &&
      plot.ownerAddress.toLowerCase() === user.walletAddress.toLowerCase(),
  );
  const activeListing = plot.listing ?? null;
  const [lat, lng] = cellToLatLng(plot.h3Index);

  const feePercent = PLATFORM_FEE_BPS / 100;
  const feeRatio = PLATFORM_FEE_BPS / 10_000;
  const parsedListPrice = Number(listPriceInput);
  const isValidListPrice =
    !Number.isNaN(parsedListPrice) &&
    parsedListPrice > 0 &&
    parsedListPrice <= 10000;
  const estimatedFee = isValidListPrice ? parsedListPrice * feeRatio : 0;
  const estimatedNet = isValidListPrice ? parsedListPrice - estimatedFee : 0;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(plot.h3Index);
      setCopied(true);
      onNotify?.('h3Index copiado!');
      setTimeout(() => setCopied(false), 1800);
    } catch {
      onNotify?.('Não foi possível copiar o h3Index.');
    }
  };

  const executeClaim = async (authToken: string) => {
    setErrorMessage(null);
    setIsClaiming(true);

    try {
      const claimedPlot = await claimBetaPlot(plot.h3Index, authToken);
      if (claimedPlot.buyerBalance !== undefined) {
        updateBalance(claimedPlot.buyerBalance);
      }
      onPlotClaimed(claimedPlot);
    } catch (error) {
      if (error instanceof ApiError) {
        setErrorMessage(error.message);
      } else {
        setErrorMessage('Falha ao registrar a compra do lote.');
      }
    } finally {
      setIsClaiming(false);
    }
  };

  const handleBuyPrimaryClick = () => {
    if (!isAvailable || isLocked || isClaiming) return;

    if (!token) {
      openAuthModal((createdSession) => {
        void executeClaim(createdSession.token);
      });
      return;
    }

    void executeClaim(token);
  };

  const handleSaveCustomization = async (event: FormEvent) => {
    event.preventDefault();
    if (!token || !isOwner || isSavingCustomization) return;

    setErrorMessage(null);
    setIsSavingCustomization(true);

    try {
      const updated = await updatePlotCustomization(
        plot.h3Index,
        {
          label: labelInput.trim() || null,
          description: descriptionInput.trim() || null,
          customColor: colorInput,
        },
        token,
      );
      onPlotUpdated(updated);
      setOpenAccordion(null);
    } catch (error) {
      if (error instanceof ApiError) {
        setErrorMessage(error.message);
      } else {
        setErrorMessage('Falha ao salvar personalização do terreno.');
      }
    } finally {
      setIsSavingCustomization(false);
    }
  };

  const handleCreateListing = async (event: FormEvent) => {
    event.preventDefault();
    if (!token || !isOwner || !isValidListPrice || isListingBusy) return;

    setErrorMessage(null);
    setIsListingBusy(true);

    try {
      const created = await createListing(
        plot.h3Index,
        listPriceInput.trim(),
        token,
      );
      onPlotUpdated({
        ...plot,
        listing: {
          id: created.id,
          price: created.price,
          sellerAddress: created.sellerAddress,
          sellerName: created.sellerName,
          createdAt: created.createdAt,
        },
      });
      onMarketplaceChanged();
      onNotify?.('Anúncio cancelado.');
      setOpenAccordion(null);
      onNotify?.('Terreno colocado à venda no Mercado!');
    } catch (error) {
      if (error instanceof ApiError) {
        setErrorMessage(error.message);
      } else {
        setErrorMessage('Falha ao colocar terreno à venda.');
      }
    } finally {
      setIsListingBusy(false);
    }
  };

  const handleCancelListing = async () => {
    if (!token || !isOwner || !activeListing || isListingBusy) return;

    setErrorMessage(null);
    setIsListingBusy(true);

    try {
      await cancelListing(plot.h3Index, token);
      onPlotUpdated({
        ...plot,
        listing: null,
      });
      onMarketplaceChanged();
      onNotify?.('Anúncio cancelado.');
    } catch (error) {
      if (error instanceof ApiError) {
        setErrorMessage(error.message);
      } else {
        setErrorMessage('Falha ao cancelar anúncio.');
      }
    } finally {
      setIsListingBusy(false);
    }
  };

  const executeBuySecondary = async (authToken: string) => {
    setErrorMessage(null);
    setIsBuyingListing(true);

    try {
      const res = await buyListing(plot.h3Index, authToken);
      updateBalance(res.buyerBalance);
      onSecondaryPurchase(res.plot);
      onMarketplaceChanged();
      onNotify?.('Anúncio cancelado.');
      setIsConfirmingBuy(false);
    } catch (error) {
      if (error instanceof ApiError) {
        setErrorMessage(error.message);
      } else {
        setErrorMessage('Falha ao concluir compra no mercado.');
      }
    } finally {
      setIsBuyingListing(false);
    }
  };

  const handleBuySecondaryClick = () => {
    if (!activeListing || isOwner || isBuyingListing) return;

    if (!token) {
      openAuthModal((createdSession) => {
        void executeBuySecondary(createdSession.token);
      });
      return;
    }

    if (!isConfirmingBuy) {
      setIsConfirmingBuy(true);
      return;
    }

    void executeBuySecondary(token);
  };

  const getPrimaryButtonLabel = () => {
    if (isLoading) return 'Sincronizando...';
    if (!isAvailable) return 'Terreno Ocupado';
    if (isOcean) return 'Área Oceânica';
    if (releasePhase > 1) return `Liberação na Fase ${releasePhase}`;
    if (isClaiming) return 'Registrando...';
    return 'Comprar Terreno';
  };

  const canBuyPrimary = isAvailable && !isLocked && !isLoading && !isClaiming;
  const rarityMeta = RARITY_STYLES[rarity];
  const displayPrice = Number(
    activeListing ? activeListing.price : plot.price,
  );

  return (
    <aside
      aria-label="Inspeção de Lote"
      className="fixed bottom-0 left-0 right-0 z-20 flex max-h-[82vh] flex-col overflow-x-hidden rounded-t-xl border border-slate-400/20 bg-[#0b1120]/[0.95] p-4 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-sm transition-all duration-200 md:bottom-auto md:left-auto md:right-4 md:top-1/2 md:w-[310px] md:-translate-y-1/2 md:rounded-xl md:pb-4"
    >
      {/* 1. Cabeçalho: "Inspeção de Lote" + X */}
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-slate-300">
          Inspeção de Lote
        </span>
        <div className="flex items-center gap-1.5">
          {onGlobalView && (
            <button
              type="button"
              onClick={onGlobalView}
              className="rounded-md border border-slate-400/20 bg-slate-900/80 px-2 py-0.5 text-[10px] font-medium text-slate-300 transition hover:text-white"
            >
              Visão global
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar painel"
            className="rounded-md p-1 text-slate-400 transition hover:bg-slate-800/60 hover:text-white"
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              viewBox="0 0 20 20"
              fill="currentColor"
              className="h-4 w-4"
            >
              <path d="M6.28 5.22a.75.75 0 0 0-1.06 1.06L8.94 10l-3.72 3.72a.75.75 0 1 0 1.06 1.06L10 11.06l3.72 3.72a.75.75 0 1 0 1.06-1.06L11.06 10l3.72-3.72a.75.75 0 0 0-1.06-1.06L10 8.94 6.28 5.22Z" />
            </svg>
          </button>
        </div>
      </div>

      <div className="mt-2.5 flex-1 overflow-y-auto pr-0.5">
        {/* 2. h3Index grande em font-mono com ícone de copiar */}
        <div className="flex items-center gap-2">
          <p className="truncate font-mono text-lg font-bold tracking-tight tabular-nums text-white">
            {plot.h3Index}
          </p>
          <button
            type="button"
            onClick={handleCopy}
            title="Copiar h3Index"
            className="shrink-0 rounded p-1 text-slate-400 transition hover:bg-slate-800/60 hover:text-[#22D3EE]"
          >
            {copied ? (
              <span className="text-[10px] font-semibold text-emerald-400">
                ✓
              </span>
            ) : (
              <svg
                xmlns="http://www.w3.org/2000/svg"
                viewBox="0 0 20 20"
                fill="currentColor"
                className="h-4 w-4"
              >
                <path d="M7 3.5A1.5 1.5 0 0 1 8.5 2h3.879a1.5 1.5 0 0 1 1.06.44l3.122 3.12A1.5 1.5 0 0 1 17 6.622V12.5a1.5 1.5 0 0 1-1.5 1.5h-1v-3.379a3 3 0 0 0-.879-2.121L10.5 5.379A3 3 0 0 0 8.379 4.5H7v-1Z" />
                <path d="M4.5 6A1.5 1.5 0 0 0 3 7.5v9A1.5 1.5 0 0 0 4.5 18h7a1.5 1.5 0 0 0 1.5-1.5v-5.879a1.5 1.5 0 0 0-.44-1.06L9.44 6.439A1.5 1.5 0 0 0 8.378 6H4.5Z" />
              </svg>
            )}
          </button>
        </div>

        {/* Nome personalizado (se houver) */}
        {plot.label && (
          <p className="mt-0.5 truncate text-xs font-semibold text-[#22D3EE]">
            {plot.label}
          </p>
        )}

        {/* 3. Lat / Lng */}
        <p className="mt-1 font-mono text-xs tabular-nums text-slate-400">
          Lat: {lat.toFixed(4)}, Lng: {lng.toFixed(4)}
        </p>

        {/* 4. Linha com 3 badges arredondados (Bioma verde, Raridade âmbar/magenta, Fase azul) */}
        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          <span className="rounded-md border border-emerald-500/30 bg-emerald-500/15 px-2 py-0.5 text-[11px] font-medium text-emerald-300">
            {BIOME_LABELS[biome]}
          </span>
          {!isOcean && (
            <span
              className={`rounded-md border px-2 py-0.5 text-[11px] font-medium ${rarityMeta.className}`}
            >
              {rarityMeta.label}
            </span>
          )}
          <span className="rounded-md border border-sky-500/30 bg-sky-500/15 px-2 py-0.5 text-[11px] font-medium text-sky-300">
            Fase {releasePhase}
          </span>
        </div>

        {/* 5. Divisor */}
        <hr className="my-3.5 border-slate-400/15" />

        {/* 6. Pílula de Status */}
        <div>
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${
              isOcean
                ? 'border-blue-500/30 bg-blue-500/15 text-blue-300'
                : activeListing
                  ? 'border-emerald-400/40 bg-emerald-500/15 text-emerald-300'
                  : !isAvailable
                    ? 'border-amber-400/40 bg-amber-500/15 text-amber-300'
                    : isLocked
                      ? 'border-slate-500/30 bg-slate-700/30 text-slate-300'
                      : 'border-emerald-500/30 bg-emerald-500/15 text-emerald-300'
            }`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                isOcean
                  ? 'bg-blue-400'
                  : activeListing || isAvailable
                    ? isLocked
                      ? 'bg-slate-400'
                      : 'bg-emerald-400'
                    : 'bg-amber-400'
              }`}
            />
            {isOcean
              ? 'Oceano'
              : activeListing
                ? 'À venda'
                : !isAvailable
                  ? isOwner
                    ? 'Seu terreno'
                    : 'Ocupado'
                  : isLocked
                    ? 'Bloqueado'
                    : 'Disponível'}
          </span>
        </div>

        {/* 7. Preço grande em destaque */}
        <div className="mt-3">
          <p className="font-mono text-2xl font-bold tabular-nums text-white">
            {isOcean ? '—' : `${displayPrice.toFixed(3).replace(/0+$/, '').replace(/\.$/, '.00')} ETH`}
          </p>
        </div>

        {/* 8. Botão CTA largo em ciano #22D3EE com texto #050816 bold */}
        <div className="mt-3.5">
          {isAvailable ? (
            <button
              type="button"
              disabled={!canBuyPrimary}
              onClick={handleBuyPrimaryClick}
              className={`w-full rounded-xl px-4 py-2.5 text-sm font-bold transition ${
                canBuyPrimary
                  ? 'bg-[#22D3EE] text-[#050816] hover:bg-cyan-300'
                  : 'cursor-not-allowed border border-slate-400/20 bg-slate-900 text-slate-400'
              }`}
            >
              {getPrimaryButtonLabel()}
            </button>
          ) : !isOwner && activeListing ? (
            isConfirmingBuy ? (
              <div className="space-y-2 rounded-xl border border-emerald-400/30 bg-slate-900/90 p-2.5 text-xs">
                <p className="text-slate-200">
                  Confirmar compra por{' '}
                  <strong className="font-mono tabular-nums text-white">
                    {Number(activeListing.price).toFixed(3)} ETH
                  </strong>
                  ?
                </p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={isBuyingListing}
                    onClick={handleBuySecondaryClick}
                    className="flex-1 rounded-lg bg-[#22D3EE] px-3 py-1.5 font-bold text-[#050816] hover:bg-cyan-300 disabled:opacity-60"
                  >
                    {isBuyingListing ? 'Processando...' : 'Confirmar'}
                  </button>
                  <button
                    type="button"
                    disabled={isBuyingListing}
                    onClick={() => setIsConfirmingBuy(false)}
                    className="rounded-lg border border-slate-400/20 px-3 py-1.5 text-slate-300 hover:text-white"
                  >
                    Cancelar
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                disabled={isBuyingListing}
                onClick={handleBuySecondaryClick}
                className="w-full rounded-xl bg-[#22D3EE] px-4 py-2.5 text-sm font-bold text-[#050816] transition hover:bg-cyan-300 disabled:opacity-60"
              >
                Comprar por {Number(activeListing.price).toFixed(3)} ETH
              </button>
            )
          ) : isOwner && activeListing ? (
            <button
              type="button"
              disabled={isListingBusy}
              onClick={() => void handleCancelListing()}
              className="w-full rounded-xl border border-rose-500/40 bg-rose-500/15 px-4 py-2.5 text-xs font-semibold text-rose-200 transition hover:bg-rose-500/25 disabled:opacity-60"
            >
              {isListingBusy
                ? 'Cancelando...'
                : `Cancelar anúncio (${Number(activeListing.price).toFixed(3)} ETH)`}
            </button>
          ) : null}
        </div>

        {/* 9. Rodapé pequeno: Proprietário + Taxa de plataforma */}
        <div className="mt-3 space-y-0.5 text-[11px] text-slate-400">
          <p className="truncate">
            Proprietário:{' '}
            <span className="text-slate-200">
              {isOcean
                ? 'Área oceânica'
                : plot.ownerAddress
                  ? `${plot.ownerName || shortenAddress(plot.ownerAddress)}`
                  : isLocked
                    ? `Liberação na Fase ${releasePhase}`
                    : 'Livre para aquisição'}
            </span>
          </p>
          <p>Taxa de plataforma: {feePercent}%</p>
        </div>

        {errorMessage && (
          <div
            role="alert"
            className="mt-3 rounded-lg border border-rose-500/30 bg-rose-500/10 p-2.5 text-xs text-rose-200"
          >
            {errorMessage}
          </div>
        )}

        {/* 10. Acordeões compactos recolhíveis */}
        <div className="mt-3.5 space-y-1.5 border-t border-slate-400/15 pt-3">
          {isOwner && !activeListing && (
            <div className="rounded-lg border border-slate-400/15 bg-slate-900/50">
              <button
                type="button"
                onClick={() =>
                  setOpenAccordion((prev) =>
                    prev === 'market' ? null : 'market',
                  )
                }
                className="flex w-full items-center justify-between px-3 py-2 text-xs font-medium text-emerald-300"
              >
                <span>Anunciar no Mercado</span>
                <span>{openAccordion === 'market' ? '−' : '+'}</span>
              </button>
              {openAccordion === 'market' && (
                <form
                  onSubmit={handleCreateListing}
                  className="space-y-2 border-t border-slate-400/10 p-3 text-xs"
                >
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      step="0.005"
                      min="0.000001"
                      max="10000"
                      value={listPriceInput}
                      onChange={(e) => setListPriceInput(e.target.value)}
                      className="w-full rounded-lg border border-slate-400/20 bg-slate-950 px-2.5 py-1.5 font-mono tabular-nums text-white outline-none focus:border-[#22D3EE]"
                    />
                    <span className="shrink-0 text-slate-400">ETH</span>
                  </div>
                  {isValidListPrice && (
                    <p className="font-mono text-[10px] tabular-nums text-slate-400">
                      Líquido ({100 - feePercent}%): {estimatedNet.toFixed(4)} ETH
                    </p>
                  )}
                  <button
                    type="submit"
                    disabled={!isValidListPrice || isListingBusy}
                    className="w-full rounded-lg bg-emerald-500 px-3 py-1.5 font-semibold text-[#050816] hover:bg-emerald-400 disabled:opacity-60"
                  >
                    {isListingBusy ? 'Publicando...' : 'Colocar à venda'}
                  </button>
                </form>
              )}
            </div>
          )}

          {isOwner && (
            <div className="rounded-lg border border-slate-400/15 bg-slate-900/50">
              <button
                type="button"
                onClick={() =>
                  setOpenAccordion((prev) =>
                    prev === 'custom' ? null : 'custom',
                  )
                }
                className="flex w-full items-center justify-between px-3 py-2 text-xs font-medium text-sky-300"
              >
                <span>Personalizar Terreno</span>
                <span>{openAccordion === 'custom' ? '−' : '+'}</span>
              </button>
              {openAccordion === 'custom' && (
                <form
                  onSubmit={handleSaveCustomization}
                  className="space-y-2.5 border-t border-slate-400/10 p-3 text-xs"
                >
                  <input
                    type="text"
                    maxLength={40}
                    value={labelInput}
                    onChange={(e) => setLabelInput(e.target.value)}
                    placeholder="Nome do terreno (máx. 40)"
                    className="w-full rounded-lg border border-slate-400/20 bg-slate-950 px-2.5 py-1.5 text-white outline-none focus:border-[#22D3EE]"
                  />
                  <textarea
                    rows={2}
                    maxLength={240}
                    value={descriptionInput}
                    onChange={(e) => setDescriptionInput(e.target.value)}
                    placeholder="Descrição curta (máx. 240)"
                    className="w-full resize-none rounded-lg border border-slate-400/20 bg-slate-950 px-2.5 py-1.5 text-white outline-none focus:border-[#22D3EE]"
                  />
                  <div className="flex flex-wrap items-center gap-1.5">
                    {COLOR_PALETTE.map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        onClick={() => setColorInput(hex)}
                        className={`h-4 w-4 rounded-full border ${
                          colorInput?.toLowerCase() === hex.toLowerCase()
                            ? 'scale-110 border-white ring-1 ring-[#22D3EE]'
                            : 'border-white/20'
                        }`}
                        style={{ backgroundColor: hex }}
                      />
                    ))}
                    <input
                      type="color"
                      value={colorInput ?? '#f59e0b'}
                      onChange={(e) => setColorInput(e.target.value)}
                      className="h-5 w-6 cursor-pointer rounded border border-slate-700 bg-transparent p-0"
                    />
                    <button
                      type="button"
                      onClick={() => setColorInput(null)}
                      className="ml-auto text-[10px] text-slate-400 underline"
                    >
                      Resetar
                    </button>
                  </div>
                  <button
                    type="submit"
                    disabled={isSavingCustomization}
                    className="w-full rounded-lg bg-[#22D3EE] px-3 py-1.5 font-semibold text-[#050816] hover:bg-cyan-300 disabled:opacity-60"
                  >
                    {isSavingCustomization ? 'Salvando...' : 'Salvar'}
                  </button>
                </form>
              )}
            </div>
          )}

          <div className="rounded-lg border border-slate-400/15 bg-slate-900/50">
            <button
              type="button"
              onClick={() =>
                setOpenAccordion((prev) =>
                  prev === 'history' ? null : 'history',
                )
              }
              className="flex w-full items-center justify-between px-3 py-2 text-xs font-medium text-slate-300"
            >
              <span>Histórico ({history.length})</span>
              <span>{openAccordion === 'history' ? '−' : '+'}</span>
            </button>
            {openAccordion === 'history' && (
              <div className="border-t border-slate-400/10 p-2.5 text-[11px]">
                {isLoadingHistory ? (
                  <p className="text-slate-500">Carregando...</p>
                ) : history.length === 0 ? (
                  <p className="text-slate-500">Sem transações registradas.</p>
                ) : (
                  <ul className="space-y-1.5">
                    {history.map((tx) => (
                      <li
                        key={tx.id}
                        className="rounded border border-slate-400/10 bg-slate-950/70 p-2"
                      >
                        <div className="flex justify-between">
                          <span className="font-medium text-sky-300">
                            {tx.type === 'SECONDARY_SALE'
                              ? 'Revenda'
                              : 'Primária'}
                          </span>
                          <span className="font-mono tabular-nums text-white">
                            {Number(tx.grossPrice).toFixed(3)} ETH
                          </span>
                        </div>
                        <p className="mt-0.5 truncate text-slate-400">
                          {tx.buyerName || shortenAddress(tx.buyerAddress)}
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </aside>
  );
}
