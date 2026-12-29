import { type ComponentType, lazy } from 'react';

// How to forget each failed load; run once the failure is on screen.
const failedLoads = new Set<() => void>();

/**
 * Lets every page whose chunk failed to load import it again on its next render (#533). `LoadBoundary` calls it when
 * it has shown the failure. Not done as soon as a load fails: React renders the page once more to report the failure,
 * and a new import there would try again without end while the server cannot be reached.
 */
export function forgetFailedLoads() {
  for (const forget of failedLoads) forget();
  failedLoads.clear();
}

/**
 * A page loaded on first use (#425). Until its chunk arrives the nearest Suspense shows its fallback; once
 * `preload()` has resolved (the app calls it when the browser is idle, tests may call it up front) the page
 * renders at once, with no extra suspended render. A chunk that failed to load goes to the nearest `LoadBoundary`,
 * and is imported again on the next `preload()` or the next render after that.
 */
export function lazyPage<P extends object>(load: () => Promise<ComponentType<P>>) {
  let loaded: ComponentType<P> | undefined;
  const preload = () =>
    load().then((component) => {
      loaded = component;
      return { default: component };
    });
  // React.lazy keeps a failure for good, so trying again takes a new one.
  const create = () =>
    lazy(() =>
      preload().catch((cause: unknown) => {
        failedLoads.add(() => {
          Lazy = create();
        });
        throw cause;
      }),
    ) as unknown as ComponentType<P>;
  let Lazy = create();
  const Page = (props: P) => {
    const Current = loaded ?? Lazy;
    return <Current {...props} />;
  };
  return Object.assign(Page, { preload });
}
