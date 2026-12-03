import { randomUUID } from "node:crypto";
import { HttpError } from "@riaos/core";
import type { z } from "zod";
import type { AccountOpening, AgreementSigner, OnboardingStore, OpeningPacket, RevealedCase } from "./ports.js";
import { evaluate, kycPeople, personLabel, type Checklist } from "./requirements.js";
import type { accountPatch, newAccountInput, newCaseInput, openedInput, PersonInput, profileInput, sendAgreementInput, trustedContactInput } from "./schemas.js";
import { hashToken, mapSealed, mask, newInviteToken, type FieldCipher } from "./sealing.js";
import type { AccountRecord, CaseStatus, OnboardingCase, OnboardingCaseView, PersonRecord, SealedValue } from "./types.js";

export interface OnboardingSettings {
  minimumAge: number;
  inviteTtlDays: number;
  agreementTemplateId: string;
  defaultFeeSchedule?: string;
  firmSigner?: { name: string; email: string };
  /** Client links are `${clientPortalUrl}/${token}` when set. */
  clientPortalUrl?: string;
}

export interface ServiceDeps {
  store: OnboardingStore;
  signer: AgreementSigner;
  opening: AccountOpening;
  cipher: FieldCipher;
  /** Name of the configured agreement provider, recorded on the case. */
  signerProvider: string;
  settings: OnboardingSettings;
  firmName: string;
  today(): string;
  now(): Date;
  audit(e: { actor: string; action: string; subject: string; data?: unknown }): Promise<void>;
  publish(type: string, payload: unknown, actor: string): Promise<void>;
  /** Called after a client submits; used to create a review task when the tasks module is on. */
  onClientSubmitted?(c: OnboardingCase): Promise<void>;
}

type Who = "advisor" | "client";

export const MAX_SELFIE_BYTES = 1_000_000;

const ADVISOR_EDITABLE: CaseStatus[] = ["collecting", "in-review", "agreement-out", "ready-to-open"];
const CLIENT_EDITABLE: CaseStatus[] = ["collecting"];

export class OnboardingService {
  constructor(private d: ServiceDeps) {}

  // ---------------------------------------------------------------- reading

  async load(id: string): Promise<OnboardingCase> {
    const c = await this.d.store.get(id);
    if (!c) throw new HttpError(404, "Onboarding case not found");
    return c;
  }

  /** Resolves a client invite token. Same error for unknown, expired and revoked tokens. */
  async loadByToken(token: string): Promise<OnboardingCase> {
    const c = await this.d.store.findByInviteHash(hashToken(token));
    if (!c || !c.invite || c.invite.expiresAt < this.d.now().toISOString() || c.status === "cancelled") {
      throw new HttpError(404, "This link is invalid or has expired. Please contact your advisor.");
    }
    return c;
  }

  /** Case views plus a checklist summary, for the advisor's case list. */
  list(filter: { status?: string; advisorId?: string }) {
    return this.d.store.list(filter).then((cs) =>
      cs.map((c) => {
        const cl = this.checklist(c);
        return { ...this.view(c), progress: { informationComplete: cl.informationComplete, readyToOpen: cl.readyToOpen, outstanding: cl.outstanding } };
      }),
    );
  }

  view(c: OnboardingCase): OnboardingCaseView {
    const { invite, selfie, ...rest } = c;
    const v = mapSealed<OnboardingCaseView>(rest, mask);
    if (selfie) v.selfie = { provided: true, takenAt: selfie.takenAt };
    if (invite) v.invite = { active: invite.expiresAt >= this.d.now().toISOString(), expiresAt: invite.expiresAt };
    return v;
  }

  checklist(c: OnboardingCase): Checklist {
    return evaluate(c, { asOf: this.d.today(), minimumAge: this.d.settings.minimumAge });
  }

  // ---------------------------------------------------------------- lifecycle

