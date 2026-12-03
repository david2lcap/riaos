import type { Checklist } from "@riaos/module-onboarding/requirements";
import type { OnboardingCaseView } from "@riaos/module-onboarding/types";
import type { OpeningPacket } from "@riaos/module-onboarding/ports";
import { ApiError, type Api, type ClientCase } from "../lib/api";

export type AdvisorCase = OnboardingCaseView;
export type CaseListItem = AdvisorCase & {
  progress: { informationComplete: boolean; readyToOpen: boolean; outstanding: { required: number; recommended: number } };
};
export interface AuditEntry {
  seq: number;
  at: string;
  actor: string;
  action: string;
  data?: unknown;
}
export interface User {
  id: string;
  name: string;
}

const USER_KEY = "riaos.devUser";

/** Development sign-in only. Replaced by real authentication (OIDC) in the platform phase. */
export function loadUser(): User | null {
  try {
    const raw = localStorage.getItem(USER_KEY);
    return raw ? (JSON.parse(raw) as User) : null;
  } catch {
    return null;
  }
}
export function saveUser(u: User | null) {
  try {
    if (u) localStorage.setItem(USER_KEY, JSON.stringify(u));
    else localStorage.removeItem(USER_KEY);
  } catch {
    /* storage unavailable: sign-in lasts for this tab only */
  }
}

export function createAdvisorApi(user: User) {
  async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
    let res: Response;
    try {
      res = await fetch(path, {
        method,
        headers: { "x-riaos-user": user.id, ...(body === undefined ? {} : { "content-type": "application/json" }) },
        body: body === undefined ? undefined : JSON.stringify(body),
        cache: "no-store",
      });
    } catch {
      throw new ApiError(0, "Can't reach the server.");
    }
    const data = await res.json().catch(() => null);
    if (!res.ok) throw new ApiError(res.status, data?.error ?? `Request failed (${res.status})`, data?.details);
    return data as T;
  }
  const c = (id: string) => `/api/onboarding/cases/${id}`;

  const api = {
    firm: () => call<{ name: string; timeZone: string }>("GET", "/api/firm"),
    list: (q: { advisorId?: string } = {}) =>
      call<CaseListItem[]>("GET", `/api/onboarding/cases${q.advisorId ? `?advisorId=${encodeURIComponent(q.advisorId)}` : ""}`),
    create: (body: { householdName: string }) => call<AdvisorCase>("POST", "/api/onboarding/cases", body),
    get: (id: string) => call<AdvisorCase>("GET", c(id)),
    checklist: (id: string) => call<Checklist>("GET", `${c(id)}/checklist`),
    addPerson: (id: string, body: unknown) => call<AdvisorCase>("POST", `${c(id)}/people`, body),
    updatePerson: (id: string, pid: string, body: unknown) => call<AdvisorCase>("PATCH", `${c(id)}/people/${pid}`, body),
    removePerson: (id: string, pid: string) => call<AdvisorCase>("DELETE", `${c(id)}/people/${pid}`),
    addAccount: (id: string, body: unknown) => call<AdvisorCase>("POST", `${c(id)}/accounts`, body),
    updateAccount: (id: string, aid: string, body: unknown) => call<AdvisorCase>("PATCH", `${c(id)}/accounts/${aid}`, body),
    removeAccount: (id: string, aid: string) => call<AdvisorCase>("DELETE", `${c(id)}/accounts/${aid}`),
    setProfile: (id: string, body: unknown) => call<AdvisorCase>("PUT", `${c(id)}/profile`, body),
    setTrustedContact: (id: string, body: unknown) => call<AdvisorCase>("PUT", `${c(id)}/trusted-contact`, body),
    invite: (id: string) => call<{ token: string; url?: string; expiresAt: string }>("POST", `${c(id)}/invite`),
    revokeInvite: (id: string) => call<AdvisorCase>("DELETE", `${c(id)}/invite`),
    returnToClient: (id: string) => call<AdvisorCase>("POST", `${c(id)}/return-to-client`),
    sendAgreement: (id: string, feeSchedule?: string) => call<AdvisorCase>("POST", `${c(id)}/agreement`, feeSchedule ? { feeSchedule } : {}),
    refreshAgreement: (id: string) => call<AdvisorCase>("POST", `${c(id)}/agreement/refresh`),
    markSigned: (id: string) => call<AdvisorCase>("POST", `${c(id)}/agreement/mark-signed`),
    packet: (id: string) => call<OpeningPacket>("POST", `${c(id)}/packet`),
    opened: (id: string, custodianAccountNumbers: Record<string, string>) => call<AdvisorCase>("POST", `${c(id)}/opened`, { custodianAccountNumbers }),
    cancel: (id: string) => call<AdvisorCase>("POST", `${c(id)}/cancel`),
    selfie: (id: string) => call<{ dataUrl: string; takenAt: string }>("GET", `${c(id)}/selfie`),
    audit: (id: string) => call<AuditEntry[]>("GET", `/api/audit?subject=${encodeURIComponent(`onboarding-case:${id}`)}`),

    /** The client wizard's API, pointed at advisor routes, so advisors can fill in on a client's behalf. */
    intake(id: string, firmName: string): Api {
      const withFirm = (v: AdvisorCase) => ({ ...v, firm: { name: firmName } }) as unknown as ClientCase;
      const unsupported = () => Promise.reject(new ApiError(400, "Not available in advisor mode"));
      return {
        get: () => api.get(id).then(withFirm),
        checklist: () => api.checklist(id),
        updatePerson: (pid, body) => api.updatePerson(id, pid, body).then(withFirm),
        updateAccount: (aid, body) => api.updateAccount(id, aid, body).then(withFirm),
        setProfile: (body) => api.setProfile(id, body).then(withFirm),
        setTrustedContact: (body) => api.setTrustedContact(id, body).then(withFirm),
        submit: unsupported,
        setSelfie: unsupported,
        removeSelfie: unsupported,
      };
    },
  };
  return api;
}

export type AdvisorApi = ReturnType<typeof createAdvisorApi>;
