import React, { useState } from 'react';
import { Bell, FileText, PieChart } from 'lucide-react';
import { signInWithGoogle } from '../services/firebase';
import { EcsyAvatar } from './BrandIcon';

interface AuthGateProps {
  hasOfflineCache?: boolean;
  cachedEmail?: string | null;
  onOpenOffline?: () => void;
}

export const AuthGate: React.FC<AuthGateProps> = ({
  hasOfflineCache = false,
  cachedEmail = null,
  onOpenOffline,
}) => {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSignIn = async () => {
    setError(null);
    setLoading(true);
    try {
      await signInWithGoogle();
    } catch {
      setError('Accesso non completato. Riprova tra qualche istante.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen w-full overflow-x-clip bg-[#F6F7F9] dark:bg-black text-[#1F2328] dark:text-[#F1F3F5] flex flex-col items-center justify-center px-5 py-10">
      <div className="w-full max-w-sm">
        <div className="text-center mb-8">
          <EcsyAvatar size="xl" className="mx-auto mb-5 shadow-md" />
          <h1 className="font-display font-bold text-4xl tracking-tight">Ecsy +</h1>
          <p className="mt-2 text-sm text-[#6E7681] dark:text-[#9AA3AF] max-w-[260px] mx-auto leading-relaxed">
            Tutte le tue spese fisse mensili e annuali in un solo posto, pulito e senza sorprese.
          </p>
        </div>

        <div className="grid grid-cols-3 gap-2 mb-7 text-center">
          <div className="bg-white dark:bg-[#1B1F26] rounded-2xl py-3.5 px-2 border border-[#E8ECF2] dark:border-[#2C333F]">
            <PieChart className="w-5 h-5 mx-auto mb-1.5 text-[#5A98C4]" />
            <span className="text-[11px] font-medium text-[#6E7681] dark:text-[#9AA3AF]">Grafici</span>
          </div>
          <div className="bg-white dark:bg-[#1B1F26] rounded-2xl py-3.5 px-2 border border-[#E8ECF2] dark:border-[#2C333F]">
            <Bell className="w-5 h-5 mx-auto mb-1.5 text-[#E58A54]" />
            <span className="text-[11px] font-medium text-[#6E7681] dark:text-[#9AA3AF]">Scadenze</span>
          </div>
          <div className="bg-white dark:bg-[#1B1F26] rounded-2xl py-3.5 px-2 border border-[#E8ECF2] dark:border-[#2C333F]">
            <FileText className="w-5 h-5 mx-auto mb-1.5 text-[#4E9A74]" />
            <span className="text-[11px] font-medium text-[#6E7681] dark:text-[#9AA3AF]">Export PDF</span>
          </div>
        </div>

        <button
          type="button"
          disabled={loading}
          onClick={handleSignIn}
          className="w-full min-h-[50px] rounded-2xl bg-[#1F2328] dark:bg-[#F1F3F5] text-white dark:text-[#111317] font-semibold text-sm flex items-center justify-center gap-3 active:scale-[0.98] transition-transform disabled:opacity-60 shadow-sm"
        >
          <span className="w-5 h-5 rounded-full bg-white text-[#1F2328] flex items-center justify-center text-xs font-bold">
            G
          </span>
          <span>{loading ? 'Accesso in corso…' : 'Continua con Google'}</span>
        </button>

        {hasOfflineCache && onOpenOffline && (
          <button
            type="button"
            onClick={onOpenOffline}
            className="mt-2.5 w-full min-h-[44px] rounded-2xl bg-white dark:bg-[#1B1F26] border border-[#E8ECF2] dark:border-[#2C333F] text-[#1F2328] dark:text-[#F1F3F5] font-semibold text-xs flex items-center justify-center active:scale-[0.98] transition-transform"
          >
            Consulta dati offline{cachedEmail ? ` (${cachedEmail})` : ''}
          </button>
        )}

        {error && (
          <p className="mt-3 text-xs text-center text-[#D65A63] font-medium">{error}</p>
        )}

        <p className="mt-5 text-[11px] text-center text-[#878F9A] dark:text-[#7D8590]">
          I tuoi dati restano privati e salvati anche sul dispositivo per la consultazione offline.
        </p>
      </div>
    </div>
  );
};
