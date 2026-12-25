import React, { Component, ReactNode } from 'react';
import { EcsyAvatar } from './BrandIcon';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    let readable = 'Si è verificato un errore imprevisto.';
    try {
      const parsed = JSON.parse(error.message);
      if (parsed?.error) {
        readable = 'Impossibile completare l’operazione sul database. Verifica la connessione o accedi di nuovo.';
      }
    } catch {
      if (error.message && error.message.length < 180) {
        readable = error.message;
      }
    }
    return { hasError: true, message: readable };
  }

  componentDidCatch(error: Error): void {
    console.error('Ecsy ErrorBoundary:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#F6F7F9] dark:bg-black text-[#1F2328] dark:text-[#F1F3F5] flex items-center justify-center p-6">
          <div className="w-full max-w-sm bg-white dark:bg-[#1B1F26] rounded-3xl p-7 text-center shadow-sm border border-[#E8ECF2] dark:border-[#2C333F]">
            <EcsyAvatar size="lg" className="mx-auto mb-4" />
            <h1 className="font-display font-bold text-xl mb-2">Qualcosa non ha funzionato</h1>
            <p className="text-sm text-[#6E7681] dark:text-[#9AA3AF] mb-6">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="w-full min-h-[44px] rounded-xl bg-[#1F2328] dark:bg-[#F1F3F5] text-white dark:text-[#111317] font-semibold text-sm active:scale-[0.98] transition-transform"
            >
              Ricarica Ecsy +
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
