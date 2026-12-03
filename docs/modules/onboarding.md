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

## Advisor workspace

`apps/client` also serves the advisor side at `/advisor` (loaded only when an advisor opens it).

- **Case list:** counts for active cases, cases waiting on you, and cases with the client; search; a
  My cases / Everyone toggle; status and progress for each case. It refreshes every 20 seconds.
- **New onboarding:** household name, people and accounts on one screen, checked before saving. Creating
  it makes a client link to copy. Or choose "Fill it in with them now" to go straight into the form.
- **Case page:** stage tracker, then a card with the next step for the case's status:
  - collecting: create, replace or revoke the client link.
  - in review: send the agreement (with an optional fee schedule), or send it back to the client.
  - agreement out: mark it signed.
  - ready to open: generate the Schwab opening packet. It opens masked, with a "show full numbers"
    toggle, Download JSON and Print. Generating it is logged.
  - submitted: enter the Schwab account numbers to close the case.

  Below the card: people (masked), accounts, the live checklist, and the activity history from the audit
  log. The client's selfie is the avatar.
- **Fill in for the client:** the same guided form the client uses, running against advisor routes. A
  banner makes clear every change is logged under the advisor's name.
- **Sign-in is a placeholder:** in development, advisors type a name and it's sent as `x-riaos-user`.
  Real SSO and roles come before any real client data goes in.

## Client portal

`apps/client` is the client-facing form (React + Vite). The API serves it at `/onboard/<token>`.

- **One question group per screen.** Each account holder gets four short steps (personal, contact, work and
  disclosures, photo ID), then one step per account, then the investment profile, trusted contact, and
  review. A progress rail shows on desktop and a progress bar on mobile. People can jump back to any step.
- **Checks at every step.** Input masks format SSNs, phones, dates and amounts as people type.
  Formats are checked on blur. When someone clicks Continue, the **same checklist code the server uses**
  (`requirements.ts`, imported straight into the browser) runs against their unsaved answers. So the form
  catches an owner under 18, a PO box home address, an expired ID, beneficiary shares that don't add up to
  100%, or liquid net worth above total net worth before anything is sent, and it can never disagree with
  the server. Each step saves when the client continues, and the server validates again.
- **Sensitive values:** once saved, SSNs and ID and account numbers show as `•••-••-6789` with a
  "Change" link. They're never sent back to the browser.
- **Review:** a summary of every section with Edit links, a list of anything still missing with links to fix
  it, and a confirmation checkbox before submitting.
- **After submitting:** a "what happens next" timeline and an **optional selfie**. The camera opens with a
  3-2-1 countdown, the photo is cropped to a 512px square in the browser, and the client can retake or
  remove it. Phones without camera access fall back to the photo picker. The page says plainly that the
  photo isn't used for ID verification. The advisor fetches it from `GET /cases/:id/selfie`.
- Works on phones, follows the system light/dark setting, labels every field for screen readers, and uses
  `no-referrer` so the link token isn't leaked to other sites.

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
- The optional selfie must be a JPEG, PNG or WebP under 1 MB. Views only show that one exists; the image
  itself comes only from the advisor route. Production should move it to the documents store.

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
| GET | `/cases/:id/selfie` | The client's optional selfie |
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
`PATCH /people/:id`, `PATCH /accounts/:id` (details only: not type, owners or trustees), `PUT /profile`,
`PUT /trusted-contact`, `POST /submit`, `PUT` / `DELETE /selfie`.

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
