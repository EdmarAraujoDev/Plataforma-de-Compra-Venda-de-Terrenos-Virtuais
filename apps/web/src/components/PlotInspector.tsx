import { useEffect, useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { cellToLatLng } from 'h3-js';
import {
  CURRENCY_META,
  getAccessibleRarityDescription,
  PLATFORM_FEE_BPS,
  resolvePlotLocationName,
  type LandBiome,
  type LandPlot,
  type LandRarity,
  type NeighborCellStatus,
  type PlotNeighborhoodAnalytics,
  type PlotTransaction,
  type ReleasePhase,
} from '@virtual-planet/shared';
import { useBetaSession } from '../contexts/BetaSessionContext';
import { useCurrency } from '../contexts/CurrencyContext';
import { useExperienceMode } from '../contexts/ExperienceModeContext';
import {
  ApiError,
  buyListing,
  cancelListing,
  claimBetaPlot,
  createListing,
  fetchPlotAnalytics,
  fetchPlotHistory,
  updatePlotCustomization,
} from '../services/plotsApi';

export interface PlotInspectorProps {
  plot: LandPlot | null;
  isLoading?: boolean;
  connectedCount?: number;
  onClose: () => void;
  onGlobalView?: () => void;
  onNotify?: (message: string) => void;
  onOpenCheckout: () => void;
  onOpenGuide?: (tab?: 'value' | 'areas' | 'choose' | 'how') => void;
  onExpandTerritory?: (h3Index: string) => void;
  onOpenDeed?: () => void;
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

const NEIGHBOR_COLORS: Record<NeighborCellStatus['status'], string> = {
  AVAILABLE: '#1e293b',
  SOLD: '#f59e0b',
  LISTED: '#10b981',
  OCEAN: '#0c4a6e',
};

function NeighborRadarSvg({
  neighbors,
}: {
  neighbors: NeighborCellStatus[];
}) {
  const cx = 56;
  const cy = 52;
  const hexRadius = 12;
  const ringDist = 23;

  const hexPoints = (x: number, y: number, r: number) => {
    const pts: string[] = [];
    for (let i = 0; i < 6; i++) {
      const angle = (Math.PI / 3) * i - Math.PI / 6;
      pts.push(
        `${(x + r * Math.cos(angle)).toFixed(1)},${(y + r * Math.sin(angle)).toFixed(1)}`,
      );
    }
    return pts.join(' ');
  };

  return (
    <svg viewBox="0 0 112 104" className="h-[88px] w-[96px] shrink-0">
      {neighbors.slice(0, 6).map((n, idx) => {
        const angle = (Math.PI / 3) * idx - Math.PI / 2;
        const nx = cx + ringDist * Math.cos(angle);
        const ny = cy + ringDist * Math.sin(angle);
        return (
          <polygon
            key={n.h3Index}
            points={hexPoints(nx, ny, hexRadius)}
            fill={NEIGHBOR_COLORS[n.status]}
            fillOpacity={0.85}
            stroke="#475569"
            strokeWidth="1"
          >
            <title>{`${n.h3Index}: ${n.status}`}</title>
          </polygon>
        );
      })}
      <polygon
        points={hexPoints(cx, cy, hexRadius)}
        fill="#22D3EE"
        fillOpacity={0.35}
        stroke="#22D3EE"
        strokeWidth="1.8"
      />
    </svg>
  );
}

function PriceSparklineSvg({
  points,
}: {
  points: PlotNeighborhoodAnalytics['recentPricePoints'];
}) {
  if (points.length < 2) {
    return (
      <p className="text-[10px] text-slate-500">
        Histórico de preços insuficiente para curva.
      </p>
    );
  }
  const w = 236;
  const h = 36;
  const pad = 4;
  const vals = points.map((p) => Number(p.price));
  const min = Math.min(...vals);
  const max = Math.max(...vals);
  const range = max - min || 0.005;

  const d = points
    .map((p, i) => {
      const x = pad + (i / (points.length - 1)) * (w - pad * 2);
      const y =
        pad + (h - pad * 2) - ((Number(p.price) - min) / range) * (h - pad * 2);
      return `${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
    })
    .join(' ');

  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="h-9 w-full">
      <path
        d={d}
        fill="none"
        stroke="#22D3EE"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function PlotInspector({
  plot,
  isLoading = false,
  connectedCount = 0,
  onClose,
  onGlobalView,
  onNotify,
  onOpenCheckout,
  onOpenGuide,
  onExpandTerritory,
  onOpenDeed,
  onPlotClaimed,
  onPlotUpdated,
  onMarketplaceChanged,
  onSecondaryPurchase,
}: PlotInspectorProps) {
  const { user, token, openAuthModal, updateBalance } = useBetaSession();
  const { isPro } = useExperienceMode();
  const { currency, convertUsd, toUsd, formatPrice, formatWithAnchor } =
    useCurrency();

  const [copied, setCopied] = useState(false);
  const [showTechDetails, setShowTechDetails] = useState(false);
  const [isClaiming, setIsClaiming] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [openAccordion, setOpenAccordion] = useState<
    'custom' | 'market' | 'history' | null
  >(null);

  const [labelInput, setLabelInput] = useState('');
  const [descriptionInput, setDescriptionInput] = useState('');
  const [colorInput, setColorInput] = useState<string | null>(null);
  const [isSavingCustomization, setIsSavingCustomization] = useState(false);

  const [listPriceInput, setListPriceInput] = useState('50');
  const [isListingBusy, setIsListingBusy] = useState(false);
  const [isConfirmingBuy, setIsConfirmingBuy] = useState(false);
  const [isBuyingListing, setIsBuyingListing] = useState(false);

  const [history, setHistory] = useState<PlotTransaction[]>([]);
  const [isLoadingHistory, setIsLoadingHistory] = useState(false);

  useEffect(() => {
    setCopied(false);
    setShowTechDetails(false);
    setIsClaiming(false);
    setErrorMessage(null);
    setOpenAccordion(null);
    setIsListingBusy(false);
    setIsConfirmingBuy(false);
    setIsBuyingListing(false);
    setLabelInput(plot?.label ?? '');
    setDescriptionInput(plot?.description ?? '');
    setColorInput(plot?.customColor ?? null);
    if (plot?.price) {
      const converted = convertUsd(plot.price);
      const decimals = CURRENCY_META[currency].decimals;
      setListPriceInput(converted.toFixed(decimals));
    }
  }, [plot?.h3Index, plot?.label, plot?.description, plot?.customColor, plot?.price, currency, convertUsd]);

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

  const analyticsQuery = useQuery({
    queryKey: ['plot-analytics', plot?.h3Index],
    queryFn: () => fetchPlotAnalytics(plot!.h3Index),
    enabled: Boolean(plot && isPro && plot.biome !== 'OCEAN'),
    staleTime: 15_000,
  });

  if (!plot) return null;

  const isAvailable =
    plot.status === 'AVAILABLE' || plot.status === 'available';
  const biome: LandBiome = plot.biome ?? 'PLAINS';
  const rarity: LandRarity = plot.rarity ?? 'COMMON';
  const releasePhase: ReleasePhase = plot.releasePhase ?? 1;
  const isOcean = biome === 'OCEAN';
  const isLocked = Boolean(plot.locked) || isOcean || releasePhase > 1;
  const [lat, lng] = cellToLatLng(plot.h3Index);
  const locationName = resolvePlotLocationName(lat, lng, plot.h3Index);
  const accessibleDesc = getAccessibleRarityDescription(rarity, biome);
  const isOwner = Boolean(
    user &&
      plot.ownerAddress &&
      plot.ownerAddress.toLowerCase() === user.walletAddress.toLowerCase(),
  );
  const activeListing = plot.listing ?? null;

  const feePercent = PLATFORM_FEE_BPS / 100;
  const feeRatio = PLATFORM_FEE_BPS / 10_000;
  const parsedListPrice = Number(listPriceInput);
  const usdEquivalentForListing = toUsd(parsedListPrice, currency);
  const isValidListPrice =
    !Number.isNaN(parsedListPrice) &&
    parsedListPrice > 0 &&
    usdEquivalentForListing > 0 &&
    usdEquivalentForListing <= 100000;
  const estimatedFeeUsd = isValidListPrice
    ? usdEquivalentForListing * feeRatio
    : 0;
  const estimatedNetUsd = isValidListPrice
    ? usdEquivalentForListing - estimatedFeeUsd
    : 0;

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
      openAuthModal(() => {
        onOpenCheckout();
      });
      return;
    }

    onOpenCheckout();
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
        usdEquivalentForListing.toFixed(6),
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
      openAuthModal(() => {
        onOpenCheckout();
      });
      return;
    }

    onOpenCheckout();
  };

  const getPrimaryButtonLabel = () => {
    if (isLoading) return 'Sincronizando...';
    if (!isAvailable) return 'Terreno Ocupado';
    if (isOcean) return 'Área Oceânica';
    if (releasePhase > 1) return `Liberação na Fase ${releasePhase}`;
    if (isClaiming) return 'Registrando...';
    return isPro ? 'Comprar Terreno' : 'Garantir este Terreno';
  };

  const canBuyPrimary = isAvailable && !isLocked && !isLoading && !isClaiming;
  const rarityMeta = RARITY_STYLES[rarity];
  const anchorPriceStr = activeListing ? activeListing.price : plot.price;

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
        {/* 2. Identidade humana da região + h3Index (completo no Pro ou sob toggle no Explorar) */}
        <h3 className="text-base font-bold leading-snug text-white">
          {plot.label || locationName}
        </h3>
        {plot.label && (
          <p className="mt-0.5 text-[11px] text-slate-400">{locationName}</p>
        )}

        {!isPro && (
          <p className="mt-1 text-xs text-slate-300">{accessibleDesc}</p>
        )}

        {isPro || showTechDetails ? (
          <div className="mt-2 rounded-lg border border-slate-800 bg-slate-900/60 px-2.5 py-2">
            <div className="flex items-center justify-between gap-2">
              <p className="truncate font-mono text-xs font-semibold tabular-nums text-cyan-300">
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
                    className="h-3.5 w-3.5"
                  >
                    <path d="M7 3.5A1.5 1.5 0 0 1 8.5 2h3.879a1.5 1.5 0 0 1 1.06.44l3.122 3.12A1.5 1.5 0 0 1 17 6.622V12.5a1.5 1.5 0 0 1-1.5 1.5h-1v-3.379a3 3 0 0 0-.879-2.121L10.5 5.379A3 3 0 0 0 8.379 4.5H7v-1Z" />
                    <path d="M4.5 6A1.5 1.5 0 0 0 3 7.5v9A1.5 1.5 0 0 0 4.5 18h7a1.5 1.5 0 0 0 1.5-1.5v-5.879a1.5 1.5 0 0 0-.44-1.06L9.44 6.439A1.5 1.5 0 0 0 8.378 6H4.5Z" />
                  </svg>
                )}
              </button>
            </div>
            <p className="mt-0.5 font-mono text-[11px] tabular-nums text-slate-400">
              Lat: {lat.toFixed(4)}, Lng: {lng.toFixed(4)} · Res 5
            </p>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setShowTechDetails(true)}
            className="mt-1.5 text-[11px] font-medium text-slate-400 underline decoration-slate-600 underline-offset-2 hover:text-cyan-300"
          >
            Ver detalhes técnicos
          </button>
        )}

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
          {connectedCount >= 2 && (
            <span className="rounded-md border border-amber-400/40 bg-amber-500/15 px-2 py-0.5 text-[11px] font-semibold text-amber-300">
              Bloco conectado · {connectedCount} terrenos
            </span>
          )}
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
              ? 'Área Oceânica'
              : activeListing
                ? isPro
                  ? 'À venda'
                  : `À venda por ${activeListing.sellerName || shortenAddress(activeListing.sellerAddress)}`
                : !isAvailable
                  ? isOwner
                    ? 'Seu terreno'
                    : isPro
                      ? 'Ocupado'
                      : 'Já possui dono'
                  : isLocked
                    ? `Aguardando Fase ${releasePhase}`
                    : isPro
                      ? 'Disponível'
                      : 'Disponível para você'}
          </span>
        </div>

        {/* 7. Preço grande em destaque */}
        <div className="mt-3">
          <div className="flex items-center justify-between gap-2">
            <p className="font-mono text-2xl font-bold tabular-nums text-white">
              {isOcean ? '—' : formatPrice(anchorPriceStr)}
            </p>
            {(isAvailable || Boolean(activeListing)) && !isLocked && onOpenGuide && (
              <button
                type="button"
                onClick={() => onOpenGuide('choose')}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-cyan-300 underline decoration-cyan-500/40 underline-offset-2 hover:text-cyan-200"
              >
                <span>Como escolher?</span>
              </button>
            )}
          </div>
          {!isOcean && isPro && currency !== 'USD' && (
            <p className="mt-0.5 font-mono text-[11px] tabular-nums text-slate-400">
              Âncora: {formatWithAnchor(anchorPriceStr)}
            </p>
          )}
        </div>

        {/* 8. Botão CTA largo em ciano #22D3EE com texto #050816 bold */}
        <div className="mt-3.5">
          {isAvailable && !isPro && !isLocked && (
            <p className="mb-2 text-[11px] text-slate-400">
              Inclui taxa da plataforma de {(PLATFORM_FEE_BPS / 100).toFixed(0)}% · Registro imediato na sua conta Beta
            </p>
          )}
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
            <button
              type="button"
              disabled={isBuyingListing}
              onClick={handleBuySecondaryClick}
              className="w-full rounded-xl bg-[#22D3EE] px-4 py-2.5 text-sm font-bold text-[#050816] transition hover:bg-cyan-300 disabled:opacity-60"
            >
              Comprar por {formatPrice(activeListing.price)}
            </button>
          ) : isOwner && activeListing ? (
            <button
              type="button"
              disabled={isListingBusy}
              onClick={() => void handleCancelListing()}
              className="w-full rounded-xl border border-rose-500/40 bg-rose-500/15 px-4 py-2.5 text-xs font-semibold text-rose-200 transition hover:bg-rose-500/25 disabled:opacity-60"
            >
              {isListingBusy
                ? 'Cancelando...'
                : `Cancelar anúncio (${formatPrice(activeListing.price)})`}
            </button>
          ) : null}

          {isOwner && (
            <div className="mt-2 grid grid-cols-2 gap-1.5">
              {onExpandTerritory && (
                <button
                  type="button"
                  onClick={() => onExpandTerritory(plot.h3Index)}
                  className="min-h-[34px] rounded-lg border border-amber-400/35 bg-amber-500/10 px-2.5 py-1.5 text-[11px] font-semibold text-amber-200 transition hover:bg-amber-500/20"
                >
                  Expandir território
                </button>
              )}
              {onOpenDeed && (
                <button
                  type="button"
                  onClick={onOpenDeed}
                  className="min-h-[34px] rounded-lg border border-cyan-400/35 bg-cyan-500/10 px-2.5 py-1.5 text-[11px] font-semibold text-cyan-200 transition hover:bg-cyan-500/20"
                >
                  Ver Escritura
                </button>
              )}
            </div>
          )}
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

        {/* 9b. Bloco Análise Estratégica do Lote (Modo Pro) */}
        {isPro && !isOcean && (
          <div className="mt-3.5 rounded-xl border border-cyan-500/20 bg-slate-950/65 p-3">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-cyan-300">
                Análise Estratégica
              </span>
              {analyticsQuery.data && (
                <span
                  title="Índice factual calculado com base na ocupação de vizinhos, escassez do setor e raridade."
                  className="rounded-md border border-cyan-500/30 bg-cyan-500/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold tabular-nums text-cyan-200"
                >
                  Ocupação {analyticsQuery.data.occupationScore}/100
                </span>
              )}
            </div>

            {analyticsQuery.isLoading ? (
              <p className="mt-2 text-[11px] text-slate-400">
                Calculando vizinhança e piso...
              </p>
            ) : analyticsQuery.data ? (
              <div className="mt-2.5 space-y-2.5">
                <div className="flex items-center gap-2.5">
                  <NeighborRadarSvg neighbors={analyticsQuery.data.ring1Neighbors} />
                  <div className="min-w-0 flex-1 space-y-1 text-[11px]">
                    <p className="font-medium text-slate-200">
                      {analyticsQuery.data.ring1Sold}/{analyticsQuery.data.ring1Total} vizinhos ocupados
                    </p>
                    <p className="text-[10px] text-slate-400">
                      {analyticsQuery.data.ring2Sold}/{analyticsQuery.data.ring2Total} no entorno (anel 2)
                    </p>
                    <p className="text-[10px] text-slate-400">
                      Setor: {analyticsQuery.data.sectorOccupationPercent.toFixed(1)}% ocupado
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-1.5 text-[10px]">
                  <div className="rounded-lg border border-slate-800 bg-slate-900/70 px-2 py-1.5">
                    <span className="text-slate-400">Piso ({rarityMeta.label})</span>
                    <p className="font-mono font-semibold tabular-nums text-emerald-300">
                      {analyticsQuery.data.rarityFloorPrice
                        ? formatPrice(analyticsQuery.data.rarityFloorPrice)
                        : 'Sem ofertas'}
                    </p>
                  </div>
                  <div className="rounded-lg border border-slate-800 bg-slate-900/70 px-2 py-1.5">
                    <span className="text-slate-400">Spread vs piso</span>
                    <p
                      className={`font-mono font-semibold tabular-nums ${
                        analyticsQuery.data.spreadVsFloorPercent !== null &&
                        analyticsQuery.data.spreadVsFloorPercent <= 0
                          ? 'text-emerald-400'
                          : 'text-slate-200'
                      }`}
                    >
                      {analyticsQuery.data.spreadVsFloorPercent !== null
                        ? `${analyticsQuery.data.spreadVsFloorPercent > 0 ? '+' : ''}${analyticsQuery.data.spreadVsFloorPercent.toFixed(1)}%`
                        : '—'}
                    </p>
                  </div>
                </div>

                <div>
                  <p className="mb-1 text-[10px] text-slate-400">
                    Histórico recente ({rarityMeta.label} / setor)
                  </p>
                  <PriceSparklineSvg
                    points={analyticsQuery.data.recentPricePoints}
                  />
                </div>
              </div>
            ) : null}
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
                      step={currency === 'ETH' ? '0.0001' : '1'}
                      min="0.000001"
                      max="1000000"
                      value={listPriceInput}
                      onChange={(e) => setListPriceInput(e.target.value)}
                      className="w-full rounded-lg border border-slate-400/20 bg-slate-950 px-2.5 py-1.5 font-mono tabular-nums text-white outline-none focus:border-[#22D3EE]"
                    />
                    <span className="shrink-0 font-mono text-slate-400">
                      {currency}
                    </span>
                  </div>
                  {isValidListPrice && (
                    <div className="space-y-0.5 font-mono text-[10px] tabular-nums text-slate-400">
                      {currency !== 'USD' && (
                        <p>
                          Âncora salva: ≈ ${usdEquivalentForListing.toFixed(2)} USD
                        </p>
                      )}
                      <p>
                        Líquido ({100 - feePercent}%): {formatPrice(estimatedNetUsd)}
                      </p>
                    </div>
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
                            {formatPrice(tx.grossPrice)}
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
