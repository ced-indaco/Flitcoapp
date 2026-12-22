import React from 'react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error.message || 'Errore imprevisto durante la comunicazione con il database.',
    };
  }

  componentDidCatch(error: Error): void {
    console.error('ErrorBoundary caught:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#f6f7f9] flex items-center justify-center p-6">
          <div className="max-w-lg w-full bg-white border border-[#e4e7ec] rounded-xl p-6 space-y-4">
            <img
              src="/assets/aistudio/FLITCO_banner_blu_3d7156a1.png"
              alt="FLITCO"
              className="h-9 w-auto object-contain"
            />
            <h2 className="text-lg font-semibold text-[#111827]">Si è verificato un problema</h2>
            <p className="text-sm text-[#5b6472] break-words">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 text-sm font-medium text-white bg-[#0b63e5] hover:bg-[#094ec0] rounded-lg transition-colors"
            >
              Ricarica applicazione
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
