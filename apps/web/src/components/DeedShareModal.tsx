import { useState } from 'react';
import { cellToLatLng } from 'h3-js';
import {
  formatRawCurrencyAmount,
  resolvePlotLocationName,
  type LandPlot,
  type LandRarity,
  type PlotTransaction,
} from '@virtual-planet/shared';
import { useCurrency } from '../contexts/CurrencyContext';
import { renderDeedToPngBlob, type DeedExportData } from '../utils/deedCanvas';

interface DeedShareModalProps {
  plot: LandPlot | null;
  transaction?: PlotTransaction | null;
  isOpen: boolean;
  onClose: () => void;
  onCustomizePlot?: () => void;
  onNotify?: (message: string) => void;
}

const RARITY_BADGE_CLASSES: Record<LandRarity, string> = {
  COMMON: 'border-sky-400/40 bg-sky-500/15 text-sky-300',
  RARE: 'border-amber-400/40 bg-amber-500/15 text-amber-300',
  EPIC: 'border-fuchsia-400/40 bg-fuchsia-500/15 text-fuchsia-300',
};

export function DeedShareModal({
  plot,
  transaction,
  isOpen,
  onClose,
  onCustomizePlot,
  onNotify,
}: DeedShareModalProps) {
  const { formatPrice } = useCurrency();
  const [isExporting, setIsExporting] = useState(false);

  if (!isOpen || !plot) return null;

  const [lat, lng] = cellToLatLng(plot.h3Index);
  const locationName = resolvePlotLocationName(lat, lng, plot.h3Index);
  const rarity: LandRarity = plot.rarity ?? 'COMMON';
  const ownerName =
    plot.ownerName ||
    (plot.ownerAddress
      ? `${plot.ownerAddress.slice(0, 6)}...${plot.ownerAddress.slice(-4)}`
      : 'Fundador Beta');

  const paidDisplay =
    transaction?.paidAmount && transaction?.paidCurrency
      ? formatRawCurrencyAmount(transaction.paidAmount, transaction.paidCurrency)
      : formatPrice(transaction?.grossPrice ?? plot.price);

  const anchorUsdDisplay = `$${Number(
    transaction?.grossPrice ?? plot.price,
  ).toFixed(2)} USD`;

  const registeredAt = new Date(
    transaction?.createdAt ?? plot.updatedAt ?? Date.now(),
  ).toLocaleString('pt-BR');

  const deedData: DeedExportData = {
    h3Index: plot.h3Index,
    locationName,
    customLabel: plot.label,
    rarity,
    lat,
    lng,
    ownerName,
    paidDisplay,
    anchorUsdDisplay,
    registeredAt,
  };

  const plotShareUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/?plot=${plot.h3Index}`
      : `/?plot=${plot.h3Index}`;

  const handleDownloadPng = async () => {
    if (isExporting) return;
    setIsExporting(true);
    try {
      const blob = await renderDeedToPngBlob(deedData);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `escritura-${plot.h3Index}.png`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      onNotify?.('Escritura PNG baixada!');
    } catch {
      onNotify?.('Não foi possível gerar a imagem PNG.');
    } finally {
      setIsExporting(false);
    }
  };

  const handleShare = async () => {
    const shareText = `Acabei de garantir o território ${plot.label || locationName} (${plot.h3Index}) na Fase 1 — Gênesis do Planeta Virtual!`;
    try {
      if (typeof navigator !== 'undefined' && navigator.share) {
        const blob = await renderDeedToPngBlob(deedData);
        const file = new File([blob], `escritura-${plot.h3Index}.png`, {
          type: 'image/png',
        });
        if (navigator.canShare && navigator.canShare({ files: [file] })) {
          await navigator.share({
            title: 'Escritura Digital — Planeta Virtual',
            text: shareText,
            url: plotShareUrl,
            files: [file],
          });
          return;
        }
        await navigator.share({
          title: 'Escritura Digital — Planeta Virtual',
          text: shareText,
          url: plotShareUrl,
        });
        return;
      }
    } catch {
      // Fallback para clipboard abaixo
    }

    try {
      await navigator.clipboard.writeText(`${shareText} ${plotShareUrl}`);
      onNotify?.('Texto e link da escritura copiados!');
    } catch {
      onNotify?.('Não foi possível compartilhar.');
    }
  };

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(plotShareUrl);
      onNotify?.('Link do terreno copiado!');
    } catch {
      onNotify?.('Não foi possível copiar o link.');
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Escritura Digital — Fase 1 Gênesis"
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/80 md:items-center md:p-4"
    >
      <div className="max-h-[90vh] w-full overflow-y-auto rounded-t-2xl border border-[#22D3EE]/35 bg-[#050816] p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] text-slate-100 shadow-2xl md:max-w-lg md:rounded-2xl">
        {/* Cartão Colecionável */}
        <div className="rounded-2xl border border-[#22D3EE]/35 bg-[radial-gradient(ellipse_at_top,rgba(34,211,238,0.16)_0%,rgba(11,17,32,0.96)_65%)] p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="rounded-full border border-[#22D3EE]/40 bg-[#22D3EE]/15 px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-[#22D3EE]">
              FUNDADOR · FASE 1 GÊNESIS
            </span>
            <span
              className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${RARITY_BADGE_CLASSES[rarity]}`}
            >
              {rarity}
            </span>
          </div>

          {/* Ilustração vetorial do hexágono com anéis orbitais */}
          <div className="my-4 flex justify-center">
            <svg viewBox="0 0 220 120" className="h-24 w-44">
              <ellipse
                cx="110"
                cy="60"
                rx="94"
                ry="34"
                transform="rotate(-12 110 60)"
                fill="none"
                stroke="rgba(34,211,238,0.28)"
                strokeWidth="1.5"
              />
              <ellipse
                cx="110"
                cy="60"
                rx="78"
                ry="28"
                transform="rotate(14 110 60)"
                fill="none"
                stroke="rgba(245,158,11,0.35)"
                strokeWidth="1.2"
              />
              <polygon
                points="110,16 148,38 148,82 110,104 72,82 72,38"
                fill="rgba(34,211,238,0.18)"
                stroke="#22D3EE"
                strokeWidth="2.5"
              />
              <polygon
                points="110,30 136,45 136,75 110,90 84,75 84,45"
                fill="none"
                stroke="rgba(245,158,11,0.75)"
                strokeWidth="1.5"
              />
            </svg>
          </div>

          <div className="text-center">
            <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
              Escritura Digital — Fase 1 Gênesis
            </p>
            <h2 className="mt-1 text-lg font-extrabold text-white">
              {plot.label || locationName}
            </h2>
            {plot.label && (
              <p className="text-xs font-medium text-[#22D3EE]">
                {locationName}
              </p>
            )}
          </div>

          <div className="mt-4 space-y-2 rounded-xl border border-slate-800 bg-slate-950/80 p-3.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-400">Código H3</span>
              <span className="font-mono font-semibold text-cyan-300">
                {plot.h3Index}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-400">Coordenadas</span>
              <span className="font-mono tabular-nums text-slate-200">
                {lat.toFixed(4)}, {lng.toFixed(4)}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-400">Proprietário</span>
              <span className="font-semibold text-white">{ownerName}</span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-400">Valor</span>
              <span className="font-mono font-semibold tabular-nums text-emerald-300">
                {paidDisplay} ({anchorUsdDisplay})
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-400">Registro</span>
              <span className="font-mono text-[11px] text-slate-300">
                {registeredAt}
              </span>
            </div>
          </div>
        </div>

        {/* Ações */}
        <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
          <button
            type="button"
            disabled={isExporting}
            onClick={() => void handleDownloadPng()}
            className="min-h-[42px] rounded-xl bg-[#22D3EE] px-4 py-2.5 text-xs font-bold text-[#050816] transition hover:bg-cyan-300 disabled:opacity-60"
          >
            {isExporting ? 'Gerando PNG...' : 'Baixar Escritura (PNG)'}
          </button>
          <button
            type="button"
            onClick={() => void handleShare()}
            className="min-h-[42px] rounded-xl border border-emerald-400/40 bg-emerald-500/15 px-4 py-2.5 text-xs font-bold text-emerald-200 transition hover:bg-emerald-500/25"
          >
            Compartilhar
          </button>
          <button
            type="button"
            onClick={() => void handleCopyLink()}
            className="min-h-[40px] rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-medium text-slate-200 transition hover:border-cyan-400/50"
          >
            Copiar Link do Terreno
          </button>
          {onCustomizePlot ? (
            <button
              type="button"
              onClick={() => {
                onClose();
                onCustomizePlot();
              }}
              className="min-h-[40px] rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-medium text-cyan-300 transition hover:border-cyan-400/50"
            >
              Personalizar meu terreno
            </button>
          ) : null}
        </div>

        <button
          type="button"
          onClick={onClose}
          className="mt-2.5 min-h-[40px] w-full rounded-xl border border-slate-800 py-2 text-xs font-medium text-slate-400 transition hover:bg-slate-900 hover:text-white"
        >
          Continuar no globo
        </button>
      </div>
    </div>
  );
}
