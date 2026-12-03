# ADR 0001: Modular kernel with ports and providers

**Status:** accepted · 2026-12-03

## Context
RIAos needs to replace several established products (Black Diamond, Wealthbox, RightCapital, AdvisorBob
and others). Firms can't switch everything at once, and different firms use different stacks.

## Decision
- TypeScript monorepo (pnpm workspaces): one language across the API, the web app and integrations.
- A small core kernel. Each feature area is its own module package with a manifest.
- Every external dependency sits behind a port interface. Providers are chosen per firm in config.
- Modules communicate through events and ports only, never by importing each other's internals.
- The audit trail is in core, so it can't be turned off.

## Consequences
- Turning a module on or off, or swapping a provider, is a config change that's checked at startup.
- Adapters for outside products are first-class, so migration can happen in steps.
- Defining contracts up front takes some effort, but each module can be built and tested on its own.
