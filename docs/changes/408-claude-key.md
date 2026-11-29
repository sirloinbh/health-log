# 408 Pass the Claude API key to the API container on the server

#382 (PR #397) added the Claude food estimate (`backend/src/claude-call.ts`), which reads `ANTHROPIC_API_KEY`. The key never reached the API on the server:

- `compose.yaml` did not list it in the api `environment`, so even a key exported by the deploy stayed outside the container.
- `.env.example` did not tag it with `@ssm=`, and health-log has `features.claude: false` in the central registry, so `deploy/remote-deploy.sh` did not load the shared key either.

The result was "No estimate" for every typed food with no stored match.

## Change

- `compose.yaml`: the api service gets `ANTHROPIC_API_KEY: ${ANTHROPIC_API_KEY:-}`. The stale #118 MFDS comment that #376 left without its key line is replaced.
- `.env.example`: `ANTHROPIC_API_KEY=` with `@secret @ssm=/sirloinbh/shared/anthropic-api-key`. The deploy reads tagged keys from SSM on each run (ADR-0010, ADR-0014), so the key is loaded from the shared parameter study-log already uses, and the server `.env` holds no copy.
- No central change: the `.env.example` tag is enough. Setting `features.claude: true` for health-log in `sirloinbh/project-standards` `registry/projects.json` would add the same key and is optional for keeping the registry accurate.

## After the merge

The next deploy reads the shared key. If the server role cannot read `/sirloinbh/shared/anthropic-api-key`, the deploy prints a warning (the tag is not `@required`) and estimates stay "No estimate"; nothing else breaks.

## Verification

- `npm run check` (see the PR).