  async create(input: z.infer<typeof newCaseInput>, actor: string): Promise<OnboardingCase> {
    const at = this.d.now().toISOString();
    const c: OnboardingCase = {
      id: randomUUID(),
      householdName: input.householdName,
      advisorId: input.advisorId ?? actor,
      crmHouseholdId: input.crmHouseholdId,
      custodian: "schwab",
      status: "collecting",
      people: [],
      accounts: [],
      profile: {},
      agreement: { status: "not-sent" },
      createdAt: at,
      updatedAt: at,
    };
    await this.d.store.insert(c);
    await this.d.audit({ actor, action: "case.created", subject: subj(c), data: { householdName: c.householdName, advisorId: c.advisorId } });
    await this.d.publish("onboarding.case.created", { caseId: c.id, householdName: c.householdName }, actor);
    return c;
  }

  async cancel(c: OnboardingCase, actor: string) {
    if (c.status === "complete" || c.status === "cancelled") throw new HttpError(409, `Case is already ${c.status}`);
    c.status = "cancelled";
    delete c.invite;
    return this.commit(c, actor, "case.cancelled");
  }

  // ---------------------------------------------------------------- intake edits

  async addPerson(c: OnboardingCase, input: PersonInput, actor: string, who: Who) {
    this.assertEditable(c, who);
    const p: PersonRecord = { id: randomUUID() };
    const fields = this.applyPerson(p, input);
    c.people.push(p);
    return this.commit(c, actor, "person.added", { personId: p.id, fields });
  }

  async updatePerson(c: OnboardingCase, personId: string, input: PersonInput, actor: string, who: Who) {
    this.assertEditable(c, who);
    const p = c.people.find((x) => x.id === personId);
    if (!p) throw new HttpError(404, "Person not found on this case");
    const fields = this.applyPerson(p, input);
    return this.commit(c, actor, "person.updated", { personId, fields });
  }

  async removePerson(c: OnboardingCase, personId: string, actor: string) {
    this.assertEditable(c, "advisor");
    if (!c.people.some((p) => p.id === personId)) throw new HttpError(404, "Person not found on this case");
    const usedBy = c.accounts.filter((a) => a.ownerIds.includes(personId) || a.trust?.trusteeIds.includes(personId));
    if (usedBy.length) throw new HttpError(409, "Remove this person from their accounts first", { accountIds: usedBy.map((a) => a.id) });
    c.people = c.people.filter((p) => p.id !== personId);
    return this.commit(c, actor, "person.removed", { personId });
  }

  async addAccount(c: OnboardingCase, input: z.infer<typeof newAccountInput>, actor: string) {
    this.assertEditable(c, "advisor");
    const a: AccountRecord = { id: randomUUID(), type: input.type, ownerIds: [], beneficiaries: [] };
    const fields = this.applyAccount(c, a, input);
    c.accounts.push(a);
    return this.commit(c, actor, "account.added", { accountId: a.id, type: a.type, fields });
  }

  async updateAccount(c: OnboardingCase, accountId: string, input: z.infer<typeof accountPatch>, actor: string, who: Who) {
    this.assertEditable(c, who);
    const a = c.accounts.find((x) => x.id === accountId);
    if (!a) throw new HttpError(404, "Account not found on this case");
    if (who === "client") {
      // Clients fill in trust details but can't change who the trustees are.
      if (input.trust) input = { ...input, trust: { ...input.trust, trusteeIds: a.trust?.trusteeIds ?? [] } };
      if (input.type !== undefined || input.ownerIds !== undefined) throw new HttpError(403, "Account type and owners are set by your advisor");
    }
    const fields = this.applyAccount(c, a, input);
    return this.commit(c, actor, "account.updated", { accountId, fields });
  }

  async removeAccount(c: OnboardingCase, accountId: string, actor: string) {
    this.assertEditable(c, "advisor");
    if (!c.accounts.some((a) => a.id === accountId)) throw new HttpError(404, "Account not found on this case");
    c.accounts = c.accounts.filter((a) => a.id !== accountId);
    return this.commit(c, actor, "account.removed", { accountId });
  }

  async setProfile(c: OnboardingCase, input: z.infer<typeof profileInput>, actor: string, who: Who) {
    this.assertEditable(c, who);
    c.profile = { ...c.profile, ...input };
    return this.commit(c, actor, "profile.updated", { fields: Object.keys(input) });
  }

