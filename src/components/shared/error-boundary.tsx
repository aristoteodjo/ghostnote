import { Component, type ReactNode } from "react";

type State = { error: Error | null };

export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    return (
      <div
        role="alert"
        className="flex h-full flex-col items-start justify-center gap-3 rounded-2xl bg-surface p-8 text-ink"
      >
        <h1 className="text-lg font-semibold">L'affichage s'est arrêté</h1>
        <p className="text-soft">
          Vos notes sont enregistrées sur ce Mac. Rechargez pour continuer.
        </p>
        <pre className="max-w-full overflow-auto text-[12px] text-soft">
          {error.message}
        </pre>
        <button
          type="button"
          className="gn-button gn-primary"
          onClick={() => location.reload()}
        >
          Recharger
        </button>
      </div>
    );
  }
}
