import { Component, type ErrorInfo, type ReactNode } from 'react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  failed: boolean;
}

export default class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { failed: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('Planner rendering failed', error, info.componentStack);
  }

  render() {
    if (this.state.failed) {
      return (
        <main className="fatal-error" role="alert">
          <div className="brand-mark">✦</div>
          <h1>Something interrupted your day.</h1>
          <p>Your saved planner data is still in this browser. Reload to try again.</p>
          <button onClick={() => window.location.reload()}>Reload planner</button>
        </main>
      );
    }
    return this.props.children;
  }
}
