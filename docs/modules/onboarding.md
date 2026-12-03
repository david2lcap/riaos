# Client Onboarding

**Status:** preview (phase 1) · **Module id:** `onboarding` · **Custodian:** Schwab

Collects everything needed to open Schwab accounts, mostly from the client through a secure link. Keeps a
live checklist of what's missing, executes the investment management agreement (IMA), and produces an
opening packet for ops.

## Flow

```
advisor creates case ─► adds people + accounts ─► sends client link
                                                     │
          client fills in personal info, beneficiaries, funding, profile, trusted contact
                                                     │
                      client submits (blocked until required items are done)
                                                     │  ► review task created for the advisor
advisor reviews ─► (optional) returns to client to fix ─► sends IMA ─► IMA signed
                                                     │
                       opening packet generated ─► ops opens accounts at Schwab
                                                     │
                        account numbers recorded ─► case complete (client link stops working)
```

Statuses: `collecting` → `in-review` → `agreement-out` → `ready-to-open` → `submitted` → `complete`
(or `cancelled`).

## What's collected

| Area | Details |
|---|---|
| People (owners and trustees) | Legal name, DOB (must be 18+), SSN, email, phone, residential address (no PO box), mailing address, citizenship, marital status, employment/employer/occupation, FINRA/exchange and public-company affiliations, political exposure, government ID (checked for expiry) |
| Accounts | Individual, joint (with tenancy type), Traditional/Roth/Rollover/SEP IRA, trust |
| Beneficiaries | Primary and contingent. Shares must total 100% per designation. A missing IRA beneficiary is flagged as a recommendation, not a blocker |
| Trust | Name, date established, TIN, trustees (who go through full identity checks), revocable, governing state |
| Funding | ACAT transfer (firm, account number, full/partial), rollover, ACH, check, wire |
| Investment profile | Objective, risk tolerance, time horizon, liquidity needs, experience, income, net worth, liquid net worth, tax bracket, source of funds |
| Trusted contact | FINRA Rule 4512: either named, or explicitly declined |

These requirements are based on what custodians typically ask for in new advisory accounts (customer
identification, suitability, FINRA 4512). **Check them against Schwab's current account applications
before going live.** They're all in one place: `modules/onboarding/src/requirements.ts`.

## Security

- SSNs, TINs, government ID numbers and outside account numbers are **encrypted per field** (AES-256-GCM).
  API responses only ever show `{ provided: true, last4 }`.
- The encryption key comes from the `RIAOS_FIELD_KEY` secret (base64 of 32 bytes). Generate one with
  `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`. Production refuses to start
  without it. In development a throwaway key is used, with a warning.
- The audit log records *which fields* changed and who changed them, never the values. Client actions are
  recorded as `client:<caseId>`.
- Client links are 256-bit random tokens. Only a SHA-256 hash is stored. Links expire (14 days by default),
  can be revoked, and stop working when the case completes or is cancelled.
- Clients can only edit while the case is `collecting`. They can't change account types or owners.
- The opening packet is the only output with full values. Generating it is audited.

> ⚠️ Not production-ready yet: storage is in memory and advisor routes use a placeholder header instead
> of real login. Both are in Phase 1 of the roadmap.

## Providers

| Port | Providers today | Planned |
|---|---|---|
| `onboarding.store` | `memory` | `postgres` |
| `onboarding.agreement` | `manual` (signed outside RIAos; the advisor records it) | `docusign` |
| `onboarding.custodian` | `schwab-packet` (structured packet for ops) | `schwab-api` (direct digital account open, if Schwab grants API access) |

## API

Advisor routes are under `/api/onboarding/cases`:

| Method | Path | |
|---|---|---|
| GET / POST | `/cases` | List (`?status=&advisorId=`) / create `{ householdName }` |
| GET | `/cases/:id` | Case (masked) |
| GET | `/cases/:id/checklist` | What's missing |
| POST / PATCH / DELETE | `/cases/:id/people[/:personId]` | People |
| POST / PATCH / DELETE | `/cases/:id/accounts[/:accountId]` | Accounts, beneficiaries, trust, funding |
| PUT | `/cases/:id/profile`, `/cases/:id/trusted-contact` | |
| POST / DELETE | `/cases/:id/invite` | Create (returns the token once) / revoke the client link |
| POST | `/cases/:id/return-to-client` | Reopen for client edits |
| POST | `/cases/:id/agreement`, `/agreement/refresh`, `/agreement/mark-signed` | IMA |
| POST | `/cases/:id/packet` | Opening packet (full values) |
| POST | `/cases/:id/opened` | `{ custodianAccountNumbers: { [accountId]: "..." } }` |
| POST | `/cases/:id/cancel` | |

Client routes are under `/api/onboarding/client/:token`: `GET`, `GET /checklist`, `POST /people`,
`PATCH /people/:id`, `PATCH /accounts/:id`, `PUT /profile`, `PUT /trusted-contact`, `POST /submit`.

Events: `onboarding.case.created`, `.case.client-submitted`, `.agreement.signed`, `.case.submitted`,
`.case.completed` (includes the new account numbers, so a future CRM or portfolio module can pick them up).

## Phase 2: full financial onboarding

Collect everything needed for financial planning, tax, insurance and estate work in the same client link:

- **Document requests:** tax returns (2 years), pay stubs, retirement plan and HSA statements, outside
  brokerage and bank statements, mortgage/loan statements, P&C and umbrella declarations pages, life,
  disability and LTC policies, wills, trusts, POAs, healthcare directives, business entity documents.
- Each request has a status (requested → uploaded → reviewed) and a due date. Documents are stored through a
  `documents` port (native S3, Box, Dropbox, Google Drive, SharePoint).
- **Structured intake:** goals, expenses, Social Security estimates, employer benefits, insurance
  inventory, estate-plan inventory (with signed dates), key professionals (CPA, attorney, insurance agent).
- **AI extraction:** pull figures from uploaded statements and returns into the intake for the advisor to
  confirm, so the client doesn't have to type them.
- Hands off to the Planning module when it exists (or exports to RightCapital in the meantime).
