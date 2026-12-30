import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { BetaUser } from '@virtual-planet/shared';
import {
  ApiError,
  createBetaSession,
  fetchBetaMe,
} from '../services/plotsApi';

const STORAGE_KEY = 'virtual_planet_beta_session';

interface StoredSession {
  token: string;
  user: BetaUser;
}

interface BetaSessionContextValue {
  user: BetaUser | null;
  token: string | null;
  isValidating: boolean;
  isAuthModalOpen: boolean;
  openAuthModal: (onSuccess?: (session: StoredSession) => void) => void;
  closeAuthModal: () => void;
  signIn: (displayName: string) => Promise<StoredSession>;
  signOut: () => void;
}

const BetaSessionContext = createContext<BetaSessionContextValue | null>(null);

function readStoredSession(): StoredSession | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredSession;
    if (parsed?.token && parsed?.user?.walletAddress) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

export function BetaSessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<StoredSession | null>(() =>
    readStoredSession(),
  );
  const [isValidating, setIsValidating] = useState<boolean>(() =>
    Boolean(readStoredSession()),
  );
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const pendingCallbackRef = useRef<((s: StoredSession) => void) | undefined>(
    undefined,
  );

  useEffect(() => {
    const current = readStoredSession();
    if (!current) {
      setIsValidating(false);
      return;
    }

    let active = true;
    fetchBetaMe(current.token)
      .then((freshUser) => {
        if (!active) return;
        const next: StoredSession = { token: current.token, user: freshUser };
        setSession(next);
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      })
      .catch((error) => {
        if (!active) return;
        if (error instanceof ApiError && error.status === 401) {
          setSession(null);
          localStorage.removeItem(STORAGE_KEY);
        }
      })
      .finally(() => {
        if (active) setIsValidating(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const openAuthModal = useCallback(
    (onSuccess?: (created: StoredSession) => void) => {
      pendingCallbackRef.current = onSuccess;
      setIsAuthModalOpen(true);
    },
    [],
  );

  const closeAuthModal = useCallback(() => {
    pendingCallbackRef.current = undefined;
    setIsAuthModalOpen(false);
  }, []);

  const signIn = useCallback(async (displayName: string) => {
    const created = await createBetaSession(displayName);
    const next: StoredSession = { token: created.token, user: created.user };
    setSession(next);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    setIsAuthModalOpen(false);

    const callback = pendingCallbackRef.current;
    pendingCallbackRef.current = undefined;
    callback?.(next);

    return next;
  }, []);

  const signOut = useCallback(() => {
    setSession(null);
    localStorage.removeItem(STORAGE_KEY);
  }, []);

  return (
    <BetaSessionContext.Provider
      value={{
        user: session?.user ?? null,
        token: session?.token ?? null,
        isValidating,
        isAuthModalOpen,
        openAuthModal,
        closeAuthModal,
        signIn,
        signOut,
      }}
    >
      {children}
    </BetaSessionContext.Provider>
  );
}

export function useBetaSession() {
  const ctx = useContext(BetaSessionContext);
  if (!ctx) {
    throw new Error('useBetaSession must be used within BetaSessionProvider');
  }
  return ctx;
}
