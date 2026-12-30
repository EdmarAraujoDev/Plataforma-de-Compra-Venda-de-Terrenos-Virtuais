import { useEffect, useState, type FormEvent } from 'react';
import { useBetaSession } from '../contexts/BetaSessionContext';
import { ApiError } from '../services/plotsApi';

export function BetaAuthModal() {
  const { isAuthModalOpen, closeAuthModal, signIn } = useBetaSession();
  const [displayName, setDisplayName] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!isAuthModalOpen) {
      setDisplayName('');
      setErrorMessage(null);
      setIsSubmitting(false);
    }
  }, [isAuthModalOpen]);

  if (!isAuthModalOpen) return null;

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const trimmed = displayName.trim();
    if (trimmed.length < 3 || trimmed.length > 32) {
      setErrorMessage('O apelido deve ter entre 3 e 32 caracteres.');
      return;
    }

    setErrorMessage(null);
    setIsSubmitting(true);

    try {
      await signIn(trimmed);
    } catch (error) {
      if (error instanceof ApiError) {
        setErrorMessage(error.message);
      } else {
        setErrorMessage('Não foi possível criar sua sessão Beta.');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="beta-auth-title"
      className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm"
    >
      <div className="w-full max-w-sm rounded-2xl border border-sky-500/25 bg-slate-950/95 p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <span className="text-[11px] font-medium uppercase tracking-wider text-sky-400">
              Sessão Beta
            </span>
            <h2
              id="beta-auth-title"
              className="mt-1 text-lg font-semibold text-white"
            >
              Entrar no Planeta Virtual
            </h2>
          </div>

          <button
            type="button"
            onClick={closeAuthModal}
            aria-label="Fechar modal"
            className="rounded-lg border border-slate-800 bg-slate-900/80 p-1.5 text-slate-400 transition hover:text-white"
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

        <p className="mt-2 text-xs text-slate-400">
          Escolha um apelido para gerar sua identidade de explorador e gerenciar
          seus terrenos no Beta.
        </p>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div>
            <label
              htmlFor="beta-nickname"
              className="block text-xs font-medium text-slate-300"
            >
              Apelido
            </label>
            <input
              id="beta-nickname"
              type="text"
              autoFocus
              maxLength={32}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="ex.: Edmar"
              className="mt-1.5 w-full rounded-xl border border-slate-800 bg-slate-900/90 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 outline-none transition focus:border-sky-500/60"
            />
          </div>

          {errorMessage && (
            <p
              role="alert"
              className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200"
            >
              {errorMessage}
            </p>
          )}

          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full rounded-xl bg-sky-500 px-4 py-2.5 text-sm font-semibold text-slate-950 shadow-[0_0_20px_rgba(14,165,233,0.35)] transition hover:bg-sky-400 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isSubmitting ? 'Criando perfil...' : 'Entrar no Beta'}
          </button>
        </form>
      </div>
    </div>
  );
}
