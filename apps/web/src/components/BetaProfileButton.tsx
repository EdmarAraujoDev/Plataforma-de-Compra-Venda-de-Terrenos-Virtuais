import { useBetaSession } from '../contexts/BetaSessionContext';

export interface BetaProfileButtonProps {
  myPlotsCount: number;
  isMyPlotsOpen: boolean;
  onToggleMyPlots: () => void;
}

function shortenAddress(address: string): string {
  return `${address.slice(0, 6)}...${address.slice(-4)}`;
}

export function BetaProfileButton({
  myPlotsCount,
  isMyPlotsOpen,
  onToggleMyPlots,
}: BetaProfileButtonProps) {
  const { user, openAuthModal, signOut } = useBetaSession();

  if (!user) {
    return (
      <button
        type="button"
        onClick={() => openAuthModal()}
        className="fixed right-5 top-5 z-10 inline-flex items-center gap-2 rounded-xl border border-sky-500/30 bg-slate-950/80 px-4 py-2.5 text-xs font-semibold text-sky-100 shadow-lg backdrop-blur-md transition hover:border-sky-400/60 hover:bg-slate-900"
      >
        <span className="h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.7)]" />
        Entrar no Beta
      </button>
    );
  }

  return (
    <div className="fixed right-5 top-5 z-10 flex flex-wrap items-center gap-2 rounded-xl border border-sky-500/25 bg-slate-950/85 px-3 py-2 text-xs shadow-lg backdrop-blur-md">
      <div className="flex items-center gap-2 pr-1">
        <span className="h-2 w-2 rounded-full bg-emerald-400" />
        <span className="font-semibold text-white">{user.displayName}</span>
        <span className="hidden font-mono text-[11px] text-slate-400 sm:inline">
          {shortenAddress(user.walletAddress)}
        </span>
      </div>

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
