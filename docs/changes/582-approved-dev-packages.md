# parse5, entities and semver at the approved versions (#582)

Issue: [#582](https://github.com/sirloinbh/health-log/issues/582)

## Changes

`package-lock.json` only. All of them are development packages.

| Package  | From  | To    | Used by                                   |
| -------- | ----- | ----- | ----------------------------------------- |
| parse5   | 8.0.1 | 8.1.1 | jsdom (frontend tests)                    |
| entities | 8.1.0 | 9.0.0 | parse5                                    |
| semver   | 6.3.1 | 6.3.2 | two copies under Babel, for ESLint checks |

## Decisions

- The owner approved these packages and versions on 2026-12-30. entities was added because parse5 8.1.1 needs entities 9.
- semver 7.8.6, which typescript-eslint uses, is a separate copy and stays.
- No package runs an install script; the install ran with `--ignore-scripts`.

## Verification

- A comparison of the lockfile before and after shows these four entries and no other.
- With the new versions installed: four jsdom test files and ESLint on three files passed. CI runs the full set.