  async setTrustedContact(c: OnboardingCase, input: z.infer<typeof trustedContactInput>, actor: string, who: Who) {
    this.assertEditable(c, who);
    c.trustedContact = input;
    return this.commit(c, actor, "trusted-contact.updated", { declined: input.declined });
  }

  // ---------------------------------------------------------------- client invite

  async createInvite(c: OnboardingCase, actor: string) {
    if (!CLIENT_EDITABLE.includes(c.status)) throw new HttpError(409, `Can't invite the client while the case is ${c.status}`);
    const { token, hash } = newInviteToken();
    const expires = new Date(this.d.now().getTime() + this.d.settings.inviteTtlDays * 86_400_000).toISOString();
    c.invite = { tokenHash: hash, expiresAt: expires };
    await this.commit(c, actor, "invite.created", { expiresAt: expires });
    const base = this.d.settings.clientPortalUrl?.replace(/\/$/, "");
    return { token, expiresAt: expires, url: base ? `${base}/${token}` : undefined };
  }

  async revokeInvite(c: OnboardingCase, actor: string) {
    if (!c.invite) throw new HttpError(409, "No active invite");
    delete c.invite;
    return this.commit(c, actor, "invite.revoked");
  }

  async clientSubmit(c: OnboardingCase, actor: string) {
    if (c.status !== "collecting") throw new HttpError(409, "This information has already been submitted");
    const checklist = this.checklist(c);
    if (!checklist.informationComplete) {
      throw new HttpError(409, "Some required information is still missing", checklist.items.filter((i) => i.severity === "required" && i.section !== "agreement"));
    }
    c.status = "in-review";
    c.submittedAt = this.d.now().toISOString();
    await this.commit(c, actor, "case.client-submitted");
    await this.d.publish("onboarding.case.client-submitted", { caseId: c.id, householdName: c.householdName, advisorId: c.advisorId }, actor);
    await this.d.onClientSubmitted?.(c);
    return c;
  }

