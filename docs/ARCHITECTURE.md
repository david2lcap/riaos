# Architecture

## Goals

1. **Modular.** Each area of the practice is a module that can be turned on or off, and modules can be added
   without touching the others.
2. **Replace gradually.** Every capability that an outside product provides today sits behind a *port*, so a
   firm can keep using the outside product (through an adapter) until the native RIAos version is ready.
3. **Compliance by default.** Every state change is written to a tamper-evident audit trail, whichever
   modules are enabled.
4. **AI-assisted, human-approved.** AI drafts emails, notes and plans and points out issues. A person approves
   anything that reaches a client, a custodian or the books.

## Core concepts

### Module
A package that exports a `RiaModule`: a **manifest** (id, status, dependencies, ports, settings schema),
optional **providers**, and a `register(ctx)` hook. See `packages/core/src/module.ts`.

- `dependsOn`: hard requirements. RIAos refuses to start if a module needs one that's turned off.
- `integratesWith`: soft links. The module checks `ctx.isEnabled("crm")` before using it.
- `status`: `stable`, `preview` or `planned`. Planned modules can't be enabled.

### Port and provider
A **port** is a capability a module needs from somewhere, such as a store, an outside system or a data feed.
It's defined as a TypeScript interface. A **provider** implements it. The firm's config picks the provider
for each port:

```
crm.records                    -> native | wealthbox | redtail | salesforce
portfolio-accounting.custodian-feed -> schwab | fidelity | pershing | altruist | blackdiamond
planning.engine                -> native | rightcapital | moneyguide
email.mailbox                  -> gmail | outlook
billing.fee-debit              -> schwab | fidelity | pershing | manual-invoice
compensation.payroll           -> quickbooks | gusto | export-csv
compliance.archive             -> native-s3-object-lock | smarsh | global-relay
onboarding.esign / custodian   -> docusign | schwab | fidelity | pershing
```

Other modules reach a port by its full id (`ctx.port("tasks.store")`). They never import another module's
internals.

### Events
Modules publish domain events (`tasks.task.completed`) on the in-process `EventBus` and react to each
other's events. Because modules communicate through events, turning one off never breaks the others.
Subscriptions can use wildcards (`crm.*`).

### Audit log
`AuditLog` in core is append-only and hash-chained (SHA-256). Each entry's hash covers the hash before it,
so editing or deleting history is caught by `verify()` (`GET /api/audit/verify`). It's aimed at SEC Rule
204-2 books-and-records requirements. Production will use an append-only Postgres table, with periodic
anchoring to WORM storage through `compliance.archive`.

### Routes
Modules declare routes that don't depend on any web framework. `apps/api` mounts them at
`/api/<moduleId>/...` on Fastify. That keeps modules portable and makes them easy to test.

## Boot sequence

1. Load `riaos.config.ts`.
2. `resolvePlan` validates the config (unknown modules, missing dependencies, planned modules, settings,
   providers, cycles) and puts the enabled modules in dependency order.
3. For each module in order: create its providers, then call `register(ctx)`.
4. The API mounts the routes that were collected.

## Not decided yet

- **Persistence:** Postgres (with Drizzle or Kysely). Stores are ports, so this is a provider swap rather than a rewrite.
- **Auth:** SSO via OIDC, with role-based access for advisors, ops, compliance and clients. The `x-riaos-user` header is a dev placeholder.
- **Web app:** advisor workspace and client portal (Next.js), driven by `/api/modules` so the navigation only shows enabled modules.
- **Multi-tenancy:** one deployment per firm vs. shared, firm-scoped data.
- **Job runner:** nightly custodian imports, billing runs, reminder delivery.
