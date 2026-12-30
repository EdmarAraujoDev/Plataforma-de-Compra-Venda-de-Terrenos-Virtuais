import { useEffect, useState, type FormEvent } from 'react';
import { cellToLatLng, isPentagon } from 'h3-js';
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
    className: 'border-cyan-400/40 bg-cyan-500/15 text-cyan-200',
  },
  EPIC: {
    label: 'Épico',
    className: 'border-amber-400/40 bg-amber-500/15 text-amber-300',
  },
};

const COLOR_PALETTE = [
  '#c084fc',
  '#38bdf8',
  '#10b981',
  '#f59e0b',
  '#f43f5e',
  '#22d3ee',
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
  onPlotClaimed,
  onPlotUpdated,
  onMarketplaceChanged,
  onSecondaryPurchase,
}: PlotInspectorProps) {
  const { user, token, openAuthModal, updateBalance } = useBetaSession();

  const [copied, setCopied] = useState(false);
  const [isClaiming, setIsClaiming] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [isEditing, setIsEditing] = useState(false);
  const [labelInput, setLabelInput] = useState('');
  const [descriptionInput, setDescriptionInput] = useState('');
  const [colorInput, setColorInput] = useState<string | null>(null);
  const [isSavingCustomization, setIsSavingCustomization] = useState(false);

  const [listPriceInput, setListPriceInput] = useState('0.10');
  const [isListingBusy, setIsListingBusy] = useState(false);
  const [isConfirmingBuy, setIsConfirmingBuy] = useState(false);
  const [isBuyingListing, setIsBuyingListing] = useState(false);

  const [history, setHistory] = useState<PlotTransaction[]>([]);
  const [isLoadingHistory, setIsLoadingHistory] = useState(false);

  useEffect(() => {
    setCopied(false);
    setIsClaiming(false);
    setErrorMessage(null);
    setIsEditing(false);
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
  const pentagon = isPentagon(plot.h3Index);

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
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard indisponível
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
      setIsEditing(false);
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
    if (isLoading) return 'Sincronizando lote...';
    if (!isAvailable) return 'Terreno Ocupado';
    if (isOcean) return 'Área Oceânica';
    if (releasePhase > 1) return `Liberação na Fase ${releasePhase}`;
    if (isClaiming) return 'Registrando no PostGIS...';
    return `Comprar Terreno (${plot.price} ETH Beta)`;
  };

  const canBuyPrimary = isAvailable && !isLocked && !isLoading && !isClaiming;
  const rarityMeta = RARITY_STYLES[rarity];

  return (
    <aside
      aria-label="Inspetor de Lote"
      className="fixed bottom-0 left-0 right-0 z-20 flex max-h-[84vh] flex-col rounded-t-2xl border border-sky-500/25 bg-slate-950/90 p-5 shadow-2xl backdrop-blur-xl transition-all duration-200 md:bottom-auto md:left-auto md:right-5 md:top-16 md:max-h-[calc(100vh-5rem)] md:w-96 md:rounded-2xl"
    >
      <div className="flex items-start justify-between gap-3 border-b border-slate-800/80 pb-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-medium uppercase tracking-wider text-sky-400">
              {pentagon
                ? 'Setor Geodésico • Pentágono'
                : 'Setor Geodésico • Hexágono'}
            </span>
            {isOwner && (
              <span className="rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                Seu terreno
              </span>
            )}
            {activeListing && (
              <span className="rounded-full border border-emerald-400/50 bg-emerald-500/20 px-2 py-0.5 text-[10px] font-semibold text-emerald-200">
                À Venda
              </span>
            )}
          </div>
          <h2 className="mt-1 truncate text-base font-semibold text-white">
            {plot.label || 'Inspeção de Lote'}
          </h2>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Fechar painel"
          className="rounded-lg border border-slate-800 bg-slate-900/80 p-1.5 text-slate-400 transition hover:border-slate-700 hover:text-white"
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

      <div className="mt-4 space-y-3.5 overflow-y-auto pr-1 text-sm">
        {/* Badges de Bioma, Raridade e Fase */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center rounded-full border border-slate-700/80 bg-slate-900/90 px-2.5 py-0.5 text-xs font-medium text-slate-200">
            Bioma: {BIOME_LABELS[biome]}
          </span>

          {!isOcean && (
            <span
              className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${rarityMeta.className}`}
            >
              {rarityMeta.label}
            </span>
          )}

          <span
            className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${
              releasePhase === 1
                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                : 'border-slate-700 bg-slate-800/80 text-slate-400'
            }`}
          >
            {releasePhase === 1
              ? 'Fase 1 • Gênesis'
              : `Fase ${releasePhase} • Bloqueada`}
          </span>
        </div>

        {/* Descrição personalizada */}
        {plot.description && !isEditing && (
          <div className="rounded-xl border border-slate-800/80 bg-slate-900/60 p-3">
            <span className="block text-xs text-slate-400">Descrição</span>
            <p className="mt-1 text-xs leading-relaxed text-slate-200">
              {plot.description}
            </p>
          </div>
        )}

        {/* ID do Lote */}
        <div className="rounded-xl border border-slate-800/80 bg-slate-900/60 p-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-slate-400">ID do Lote (H3)</span>
            <button
              type="button"
              onClick={handleCopy}
              className="rounded-md border border-sky-500/30 bg-sky-500/10 px-2 py-0.5 text-[11px] font-medium text-sky-300 transition hover:bg-sky-500/20"
            >
              {copied ? 'Copiado!' : 'Copiar'}
            </button>
          </div>
          <p className="mt-1 break-all font-mono text-xs text-slate-100">
            {plot.h3Index}
          </p>
        </div>

        {/* Status e Preço */}
        <div className="grid grid-cols-2 gap-3">
          <div className="rounded-xl border border-slate-800/80 bg-slate-900/60 p-3">
            <span className="block text-xs text-slate-400">Status</span>
            <span
              className={`mt-1.5 inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ${
                isOcean
                  ? 'border border-blue-500/30 bg-blue-500/15 text-blue-300'
                  : activeListing
                    ? 'border border-emerald-400/40 bg-emerald-500/15 text-emerald-300'
                    : !isAvailable
                      ? 'border border-purple-500/30 bg-purple-500/15 text-purple-300'
                      : isLocked
                        ? 'border border-slate-600/40 bg-slate-700/30 text-slate-300'
                        : 'border border-emerald-500/30 bg-emerald-500/15 text-emerald-300'
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  isOcean
                    ? 'bg-blue-400'
                    : activeListing
                      ? 'bg-emerald-400'
                      : !isAvailable
                        ? 'bg-purple-400'
                        : isLocked
                          ? 'bg-slate-400'
                          : 'bg-emerald-400'
                }`}
              />
              {isOcean
                ? 'Oceano'
                : activeListing
                  ? 'À Venda'
                  : !isAvailable
                    ? 'Ocupado'
                    : isLocked
                      ? 'Bloqueado'
                      : 'Disponível'}
            </span>
          </div>

          <div className="rounded-xl border border-slate-800/80 bg-slate-900/60 p-3">
            <span className="block text-xs text-slate-400">
              {activeListing ? 'Preço de Revenda' : 'Preço Base'}
            </span>
            <p className="mt-1.5 font-mono text-sm font-semibold text-white">
              {isOcean
                ? '—'
                : `${Number(activeListing ? activeListing.price : plot.price).toFixed(2)} ETH`}
            </p>
          </div>
        </div>

        {/* Coordenadas Centrais */}
        <div className="rounded-xl border border-slate-800/80 bg-slate-900/60 p-3">
          <span className="block text-xs text-slate-400">
            Coordenadas Centrais
          </span>
          <div className="mt-1.5 flex items-center justify-between font-mono text-xs text-slate-200">
            <span>Lat: {lat.toFixed(4)}°</span>
            <span>Lng: {lng.toFixed(4)}°</span>
          </div>
        </div>

        {/* Proprietário */}
        <div className="rounded-xl border border-slate-800/80 bg-slate-900/60 p-3">
          <span className="block text-xs text-slate-400">Proprietário</span>
          {isOcean ? (
            <p className="mt-1 text-xs text-slate-300">
              Área oceânica não negociável
            </p>
          ) : plot.ownerAddress ? (
            <div className="mt-1 flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-white">
                {plot.ownerName || 'Explorador Beta'}
              </span>
              <span className="font-mono text-[11px] text-slate-400">
                {shortenAddress(plot.ownerAddress)}
              </span>
            </div>
          ) : (
            <p className="mt-1 text-xs text-slate-300">
              {isLocked
                ? `Aguardando Fase ${releasePhase}`
                : 'Disponível para aquisição'}
            </p>
          )}
        </div>

        {/* Dono: Anunciar no Mercado / Gerenciar Anúncio */}
        {isOwner && !activeListing && (
          <form
            onSubmit={handleCreateListing}
            className="rounded-xl border border-emerald-500/25 bg-slate-900/75 p-3 space-y-2.5"
          >
            <span className="block text-xs font-semibold text-emerald-300">
              Anunciar no Mercado
            </span>
            <div className="flex items-center gap-2">
              <input
                type="number"
                step="0.01"
                min="0.000001"
                max="10000"
                value={listPriceInput}
                onChange={(e) => setListPriceInput(e.target.value)}
                className="w-full rounded-lg border border-slate-800 bg-slate-950/90 px-2.5 py-1.5 font-mono text-xs text-white outline-none focus:border-emerald-500/60"
              />
              <span className="shrink-0 text-xs text-slate-400">ETH Beta</span>
            </div>
            {isValidListPrice && (
              <div className="flex items-center justify-between text-[11px] text-slate-400">
                <span>Taxa (5%): {estimatedFee.toFixed(4)}</span>
                <span className="text-emerald-300">
                  Líquido: {estimatedNet.toFixed(4)} ETH
                </span>
              </div>
            )}
            <button
              type="submit"
              disabled={!isValidListPrice || isListingBusy}
              className="w-full rounded-lg bg-emerald-500 px-3 py-2 text-xs font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-60"
            >
              {isListingBusy ? 'Publicando...' : 'Colocar à venda'}
            </button>
          </form>
        )}

        {isOwner && activeListing && (
          <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-3 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-emerald-200">
                À venda por {Number(activeListing.price).toFixed(2)} ETH Beta
              </span>
            </div>
            <button
              type="button"
              disabled={isListingBusy}
              onClick={() => void handleCancelListing()}
              className="w-full rounded-lg border border-rose-500/40 bg-rose-500/15 px-3 py-2 text-xs font-semibold text-rose-200 transition hover:bg-rose-500/25 disabled:opacity-60"
            >
              {isListingBusy ? 'Cancelando...' : 'Cancelar anúncio'}
            </button>
          </div>
        )}

        {/* Outro usuário: Comprar terreno à venda no mercado */}
        {!isOwner && activeListing && (
          <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-3 space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-emerald-200">
                Oferta no Mercado
              </span>
              <span className="font-mono font-semibold text-white">
                {Number(activeListing.price).toFixed(2)} ETH Beta
              </span>
            </div>
            <p className="text-[11px] text-slate-300">
              Vendedor:{' '}
              {activeListing.sellerName ||
                shortenAddress(activeListing.sellerAddress)}
            </p>
            {user && (
              <p className="text-[11px] text-slate-400">
                Seu saldo:{' '}
                <span className="font-mono text-emerald-300">
                  {Number(user.balance).toFixed(2)} ETH Beta
                </span>
              </p>
            )}

            {isConfirmingBuy ? (
              <div className="space-y-2 rounded-lg border border-emerald-400/30 bg-slate-950/80 p-2.5 text-[11px]">
                <p className="text-slate-200">
                  Confirmar compra por{' '}
                  <strong className="text-white">
                    {Number(activeListing.price).toFixed(2)} ETH Beta
                  </strong>
                  ? (Inclui taxa da plataforma de 5%).
                </p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={isBuyingListing}
                    onClick={handleBuySecondaryClick}
                    className="flex-1 rounded-lg bg-emerald-500 px-3 py-1.5 font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-60"
                  >
                    {isBuyingListing ? 'Processando...' : 'Confirmar'}
                  </button>
                  <button
                    type="button"
                    disabled={isBuyingListing}
                    onClick={() => setIsConfirmingBuy(false)}
                    className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-slate-300 hover:text-white"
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
                className="w-full rounded-lg bg-emerald-500 px-3 py-2 text-xs font-semibold text-slate-950 shadow-[0_0_16px_rgba(34,197,94,0.3)] transition hover:bg-emerald-400 disabled:opacity-60"
              >
                Comprar por {Number(activeListing.price).toFixed(2)} ETH Beta
              </button>
            )}
          </div>
        )}

        {/* Personalização (apenas para o dono) */}
        {isOwner && (
          <div className="rounded-xl border border-sky-500/25 bg-slate-900/75 p-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-sky-300">
                Personalização do Terreno
              </span>
              <button
                type="button"
                onClick={() => setIsEditing((prev) => !prev)}
                className="rounded-lg border border-slate-700 bg-slate-800/80 px-2.5 py-1 text-[11px] font-medium text-slate-200 transition hover:border-sky-500/40"
              >
                {isEditing ? 'Cancelar' : 'Personalizar'}
              </button>
            </div>

            {isEditing && (
              <form
                onSubmit={handleSaveCustomization}
                className="mt-3 space-y-3"
              >
                <div>
                  <label className="block text-[11px] text-slate-400">
                    Nome do terreno (máx. 40)
                  </label>
                  <input
                    type="text"
                    maxLength={40}
                    value={labelInput}
                    onChange={(e) => setLabelInput(e.target.value)}
                    placeholder="ex.: Cidadela Atlântica"
                    className="mt-1 w-full rounded-lg border border-slate-800 bg-slate-950/90 px-2.5 py-1.5 text-xs text-white outline-none focus:border-sky-500/60"
                  />
                </div>

                <div>
                  <label className="block text-[11px] text-slate-400">
                    Descrição curta (máx. 240)
                  </label>
                  <textarea
                    rows={2}
                    maxLength={240}
                    value={descriptionInput}
                    onChange={(e) => setDescriptionInput(e.target.value)}
                    placeholder="Descreva seu projeto ou ponto de interesse..."
                    className="mt-1 w-full resize-none rounded-lg border border-slate-800 bg-slate-950/90 px-2.5 py-1.5 text-xs text-white outline-none focus:border-sky-500/60"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] text-slate-400">
                      Cor no globo
                    </span>
                    <button
                      type="button"
                      onClick={() => setColorInput(null)}
                      className="text-[11px] text-slate-400 underline hover:text-slate-200"
                    >
                      Resetar cor
                    </button>
                  </div>

                  <div className="mt-1.5 flex flex-wrap items-center gap-2">
                    {COLOR_PALETTE.map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        onClick={() => setColorInput(hex)}
                        aria-label={`Cor ${hex}`}
                        className={`h-5 w-5 rounded-full border transition ${
                          colorInput?.toLowerCase() === hex.toLowerCase()
                            ? 'scale-110 border-white ring-2 ring-sky-400/60'
                            : 'border-white/20 hover:scale-105'
                        }`}
                        style={{ backgroundColor: hex }}
                      />
                    ))}

                    <input
                      type="color"
                      aria-label="Seletor de cor livre"
                      value={colorInput ?? '#c084fc'}
                      onChange={(e) => setColorInput(e.target.value)}
                      className="h-6 w-7 cursor-pointer rounded border border-slate-700 bg-transparent p-0"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={isSavingCustomization}
                  className="w-full rounded-lg bg-sky-500 px-3 py-2 text-xs font-semibold text-slate-950 transition hover:bg-sky-400 disabled:opacity-60"
                >
                  {isSavingCustomization ? 'Salvando...' : 'Salvar alterações'}
                </button>
              </form>
            )}
          </div>
        )}

        {/* Histórico do Lote */}
        <div className="rounded-xl border border-slate-800/80 bg-slate-900/60 p-3">
          <span className="block text-xs font-medium text-slate-300">
            Histórico de Transações
          </span>
          {isLoadingHistory ? (
            <p className="mt-1.5 text-[11px] text-slate-500">Carregando...</p>
          ) : history.length === 0 ? (
            <p className="mt-1.5 text-[11px] text-slate-500">
              Nenhuma transação registrada ainda.
            </p>
          ) : (
            <ul className="mt-2 space-y-2">
              {history.map((tx) => (
                <li
                  key={tx.id}
                  className="rounded-lg border border-slate-800/80 bg-slate-950/60 p-2 text-[11px]"
                >
                  <div className="flex items-center justify-between">
                    <span
                      className={`font-semibold ${
                        tx.type === 'SECONDARY_SALE'
                          ? 'text-emerald-300'
                          : 'text-sky-300'
                      }`}
                    >
                      {tx.type === 'SECONDARY_SALE'
                        ? 'Revenda'
                        : 'Aquisição Primária'}
                    </span>
                    <span className="font-mono text-white">
                      {Number(tx.grossPrice).toFixed(2)} ETH
                    </span>
                  </div>
                  <p className="mt-0.5 truncate text-slate-400">
                    {tx.sellerAddress
                      ? `${tx.sellerName || shortenAddress(tx.sellerAddress)} → `
                      : 'Gênesis → '}
                    <span className="text-slate-200">
                      {tx.buyerName || shortenAddress(tx.buyerAddress)}
                    </span>
                  </p>
                  <p className="mt-0.5 text-[10px] text-slate-500">
                    {new Date(tx.createdAt).toLocaleString('pt-BR')}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Mensagem de erro */}
        {errorMessage && (
          <div
            role="alert"
            className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-200"
          >
            {errorMessage}
          </div>
        )}
      </div>

      {/* Botão de compra primária (apenas se disponível) */}
      {isAvailable && (
        <div className="mt-5 border-t border-slate-800/80 pt-4">
          <button
            type="button"
            disabled={!canBuyPrimary}
            onClick={handleBuyPrimaryClick}
            className={`w-full rounded-xl px-4 py-2.5 text-sm font-semibold transition ${
              canBuyPrimary
                ? 'bg-sky-500 text-slate-950 shadow-[0_0_20px_rgba(14,165,233,0.35)] hover:bg-sky-400'
                : 'cursor-not-allowed border border-slate-800 bg-slate-900 text-slate-400'
            }`}
          >
            {getPrimaryButtonLabel()}
          </button>
        </div>
      )}
    </aside>
  );
}
