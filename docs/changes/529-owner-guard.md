# Apply the owner rule to the AI tools and to every spelling of a path (#529, #530)

## What changed

- The AI tool routes now take the same access rule as `/api`: while the database role skips row-level security, a tool call signed for anyone but the owner is refused with 403, for read and write tools. When the role is isolated, a call runs as its own user and is no longer marked as the owner's.
- The owner-only paths are compared without regard to letter case, the way Express matches routes.
- The restore route keeps its own body limit in any letter case.

## Tests

- `backend/test/user-scope.test.ts`: tool calls for another user, and owner-only paths in several letter cases.
- `backend/test/user-scope.integration.test.ts`: the same paths through the real router (needs `TEST_DATABASE_URL`, runs in CI).
