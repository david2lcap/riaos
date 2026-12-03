# Roadmap

Ordered to go where the value is and to unblock later modules. Each phase ends with something a firm can use.

## Phase 0 — Foundation ✅
- Module kernel: registry, ports/providers, events, hash-chained audit log
- API server, firm config
- Tasks and Daily Reminders (reference modules)

## Phase 0.5 — Client Onboarding ✅ (preview)
- Schwab account-opening intake through a secure client link, with a live checklist of what's missing
- Encrypted SSNs and account numbers, IMA execution (manual for now), Schwab opening packet
- Client portal: guided, mobile-friendly form with checks at every step and an optional selfie at the end
- Advisor workspace: case list, new onboarding, case page with next steps, Schwab packet, fill in for client
- Next: real sign-in and storage, DocuSign, then phase 2 (documents for planning, tax, P&C, estate). See
  [docs/modules/onboarding.md](modules/onboarding.md)

## Phase 1 — Platform essentials
- Postgres persistence (`postgres` providers for task store and audit log)
- Authentication and roles
- Web app shell (advisor workspace) with navigation based on enabled modules
- Background job runner

## Phase 2 — Client relationship (replaces Wealthbox)
- CRM native: households, contacts, relationships, notes timeline
- Wealthbox adapter + one-time importer
- Email: Gmail / Outlook mailbox, auto-link threads to households, AI drafts for approval
- Reminders: birthdays, RMDs, review cadence from CRM

## Phase 3 — Portfolio (replaces Black Diamond)
- Custodian feeds (Schwab first), reconciliation, positions, cost basis
- Performance: TWR (gross/net), IRR, benchmarks
- Client reporting and portal
- Billing: fee schedules, householding, billing runs, custodian fee files
- Firm Pay: payout rules and statements

## Phase 4 — Planning (replaces RightCapital)
- Planning engine: cash flow, retirement projections, Monte Carlo
- Onboarding phase 2: document collection and structured intake for planning, tax, insurance, estate

## Phase 5 — Compliance
- Marketing and correspondence review queue
- WORM archive, Form ADV delivery tracking, code-of-ethics attestations

## Open questions
- Which AdvisorBob features does the firm rely on? They need to be mapped onto modules.
- Which other products are in scope to replace ("and more")?
- Which custodian(s) to support first?
- One deployment per firm, or multi-firm SaaS?
