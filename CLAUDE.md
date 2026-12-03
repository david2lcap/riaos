# RIAos — working notes for Claude

The working hub for AI-assisted financial advisors. TypeScript monorepo, pnpm workspaces, Node 22.

## Commands
- `pnpm check` runs typecheck and all tests. Run it before every commit.
- `pnpm dev` starts the API on :4000 (serves the built web app: advisor workspace at /advisor, client portal at /onboard).
- `pnpm build` builds the web app (`apps/client`); `pnpm dev:client` runs it with hot reload on :5173.
- `pnpm demo` seeds a made-up household on a running API and prints the client and advisor links.

## Rules
- Modules never import another module's internals. They use `ctx.port("<module>.<port>")`, events, or
  exported types only.
- Every state-changing route writes to the audit log (`ctx.audit`) and publishes a domain event named
  `<module>.<entity>.<verb>`.
- Outside systems (custodians, CRMs, mail, planning tools) go behind a port with a provider. No direct
  calls from a module's business logic.
- Validate request bodies with zod and throw `HttpError(400, ...)` on bad input.
- AI may draft, but sending email, submitting fee files or changing client records needs explicit human approval.
- Sensitive client identifiers (SSN, TIN, ID and account numbers) are encrypted per field (see
  `modules/onboarding/src/sealing.ts`), masked in responses, and never written to the audit log or to logs.
- Never commit secrets or real client data. Use made-up households in tests.
- New module: add `modules/<id>`, register it in `apps/api/src/modules.ts`, add it to `riaos.config.ts`
  (`enabled: false` until it's ready), and update the README table.
- The client portal imports `@riaos/module-onboarding/requirements`, `/schemas` and `/types`. Keep those
  files browser-safe: no Node imports.
