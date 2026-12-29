# Bring the operations docs up to the deployed, signed-in state (#546)

Issue: [#546](https://github.com/sirloinbh/health-log/issues/546)

## Purpose

The files a new session reads first said that the app is not deployed and has no login. An agent could take a merge that runs migrations on real records for a harmless one.

## Changes

- `docs/access-protection.md`: the current state (deployed, every merge deploys, records belong to a user), and the after-deploy check names `/api/meals/<date>` instead of the removed sleep route.
- `docs/next-steps/README.md`: migrations 037 to 039, the two settings 038 needs, the database role that is still to come, and the open cards.
- `skills/health-log-foundation/SKILL.md` and its copy, `docs/project-setup.md`: the sign-in and the per-user tables.
- `AGENTS.project.md`: corrects the "no login" sentence of `AGENTS.md`, which is a centrally managed file.
- `docs/daily/2026-12-30.md`: the work log of the day.

## Limits

- `AGENTS.md` and `skills/std-foundation/SKILL.md` still say "no login". They are managed by `sirloinbh/project-standards` and cannot change here.
- `npm run links:check`, named in the issue, does not exist in this repository. The relative links of the changed files were checked with a one-off script instead. The "Baseline" section of the next steps, also named there, was already gone.

## Verification

- Prettier, `npm run skills:check`, `npm run standards:check`, and the relative links and anchors of the changed files (2026-12-30).
- Not run: `quick_validate.py`, because this PC has no PyYAML. Only a body line of the skill changed, not its header.
