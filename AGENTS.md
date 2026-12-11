# Bilisound

Third-party Bilibili audio client. pnpm monorepo:

- `apps/mobile` — Expo app for iOS, Android and Web; the only client.
- `apps/server-cf` — Cloudflare Worker that proxies Bilibili for the Web build.
- `packages/sdk` — Bilibili API client. `packages/player` — Expo native audio module.

## Verify

- `pnpm check` runs lint, typecheck and tests. Architecture rules live in ESLint and tests; when one fails, its message says why — fix the code rather than the rule.
- Targeted runs: `pnpm -C apps/mobile exec jest <path>`, `pnpm -C apps/mobile exec eslint <files>`.
- Report what passed, what ran but was blocked (with the error), and what did not run.

## Not machine-checked

- Maintenance mode: bug fixes, compatibility and player lifecycle work. Keep changes local; no rewrites or new UI stacks.
- Never run `npx gluestack-ui upgrade` or `add`: they overwrite the local `components/ui` customizations.
- Commands that never exit (`expo start`, `wrangler dev`, `jest --watch`) run in the background with a timeout.
- Temporary files (screenshots, logs, bundles) go in `.temp/`, not `/tmp`.
- Device debugging starts with `pnpm -C apps/mobile run agent:android:doctor`.
- Android builds need JDK 21. Commits follow Conventional Commits.
- `agent-doc/devlogs/` is a frozen history of past changes, not current behaviour: do not read or search it unless the user asks you to research past work.
