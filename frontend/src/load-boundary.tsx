import { Component, type ReactNode } from 'react';

import { ErrorState } from './components/error-screens/error-screens';
import { forgetFailedLoads } from './lib/lazy-page';

/**
 * Keeps a failure inside, above all a chunk that could not be downloaded (after a deploy, or on a weak connection), so
 * the rest of the screen stays (#533). `fallback` gets a function that renders the content again, which also imports a
 * failed chunk again. A new `resetKey` does the same.
 */
export class LoadBoundary extends Component<
  { fallback: (retry: () => void) => ReactNode; resetKey?: string; children: ReactNode },
  { failed: boolean }
> {
  override state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  override componentDidCatch() {
    forgetFailedLoads();
  }

  override componentDidUpdate(previous: { resetKey?: string }) {
    if (this.state.failed && previous.resetKey !== this.props.resetKey) this.retry();
  }

  retry = () => this.setState({ failed: false });

  override render() {
    return this.state.failed ? this.props.fallback(this.retry) : this.props.children;
  }
}

/**
 * Around the pages, inside the app's frame: a page that fails leaves the navigation on screen. It offers a reload, not
 * another try: after a deploy the old file is gone, and only a reload finds the new one. Opening another address
 * clears the failure.
 */
export function PageBoundary({
  path,
  reload = () => window.location.reload(),
  children,
}: {
  path: string;
  reload?: () => void;
  children: ReactNode;
}) {
  return (
    <LoadBoundary
      resetKey={path}
      fallback={() => (
        <ErrorState title="This page could not be shown" onRetry={reload} retryLabel="Reload" />
      )}
    >
      {children}
    </LoadBoundary>
  );
}
