import { useState } from 'react';
import { useBetaSession } from '../contexts/BetaSessionContext';
import { ApiError } from '../services/plotsApi';

export interface BetaProfileButtonProps {
  myPlotsCount: number;
  listingsCount: number;
  isMyPlotsOpen: boolean;
  isMarketplaceOpen: boolean;
  onToggleMyPlots: () => void;
  onToggleMarketplace: () => void;
  onOpenEconomy: () => void;
  onNotify?: (message: string) => void;
}

function formatBalance(balance: string | undefined): string {
  const num = Number(balance ?? '0');
  if (Number.isNaN(num)) return '0.00';
  return num.toFixed(2);
}

export function BetaProfileButton({
  myPlotsCount,
  listingsCount,
  isMyPlotsOpen,
  isMarketplaceOpen,
  onToggleMyPlots,
  onToggleMarketplace,
  onOpenEconomy,
  onNotify,
}: BetaProfileButtonProps) {
  const { user, openAuthModal, signOut, requestFaucet } = useBetaSession();
  const [isRequestingFaucet, setIsRequestingFaucet] = useState(false);

  const handleFaucet = async () => {
    if (isRequestingFaucet) return;
    setIsRequestingFaucet(true);
    try {
      const updated = await requestFaucet();
      if (updated) {
        onNotify?.(
          `+1.00 ETH Beta creditado! Saldo atual: ${formatBalance(updated.balance)} ETH Beta.`,
        );
      }
    } catch (error) {
      if (error instanceof ApiError) {
        onNotify?.(error.message);
      } else {
        onNotify?.('Não foi possível creditar saldo Beta.');
      }
    } finally {
      setIsRequestingFaucet(false);
    }
  };

  if (!user) {
    return (
      <div className="fixed right-5 top-5 z-10 flex items-center gap-2">
        <button
          type="button"
          onClick={onOpenEconomy}
          className="rounded-xl border border-slate-700/80 bg-slate-950/80 px-3 py-2.5 text-xs font-semibold text-slate-200 shadow-lg backdrop-blur-md transition hover:border-sky-500/40"
        >
          Economia
        </button>

        <button
          type="button"
          onClick={onToggleMarketplace}
          className={`rounded-xl border px-3.5 py-2.5 text-xs font-semibold shadow-lg backdrop-blur-md transition ${
            isMarketplaceOpen
              ? 'border-emerald-400/50 bg-emerald-500/20 text-emerald-200'
              : 'border-slate-700/80 bg-slate-950/80 text-slate-200 hover:border-emerald-500/40'
          }`}
        >
          Mercado ({listingsCount})
        </button>

        <button
          type="button"
          onClick={() => openAuthModal()}
          className="inline-flex items-center gap-2 rounded-xl border border-sky-500/30 bg-slate-950/80 px-4 py-2.5 text-xs font-semibold text-sky-100 shadow-lg backdrop-blur-md transition hover:border-sky-400/60 hover:bg-slate-900"
        >
          <span className="h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.7)]" />
          Entrar no Beta
        </button>
      </div>
    );
  }

  return (
    <div className="fixed right-5 top-5 z-10 flex flex-wrap items-center justify-end gap-2 rounded-xl border border-sky-500/25 bg-slate-950/85 px-3 py-2 text-xs shadow-lg backdrop-blur-md">
      <div className="flex items-center gap-2 pr-1">
        <span className="h-2 w-2 rounded-full bg-emerald-400" />
        <span className="font-semibold text-white">{user.displayName}</span>
        <span className="rounded-md border border-emerald-500/25 bg-emerald-500/10 px-2 py-0.5 font-mono text-[11px] font-medium text-emerald-300">
          {formatBalance(user.balance)} ETH Beta
        </span>
        <button
          type="button"
          disabled={isRequestingFaucet}
          onClick={() => void handleFaucet()}
          title="Adicionar +1.00 ETH Beta para testes"
          className="rounded-md border border-sky-500/30 bg-sky-500/10 px-1.5 py-0.5 text-[10px] font-semibold text-sky-300 transition hover:bg-sky-500/20 disabled:opacity-50"
        >
          {isRequestingFaucet ? '...' : '+1 Beta'}
        </button>
      </div>

      <button
        type="button"
        onClick={onOpenEconomy}
        className="rounded-lg border border-slate-700/80 bg-slate-900/90 px-2.5 py-1 font-medium text-slate-200 transition hover:border-sky-500/40 hover:text-sky-200"
      >
        Economia
      </button>

      <button
        type="button"
        onClick={onToggleMarketplace}
        className={`rounded-lg border px-2.5 py-1 font-medium transition ${
          isMarketplaceOpen
            ? 'border-emerald-400/50 bg-emerald-500/20 text-emerald-200'
            : 'border-slate-700/80 bg-slate-900/90 text-slate-200 hover:border-emerald-500/40 hover:text-emerald-200'
        }`}
      >
        Mercado ({listingsCount})
      </button>

      <button
        type="button"
        onClick={onToggleMyPlots}
        className={`rounded-lg border px-2.5 py-1 font-medium transition ${
          isMyPlotsOpen
            ? 'border-sky-400/50 bg-sky-500/20 text-sky-200'
            : 'border-slate-700/80 bg-slate-900/90 text-slate-200 hover:border-sky-500/40 hover:text-sky-200'
        }`}
      >
        Meus Terrenos ({myPlotsCount})
      </button>

      <button
        type="button"
        onClick={signOut}
        className="rounded-lg border border-slate-800 bg-slate-900/90 px-2 py-1 text-slate-400 transition hover:border-slate-700 hover:text-white"
      >
        Sair
      </button>
    </div>
  );
}
