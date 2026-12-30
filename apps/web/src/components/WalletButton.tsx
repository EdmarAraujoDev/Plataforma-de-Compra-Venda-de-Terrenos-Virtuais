import { useAccount, useConnect, useDisconnect, useSwitchChain } from 'wagmi';
import { targetChain, targetChainId } from '../lib/wagmi';

function shortenAddress(address: string): string {
  return `${address.slice(0, 6)}...${address.slice(-4)}`;
}

export function WalletButton() {
  const { address, isConnected, chain } = useAccount();
  const { connect, connectors, isPending: isConnecting } = useConnect();
  const { disconnect } = useDisconnect();
  const { switchChain, isPending: isSwitching } = useSwitchChain();

  const isWrongNetwork = isConnected && chain?.id !== targetChainId;
  const primaryConnector = connectors[0];

  if (!isConnected || !address) {
    return (
      <button
        type="button"
        disabled={isConnecting || !primaryConnector}
        onClick={() =>
          primaryConnector && connect({ connector: primaryConnector })
        }
        className="fixed right-5 top-5 z-10 inline-flex items-center gap-2 rounded-xl border border-sky-500/30 bg-slate-950/80 px-4 py-2.5 text-xs font-semibold text-sky-100 shadow-lg backdrop-blur-md transition hover:border-sky-400/60 hover:bg-slate-900 disabled:cursor-not-allowed disabled:opacity-60"
      >
        <span className="h-2 w-2 rounded-full bg-slate-500" />
        {isConnecting ? 'Conectando...' : 'Conectar Carteira'}
      </button>
    );
  }

  return (
    <div className="fixed right-5 top-5 z-10 flex items-center gap-2 rounded-xl border border-sky-500/25 bg-slate-950/80 px-3 py-2 text-xs shadow-lg backdrop-blur-md">
      {isWrongNetwork ? (
        <button
          type="button"
          disabled={isSwitching}
          onClick={() => switchChain({ chainId: targetChainId })}
          className="rounded-lg border border-amber-500/40 bg-amber-500/15 px-2.5 py-1 font-medium text-amber-300 transition hover:bg-amber-500/25 disabled:opacity-60"
        >
          {isSwitching ? 'Trocando...' : `Trocar rede (${targetChain.name})`}
        </button>
      ) : (
        <span className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/25 bg-emerald-500/10 px-2 py-1 font-medium text-emerald-300">
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
          {chain?.name ?? targetChain.name}
        </span>
      )}

      <span className="font-mono font-medium text-slate-200">
        {shortenAddress(address)}
      </span>

      <button
        type="button"
        onClick={() => disconnect()}
        title="Desconectar carteira"
        className="rounded-lg border border-slate-800 bg-slate-900/90 px-2 py-1 text-slate-400 transition hover:border-slate-700 hover:text-white"
      >
        Sair
      </button>
    </div>
  );
}
