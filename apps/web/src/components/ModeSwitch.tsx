import { useExperienceMode } from '../contexts/ExperienceModeContext';

interface ModeSwitchProps {
  onSwitch?: (nextMode: 'explore' | 'pro') => void;
}

export function ModeSwitch({ onSwitch }: ModeSwitchProps) {
  const { mode, setMode } = useExperienceMode();

  const handleSelect = (next: 'explore' | 'pro') => {
    if (next === mode) return;
    setMode(next);
    onSwitch?.(next);
  };

  return (
    <div
      className="inline-flex items-center rounded-full border border-slate-700/80 bg-[#0b1120]/90 p-0.5 shadow-sm"
      role="group"
      aria-label="Alternar modo de experiência"
      title="Atalho: tecla P"
    >
      <button
        type="button"
        onClick={() => handleSelect('explore')}
        className={`flex min-h-[32px] items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors ${
          mode === 'explore'
            ? 'bg-cyan-400 text-[#050816] font-semibold'
            : 'text-slate-300 hover:text-white'
        }`}
      >
        <svg
          className="h-3.5 w-3.5"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <circle cx="12" cy="12" r="10" />
          <polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76" />
        </svg>
        <span>Explorar</span>
      </button>

      <button
        type="button"
        onClick={() => handleSelect('pro')}
        className={`flex min-h-[32px] items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors ${
          mode === 'pro'
            ? 'bg-cyan-400 text-[#050816] font-semibold'
            : 'text-slate-300 hover:text-white'
        }`}
      >
        <svg
          className="h-3.5 w-3.5"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M3 3v18h18" />
          <path d="m19 9-5 5-4-4-3 3" />
        </svg>
        <span>Pro</span>
      </button>
    </div>
  );
}
