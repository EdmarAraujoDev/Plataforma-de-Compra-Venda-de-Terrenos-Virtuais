import { useCallback, useState } from 'react';
import { PlanetCanvas } from './components/PlanetCanvas';

export default function App() {
  const [totalPlots, setTotalPlots] = useState<number>(0);

  const handleGridReady = useCallback((count: number) => {
    setTotalPlots(count);
  }, []);

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-[#050816] text-slate-100">
      <PlanetCanvas onGridReady={handleGridReady} />

      <header className="pointer-events-none fixed left-5 top-5 z-10 rounded-xl border border-sky-500/20 bg-slate-950/70 px-4 py-3 backdrop-blur-md">
        <div className="flex items-center gap-2">
          <span className="h-2 w-2 rounded-full bg-sky-400 shadow-[0_0_8px_rgba(56,189,248,0.85)]" />
          <h1 className="text-sm font-semibold tracking-wide text-slate-100">
            Planeta Virtual — Beta
          </h1>
        </div>
        <p className="mt-1 text-xs text-slate-400">
          Lotes geodésicos (H3 Res. 2):{' '}
          <span className="font-mono font-medium text-sky-300">
            {totalPlots > 0 ? totalPlots.toLocaleString('pt-BR') : '...'}
          </span>
        </p>
      </header>
    </main>
  );
}
