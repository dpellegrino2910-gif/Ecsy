import React, { useState } from 'react';
import { Check, Download, MoreVertical, Share, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { EcsyAvatar } from './BrandIcon';

interface PWAInstallButtonProps {
  variant?: 'row' | 'compact';
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ variant = 'row' }) => {
  const { isInstalled, canPrompt, isIOS, isAndroid, promptInstall } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    if (variant === 'compact') return null;
    return (
      <div className="flex items-center gap-2 text-xs text-[#4E9A74] font-medium">
        <Check className="w-4 h-4 shrink-0" />
        <span>App già installata su questo dispositivo</span>
      </div>
    );
  }

  const handleClick = async () => {
    if (canPrompt) {
      await promptInstall();
      return;
    }
    setShowGuide(true);
  };

  return (
    <>
      {variant === 'compact' ? (
        <button
          type="button"
          onClick={handleClick}
          className="inline-flex items-center gap-1.5 min-h-[40px] px-3 rounded-xl bg-[#F0F2F5] dark:bg-[#232830] text-[#1F2328] dark:text-[#F1F3F5] text-xs font-semibold hover:bg-[#E5E8EE] dark:hover:bg-[#2C333F] transition-colors shrink-0"
        >
          <Download className="w-3.5 h-3.5" />
          <span>Installa</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={handleClick}
          className="w-full min-h-[48px] px-4 rounded-2xl bg-[#1F2328] dark:bg-[#F1F3F5] text-white dark:text-[#111317] font-semibold text-sm flex items-center justify-center gap-2 active:scale-[0.98] transition-transform"
        >
          <Download className="w-4 h-4" />
          <span>Aggiungi Ecsy + alla schermata Home</span>
        </button>
      )}

      {showGuide && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-4"
          onClick={() => setShowGuide(false)}
        >
          <div
            className="w-full max-w-sm bg-white dark:bg-[#1B1F26] rounded-3xl p-6 shadow-xl border border-[#E8ECF2] dark:border-[#2C333F]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 mb-4">
              <div className="flex items-center gap-3">
                <EcsyAvatar size="md" />
                <div>
                  <h3 className="font-display font-bold text-base text-[#1F2328] dark:text-[#F1F3F5]">
                    Salva Ecsy + in Home
                  </h3>
                  <p className="text-xs text-[#6E7681] dark:text-[#9AA3AF]">
                    Funziona come app su iPhone e Android
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Chiudi"
                className="w-9 h-9 rounded-full flex items-center justify-center text-[#6E7681] hover:bg-[#F0F2F5] dark:hover:bg-[#232830]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isIOS ? (
              <ol className="space-y-3 text-sm text-[#1F2328] dark:text-[#E5E7EB]">
                <li className="flex items-start gap-2.5">
                  <span className="font-display font-bold text-[#6E7681] tabular-nums">1.</span>
                  <span>
                    Tocca il tasto <Share className="inline w-4 h-4 mx-0.5 -mt-0.5" /> Condividi su Safari.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="font-display font-bold text-[#6E7681] tabular-nums">2.</span>
                  <span>Seleziona <strong>Aggiungi alla schermata Home</strong>.</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="font-display font-bold text-[#6E7681] tabular-nums">3.</span>
                  <span>Conferma con <strong>Aggiungi</strong> in alto a destra.</span>
                </li>
              </ol>
            ) : isAndroid ? (
              <ol className="space-y-3 text-sm text-[#1F2328] dark:text-[#E5E7EB]">
                <li className="flex items-start gap-2.5">
                  <span className="font-display font-bold text-[#6E7681] tabular-nums">1.</span>
                  <span>
                    Apri il menu <MoreVertical className="inline w-4 h-4 mx-0.5 -mt-0.5" /> in alto a destra su Chrome.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="font-display font-bold text-[#6E7681] tabular-nums">2.</span>
                  <span>
                    Tocca <strong>Installa app</strong> o <strong>Aggiungi a schermata Home</strong>.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="font-display font-bold text-[#6E7681] tabular-nums">3.</span>
                  <span>Conferma per usare Ecsy + a schermo intero anche ruotando il telefono.</span>
                </li>
              </ol>
            ) : (
              <p className="text-sm text-[#6E7681] dark:text-[#9AA3AF] leading-relaxed">
                Apri il menu del browser (⋮ o ⋯) e scegli <strong>Installa app</strong> oppure <strong>Aggiungi a schermata Home</strong> per avere Ecsy + sempre a portata di mano.
              </p>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="mt-5 w-full min-h-[44px] rounded-xl bg-[#F0F2F5] dark:bg-[#232830] text-[#1F2328] dark:text-[#F1F3F5] font-semibold text-sm"
            >
              Ho capito
            </button>
          </div>
        </div>
      )}
    </>
  );
};
