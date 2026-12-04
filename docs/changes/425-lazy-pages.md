# Lazy-load the pages (#425)

Part of project-standards#1329. Clinic, Lab results, Dashboard, Level, Quick entry and the two Settings cards are separate chunks now; the Daily record (the start page) stays in the entry bundle.

- `frontend/src/lib/lazy-page.tsx`: `lazyPage(load)` wraps `React.lazy`; after `preload()` has run the page renders at once.
- `frontend/src/pages.tsx`: the lazy pages and `preloadPages()`. `app.tsx` calls it when the browser is idle (2 s timer where `requestIdleCallback` is missing) and shows a loading skeleton inside `Suspense` meanwhile.
- The four test files that open pages through the main menu preload the chunks once (`beforeAll`).
- Entry bundle: 693 kB before (the same code in one file) to 599 kB after, 94 kB (about 13%) moved into seven chunks. gzip entry: 184 kB.
- Not done: a retry when a chunk fails to load (the next navigation imports it again; no extra retry UI).