  /** Optional selfie. Allowed until the case completes, so clients can add it after submitting. */
  async setSelfie(c: OnboardingCase, input: { image: string }, actor: string) {
    if (c.status === "complete" || c.status === "cancelled") throw new HttpError(409, "This onboarding is closed");
    const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]+=*)$/.exec(input.image);
    if (!m) throw new HttpError(400, "Selfie must be a JPEG, PNG or WebP image");
    const bytes = Math.floor((m[2]!.length * 3) / 4);
    if (bytes > MAX_SELFIE_BYTES) throw new HttpError(413, "That photo is too large");
    c.selfie = { contentType: m[1]!, data: m[2]!, takenAt: this.d.now().toISOString() };
    return this.commit(c, actor, "selfie.added", { bytes });
  }

  async removeSelfie(c: OnboardingCase, actor: string) {
    if (!c.selfie) throw new HttpError(404, "No selfie on file");
    delete c.selfie;
    return this.commit(c, actor, "selfie.removed");
  }

  /** Advisor sends the case back to the client to fix or add something. */
  async returnToClient(c: OnboardingCase, actor: string) {
    if (c.status !== "in-review") throw new HttpError(409, "Only cases in review can be returned to the client");
    c.status = "collecting";
    return this.commit(c, actor, "case.returned-to-client");
  }

  // ---------------------------------------------------------------- agreement

  async sendAgreement(c: OnboardingCase, input: z.infer<typeof sendAgreementInput>, actor: string) {
    if (!["collecting", "in-review"].includes(c.status)) throw new HttpError(409, `Can't send the agreement while the case is ${c.status}`);
    const checklist = this.checklist(c);
    if (!checklist.informationComplete) {
      throw new HttpError(409, "Finish the client information before sending the agreement", checklist.items.filter((i) => i.severity === "required" && i.section !== "agreement"));
    }
    const ids = kycPeople(c);
    const signers = c.people.filter((p) => ids.has(p.id)).map((p) => ({ personId: p.id, name: personLabel(p), email: p.email! }));
    const feeSchedule = input.feeSchedule ?? this.d.settings.defaultFeeSchedule;
    const { envelopeId } = await this.d.signer.send({
      caseId: c.id,
      householdName: c.householdName,
      templateId: this.d.settings.agreementTemplateId,
      feeSchedule,
      signers,
      firmSigner: this.d.settings.firmSigner,
      fields: {
        firmName: this.d.firmName,
        householdName: c.householdName,
        clientNames: signers.map((s) => s.name).join(" and "),
        accounts: c.accounts.map((a) => a.nickname ?? a.type).join(", "),
        feeSchedule: feeSchedule ?? "",
        date: this.d.today(),
      },
    });
    c.agreement = { status: "sent", envelopeId, provider: this.d.signerProvider, feeSchedule, sentAt: this.d.now().toISOString() };
    c.status = "agreement-out";
    return this.commit(c, actor, "agreement.sent", { envelopeId, feeSchedule, signers: signers.map((s) => s.personId) });
  }

  /** Pulls the latest signature status from the provider. */
  async refreshAgreement(c: OnboardingCase, actor: string) {
    if (!c.agreement.envelopeId) throw new HttpError(409, "No agreement has been sent");
    const status = await this.d.signer.status(c.agreement.envelopeId);
    return this.applyAgreementStatus(c, status, actor);
  }

  /** For agreements signed outside RIAos: the advisor records the signature. */
  async markAgreementSigned(c: OnboardingCase, actor: string) {
    if (!c.agreement.envelopeId || c.agreement.status !== "sent") throw new HttpError(409, "No agreement is out for signature");
    if (!this.d.signer.markSigned) throw new HttpError(400, "The configured signature provider tracks signatures itself; use refresh");
    await this.d.signer.markSigned(c.agreement.envelopeId);
    return this.refreshAgreement(c, actor);
  }

  private async applyAgreementStatus(c: OnboardingCase, status: OnboardingCase["agreement"]["status"], actor: string) {
    if (status === c.agreement.status) return c;
    c.agreement.status = status;
    if (status === "signed") {
      c.agreement.signedAt = this.d.now().toISOString();
      if (c.status === "agreement-out") c.status = "ready-to-open";
    } else if (status === "declined" || status === "voided") {
      if (c.status === "agreement-out") c.status = "in-review";
    }
    await this.commit(c, actor, `agreement.${status}`, { envelopeId: c.agreement.envelopeId });
    if (status === "signed") await this.d.publish("onboarding.agreement.signed", { caseId: c.id }, actor);
    return c;
  }

  // ---------------------------------------------------------------- opening

  async generatePacket(c: OnboardingCase, actor: string): Promise<OpeningPacket> {
    if (c.status !== "ready-to-open" && c.status !== "submitted") throw new HttpError(409, `Case isn't ready to open (status: ${c.status})`);
    const checklist = this.checklist(c);
    if (!checklist.readyToOpen) throw new HttpError(409, "Case has outstanding required items", checklist.items.filter((i) => i.severity === "required"));
    const { invite: _invite, ...rest } = c;
    const revealed = mapSealed<RevealedCase>(rest, (s: SealedValue) => this.d.cipher.open(s));
    const packet = await this.d.opening.buildPacket(revealed);
    const first = c.status === "ready-to-open";
    c.status = "submitted";
    // Record that unmasked data left the system, and to whom. Never log the values.
    await this.commit(c, actor, "packet.generated", { custodian: packet.custodian, accountIds: packet.accounts.map((a) => a.accountId), regenerated: !first });
    if (first) await this.d.publish("onboarding.case.submitted", { caseId: c.id, custodian: packet.custodian }, actor);
    return packet;
  }

  async recordOpened(c: OnboardingCase, input: z.infer<typeof openedInput>, actor: string) {
    if (c.status !== "submitted") throw new HttpError(409, "Generate the opening packet before recording opened accounts");
    const ids = new Set(c.accounts.map((a) => a.id));
    const given = Object.keys(input.custodianAccountNumbers);
    const unknown = given.filter((id) => !ids.has(id));
    const missing = [...ids].filter((id) => !given.includes(id));
    if (unknown.length || missing.length) throw new HttpError(400, "Give a custodian account number for each account on the case", { unknown, missing });
    c.custodianAccountNumbers = input.custodianAccountNumbers;
    c.status = "complete";
    delete c.invite;
    await this.commit(c, actor, "case.completed", { accountIds: given });
    await this.d.publish(
      "onboarding.case.completed",
      {
        caseId: c.id,
        householdName: c.householdName,
        crmHouseholdId: c.crmHouseholdId,
        advisorId: c.advisorId,
        accounts: c.accounts.map((a) => ({ id: a.id, type: a.type, custodian: c.custodian, accountNumber: input.custodianAccountNumbers[a.id] })),
      },
      actor,
    );
    return c;
  }

  // ---------------------------------------------------------------- helpers

  private assertEditable(c: OnboardingCase, who: Who) {
    const allowed = who === "client" ? CLIENT_EDITABLE : ADVISOR_EDITABLE;
    if (!allowed.includes(c.status)) {
      throw new HttpError(409, who === "client" ? "This information has been submitted and can't be changed here. Please contact your advisor." : `Case can't be edited while ${c.status}`);
    }
  }

  private async commit(c: OnboardingCase, actor: string, action: string, data?: unknown) {
    c.updatedAt = this.d.now().toISOString();
    await this.d.store.save(c);
    await this.d.audit({ actor, action, subject: subj(c), data });
    return c;
  }

  /** Applies a person patch; returns the names of fields changed (never values). */
  private applyPerson(p: PersonRecord, input: PersonInput): string[] {
    const rec = p as unknown as Record<string, unknown>;
    const changed: string[] = [];
    for (const [k, v] of Object.entries(input)) {
      if (v === undefined) continue;
      changed.push(k);
      if (v === null) delete rec[k];
      else if (k === "ssn") p.ssn = this.d.cipher.seal(v as string);
      else if (k === "governmentId") {
        const { number, ...g } = v as NonNullable<PersonInput["governmentId"]>;
        const sealed = number ? this.d.cipher.seal(number) : p.governmentId?.number;
        if (!sealed) throw new HttpError(400, "ID number is required");
        p.governmentId = { ...g, number: sealed };
      } else rec[k] = v;
    }
    return changed;
  }

  private applyAccount(c: OnboardingCase, a: AccountRecord, input: z.infer<typeof accountPatch>): string[] {
    const changed: string[] = [];
    const seal = (v: string | undefined, keep: SealedValue | undefined) => (v ? this.d.cipher.seal(v) : keep);
    const people = new Set(c.people.map((p) => p.id));
    const checkPeople = (ids: string[]) => {
      const unknown = ids.filter((id) => !people.has(id));
      if (unknown.length) throw new HttpError(400, "Unknown person id(s) — add the person to the case first", { unknown });
    };

    for (const [k, v] of Object.entries(input)) {
      if (v === undefined) continue;
      changed.push(k);
      switch (k) {
        case "type":
          a.type = v as AccountRecord["type"];
          break;
        case "nickname":
          if (v === null) delete a.nickname;
          else a.nickname = v as string;
          break;
        case "ownerIds":
          checkPeople(v as string[]);
          a.ownerIds = [...new Set(v as string[])];
          break;
        case "jointTenancy":
          if (v === null) delete a.jointTenancy;
          else a.jointTenancy = v as AccountRecord["jointTenancy"];
          break;
        case "beneficiaries": {
          const prev = new Map(a.beneficiaries.map((b) => [b.id, b]));
          a.beneficiaries = (v as NonNullable<typeof input.beneficiaries>).map((b) => {
            const id = b.id ?? randomUUID();
            return { ...b, id, taxId: seal(b.taxId, prev.get(id)?.taxId) };
          });
          break;
        }
        case "trust": {
          if (v === null) {
            delete a.trust;
            break;
          }
          const t = v as NonNullable<typeof input.trust>;
          checkPeople(t.trusteeIds);
          a.trust = { ...t, tin: seal(t.tin, a.trust?.tin) };
          break;
        }
        case "funding": {
          if (v === null) {
            delete a.funding;
            break;
          }
          const f = v as NonNullable<typeof input.funding>;
          a.funding = { ...f, fromAccountNumber: seal(f.fromAccountNumber, a.funding?.fromAccountNumber) };
          break;
        }
      }
    }
    return changed;
  }
}

const subj = (c: OnboardingCase) => `onboarding-case:${c.id}`;
