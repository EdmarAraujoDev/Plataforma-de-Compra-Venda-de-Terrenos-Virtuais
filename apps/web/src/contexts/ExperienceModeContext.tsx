import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type { ExperienceMode } from '@virtual-planet/shared';

const STORAGE_KEY = 'vp_experience_mode_v1';

interface ExperienceModeContextValue {
  mode: ExperienceMode;
  setMode: (next: ExperienceMode) => void;
  toggleMode: () => void;
  isPro: boolean;
  isExplore: boolean;
}

const ExperienceModeContext = createContext<ExperienceModeContextValue | null>(
  null,
);

function getInitialMode(): ExperienceMode {
  if (typeof window === 'undefined') return 'explore';

  const params = new URLSearchParams(window.location.search);
  const urlMode = params.get('mode');
  if (urlMode === 'pro' || urlMode === 'explore') {
    try {
      localStorage.setItem(STORAGE_KEY, urlMode);
    } catch {
      // Ignore storage failures
    }
    return urlMode;
  }

  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored === 'pro' || stored === 'explore') {
      return stored;
    }
  } catch {
    // Ignore storage failures
  }

  return 'explore';
}

export function ExperienceModeProvider({
  children,
}: {
  children: ReactNode;
}) {
  const [mode, setModeState] = useState<ExperienceMode>(getInitialMode);

  const setMode = useCallback((next: ExperienceMode) => {
    setModeState(next);
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Ignore storage failures
    }
  }, []);

  const toggleMode = useCallback(() => {
    setModeState((prev) => {
      const next: ExperienceMode = prev === 'explore' ? 'pro' : 'explore';
      try {
        localStorage.setItem(STORAGE_KEY, next);
      } catch {
        // Ignore storage failures
      }
      return next;
    });
  }, []);

  // Keyboard shortcut: press "P" when not typing in an input/textarea
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (
        event.key.toLowerCase() !== 'p' ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey
      ) {
        return;
      }
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      event.preventDefault();
      toggleMode();
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [toggleMode]);

  const value = useMemo<ExperienceModeContextValue>(
    () => ({
      mode,
      setMode,
      toggleMode,
      isPro: mode === 'pro',
      isExplore: mode === 'explore',
    }),
    [mode, setMode, toggleMode],
  );

  return (
    <ExperienceModeContext.Provider value={value}>
      {children}
    </ExperienceModeContext.Provider>
  );
}

export function useExperienceMode(): ExperienceModeContextValue {
  const ctx = useContext(ExperienceModeContext);
  if (!ctx) {
    throw new Error(
      'useExperienceMode must be used inside ExperienceModeProvider',
    );
  }
  return ctx;
}
