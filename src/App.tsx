import React from 'react';
import {FirebaseProvider} from './cloud/FirebaseProvider';
import {AppShell} from './ui/AppShell';

interface ErrorState {
  hasError: boolean;
  message: string;
}

class GameErrorBoundary extends React.Component<{children: React.ReactNode}, ErrorState> {
  state: ErrorState = {hasError: false, message: ''};

  static getDerivedStateFromError(error: Error): ErrorState {
    return {hasError: true, message: error?.message || 'Unexpected rendering error.'};
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          className="w-full h-full flex flex-col items-center justify-center p-6 text-center gap-3"
          style={{backgroundColor: '#120b20', color: '#f6f1ff'}}
        >
          <h1 className="font-display text-xl font-bold" style={{color: '#d4af37'}}>
            Noobs-Ways
          </h1>
          <p className="text-xs opacity-80 max-w-xs">{this.state.message}</p>
          <button
            onClick={() => window.location.reload()}
            className="nw-btn-primary px-4 py-2 rounded-lg text-xs"
          >
            Reload Game
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  return (
    <GameErrorBoundary>
      <FirebaseProvider>
        <AppShell />
      </FirebaseProvider>
    </GameErrorBoundary>
  );
}
