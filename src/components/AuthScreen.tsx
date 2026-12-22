import React, { useState } from 'react';
import { signInWithPopup } from 'firebase/auth';
import { auth, googleProvider } from '../lib/firebase';

export function AuthScreen() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleGoogleSignIn = async () => {
    setError('');
    setLoading(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('popup-closed-by-user')) {
        setError('Accesso annullato. Riprova per entrare in FLITCO.');
      } else if (msg.includes('unauthorized-domain')) {
        setError('Dominio non autorizzato nella configurazione Firebase Authentication.');
      } else {
        setError(`Impossibile completare l'accesso: ${msg}`);
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#f6f7f9] flex flex-col items-center justify-center p-6">
      <div className="w-full max-w-md bg-white border border-[#e4e7ec] rounded-2xl p-8 sm:p-10 space-y-8 shadow-sm">
        <div className="flex flex-col items-center text-center space-y-4">
          <img
            src="/assets/aistudio/FLITCO_banner_blu_3d7156a1.png"
            alt="FLITCO — Fleet Management by ITCO"
            className="h-14 w-auto object-contain"
          />
          <div className="space-y-1.5 pt-2">
            <h1 className="text-xl font-bold tracking-tight text-[#0c1e35]">
              Gestione flotta aziendale
            </h1>
            <p className="text-sm text-[#5b6472] leading-relaxed">
              Accedi con il tuo account Google aziendale per prenotare veicoli, registrare ritiri e consegne con foto o gestire le scadenze dell'ufficio.
            </p>
          </div>
        </div>

        {error ? (
          <div className="p-3.5 rounded-lg bg-[#fef2f2] border border-[#fecaca] text-xs text-[#991b1b]">
            {error}
          </div>
        ) : null}

        <button
          type="button"
          onClick={handleGoogleSignIn}
          disabled={loading}
          className="w-full flex items-center justify-center gap-3 px-4 py-3 text-sm font-semibold text-white bg-[#0b63e5] hover:bg-[#094ec0] disabled:opacity-60 rounded-xl transition-colors"
        >
          <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
            <path
              fill="currentColor"
              d="M21.35 11.1h-9.18v2.92h5.27c-.23 1.24-.94 2.29-2 2.99v2.48h3.23c1.89-1.74 2.98-4.3 2.98-7.35 0-.7-.06-1.38-.18-2.04z"
              opacity=".95"
            />
            <path
              fill="currentColor"
              d="M12.17 22c2.7 0 4.96-.9 6.62-2.43l-3.23-2.48c-.9.6-2.05.96-3.39.96-2.61 0-4.82-1.76-5.61-4.13H3.23v2.56C4.88 19.77 8.26 22 12.17 22z"
              opacity=".85"
            />
            <path
              fill="currentColor"
              d="M6.56 13.92c-.2-.6-.31-1.24-.31-1.92s.11-1.32.31-1.92V7.52H3.23A9.97 9.97 0 0 0 2.17 12c0 1.61.38 3.13 1.06 4.48l3.33-2.56z"
              opacity=".75"
            />
            <path
              fill="currentColor"
              d="M12.17 5.95c1.47 0 2.79.5 3.83 1.5l2.87-2.87C17.12 2.95 14.86 2 12.17 2 8.26 2 4.88 4.23 3.23 7.52l3.33 2.56c.79-2.37 3-4.13 5.61-4.13z"
              opacity=".9"
            />
          </svg>
          {loading ? 'Accesso in corso...' : 'Accedi con Google'}
        </button>

        <div className="pt-4 border-t border-[#e4e7ec] flex items-center justify-center gap-2 text-xs text-[#667085]">
          <img
            src="/assets/aistudio/flitco_icona_dark_49692607.png"
            alt=""
            className="w-4 h-4 rounded object-contain"
          />
          <span>Connesso al progetto Firebase</span>
          <span className="font-mono text-[#344054]">flitco</span>
        </div>
      </div>
    </div>
  );
}
