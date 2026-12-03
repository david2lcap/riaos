# RIAos

The working hub for the AI-assisted financial advisor and their clients.

RIAos covers the whole practice: portfolio accounting, daily reminders, tasks, email, client onboarding,
financial planning, CRM, billing, firm pay and compliance. It's built from **modules** that can each be
turned on, turned off, or backed by a tool the firm already uses. A firm can switch over one area at a time
and stay on Wealthbox, Black Diamond, RightCapital and the rest until each RIAos module is ready to take over.

## Modules

| Module | Id | Status | Takes over from |
|---|---|---|---|
| Tasks | `tasks` | preview | Wealthbox tasks |
| Daily Reminders | `reminders` | preview | — |
| Client Onboarding | `onboarding` | preview | — · [docs](docs/modules/onboarding.md) |
| CRM | `crm` | planned | Wealthbox |
| Email | `email` | planned | — |
| Portfolio Accounting | `portfolio-accounting` | planned | Black Diamond |
| Financial Planning | `planning` | planned | RightCapital |
| Billing | `billing` | planned | Black Diamond billing |
| Firm Pay | `compensation` | planned | — |
| Compliance | `compliance` | planned | — |

*Planned* means the module's contract (data types and ports) is defined but it isn't built yet, so it
can't be enabled. The audit trail is always on: it lives in the core, not in a module.

## Quick start

Requires Node 22+ and pnpm 10.

```bash
pnpm install
pnpm check      # typecheck + tests
pnpm dev        # API on http://localhost:4000
```

Try it:

```bash
curl localhost:4000/api/modules
curl -X POST localhost:4000/api/tasks -H 'content-type: application/json' -H 'x-riaos-user: me' \
  -d '{"title":"Q4 review prep","dueDate":"2026-12-05","assigneeId":"me"}'
curl "localhost:4000/api/reminders/daily?userId=me"
curl localhost:4000/api/audit/verify
```

The [onboarding docs](docs/modules/onboarding.md) walk through a full account-opening flow.

## Turning modules on and off

Everything is set in [`riaos.config.ts`](riaos.config.ts):

```ts
modules: {
  tasks:     { enabled: true, providers: { store: "memory" } },
  reminders: { enabled: true, settings: { lookAheadDays: 3 } },
  crm:       { enabled: true, providers: { records: "wealthbox" } }, // keep Wealthbox as the CRM for now
}
```

RIAos checks this file when it starts. If something is wrong, such as a module that needs another module
that's turned off, or a provider that doesn't exist, it won't start and lists every problem at once.

## Layout

```
packages/core/   the kernel: module contract, registry, ports/providers, events, audit log
modules/<id>/    one package per module
apps/api/        HTTP server that mounts the enabled modules' routes
riaos.config.ts  the firm's module and provider choices
docs/            architecture, roadmap, decision records
```

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) and [docs/ROADMAP.md](docs/ROADMAP.md).
