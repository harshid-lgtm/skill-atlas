import { Component, type ErrorInfo, type ReactNode } from 'react';
import { BASE_PATH } from '../lib/app-base';

interface ErrorBoundaryState {
  hasError: boolean;
}

export class ErrorBoundary extends Component<{ children: ReactNode }, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Skill Atlas render error', error, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="fatal-error" role="alert">
          <h1>Skill Atlas could not render this page.</h1>
          <p>The catalog is still on disk. Reload the page to try again.</p>
          <button type="button" className="button button--primary" onClick={() => window.location.assign(BASE_PATH)}>
            Reload Skill Atlas
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
