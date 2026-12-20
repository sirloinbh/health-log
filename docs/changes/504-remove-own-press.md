# Remove the ownPress workaround (#504)

Design-system 1.9.1 (design-system#307, synced in #503) captures the pointer only after the first clear horizontal move, so a click on a control inside a swipe row is no longer redirected. `own-press.ts`, its test and its uses (medication card, visit timeline) are removed. Earlier notes: [438-swipe-keeps-child-clicks.md](438-swipe-keeps-child-clicks.md).

Tests: lint, typecheck and the test suite run in CI.
