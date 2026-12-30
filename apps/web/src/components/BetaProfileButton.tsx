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
          `+1.00 ETH Beta creditado! Saldo atual: ${formatBalance(updated.balance)} ETH`,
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

  return (
    <div className="fixed right-4 top-4 z-10 flex items-center gap-1 rounded-xl border border-slate-400/20 bg-[#0b1120]/[0.88] px-2 py-1.5 text-xs shadow-sm">
      <button
        type="button"
        onClick={onToggleMarketplace}
        className={`rounded-lg px-2.5 py-1 font-medium transition ${
          isMarketplaceOpen
            ? 'bg-emerald-500/20 text-emerald-300'
            : 'text-slate-300 hover:bg-slate-800/60 hover:text-white'
        }`}
      >
        Mercado
        <span className="ml-1 font-mono text-[10px] tabular-nums text-slate-400">
          ({listingsCount})
        </span>
      </button>

      {user && (
        <button
          type="button"
          onClick={onToggleMyPlots}
          className={`rounded-lg px-2.5 py-1 font-medium transition ${
            isMyPlotsOpen
              ? 'bg-[#22D3EE]/20 text-[#22D3EE]'
              : 'text-slate-300 hover:bg-slate-800/60 hover:text-white'
          }`}
        >
          Meus Terrenos
          <span className="ml-1 font-mono text-[10px] tabular-nums text-slate-400">
            ({myPlotsCount})
          </span>
        </button>
      )}

      <button
        type="button"
        onClick={onOpenEconomy}
        className="rounded-lg px-2.5 py-1 font-medium text-slate-300 transition hover:bg-slate-800/60 hover:text-white"
      >
        Economia
      </button>

      <span className="mx-1 h-4 w-px bg-slate-400/20" />

      {!user ? (
        <button
          type="button"
          onClick={() => openAuthModal()}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#22D3EE] px-3 py-1 font-semibold text-[#050816] transition hover:bg-cyan-300"
        >
          Entrar no Beta
        </button>
      ) : (
        <div className="flex items-center gap-1.5">
          {/* Pílula interna de carteira + saldo */}
          <div className="flex items-center gap-1.5 rounded-lg border border-slate-400/20 bg-slate-900/90 px-2 py-1">
            <svg
              xmlns="http://www.w3.org/2000/svg"
              viewBox="0 0 20 20"
              fill="currentColor"
              className="h-3.5 w-3.5 text-[#22D3EE]"
            >
              <path d="M2.5 5A2.5 2.5 0 0 1 5 2.5h10A2.5 2.5 0 0 1 17.5 5v2.05A2.5 2.5 0 0 1 19 9.33v1.34a2.5 2.5 0 0 1-1.5 2.28V15A2.5 2.5 0 0 1 15 17.5H5A2.5 2.5 0 0 1 2.5 15V5Zm12 3.5a1.5 1.5 0 1 0 0 3h3v-3h-3Z" />
            </svg>
            <span className="font-mono font-semibold tabular-nums text-white">
              {formatBalance(user.balance)} ETH
            </span>
            <button
              type="button"
              disabled={isRequestingFaucet}
              onClick={() => void handleFaucet()}
              title="Adicionar +1.00 ETH Beta"
              className="rounded border border-[#22D3EE]/30 bg-[#22D3EE]/10 px-1 py-0.2 font-mono text-[10px] font-semibold text-[#22D3EE] transition hover:bg-[#22D3EE]/20 disabled:opacity-50"
            >
              {isRequestingFaucet ? '..' : '+1'}
            </button>
          </div>

          <span className="hidden max-w-[110px] truncate px-1 font-medium text-slate-200 sm:inline">
            {user.displayName} (Beta)
          </span>

          <button
            type="button"
            onClick={signOut}
            title="Sair da sessão Beta"
            className="rounded-lg px-2 py-1 text-slate-400 transition hover:bg-slate-800/60 hover:text-white"
          >
            Sair
          </button>
        </div>
      )}
    </div>
  );
}
