import type { Checklist } from "@riaos/module-onboarding/requirements";
import type { OnboardingCaseView } from "@riaos/module-onboarding/types";

export type ClientCase = Omit<OnboardingCaseView, "advisorId" | "crmHouseholdId" | "invite" | "custodianAccountNumbers"> & {
  firm: { name: string };
};

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public details?: unknown,
  ) {
    super(message);
  }
}

export function tokenFromPath(pathname = typeof window === "undefined" ? "" : window.location.pathname): string | undefined {
  const m = /\/onboard\/([A-Za-z0-9_-]{20,})\/?$/.exec(pathname);
  return m?.[1];
}

export function createApi(token: string) {
  const base = `/api/onboarding/client/${encodeURIComponent(token)}`;

  async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
    let res: Response;
    try {
      res = await fetch(base + path, {
        method,
        headers: body === undefined ? {} : { "content-type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
        cache: "no-store",
        credentials: "omit",
      });
    } catch {
      throw new ApiError(0, "We couldn't reach the server. Check your connection and try again.");
    }
    const data = res.status === 204 ? null : await res.json().catch(() => null);
    if (!res.ok) throw new ApiError(res.status, data?.error ?? "Something went wrong", data?.details);
    return data as T;
  }

  return {
    get: () => call<ClientCase>("GET", ""),
    checklist: () => call<Checklist>("GET", "/checklist"),
    updatePerson: (id: string, body: unknown) => call<ClientCase>("PATCH", `/people/${id}`, body),
    updateAccount: (id: string, body: unknown) => call<ClientCase>("PATCH", `/accounts/${id}`, body),
    setProfile: (body: unknown) => call<ClientCase>("PUT", "/profile", body),
    setTrustedContact: (body: unknown) => call<ClientCase>("PUT", "/trusted-contact", body),
    submit: () => call<ClientCase>("POST", "/submit"),
    setSelfie: (image: string) => call<ClientCase>("PUT", "/selfie", { image }),
    removeSelfie: () => call<ClientCase>("DELETE", "/selfie"),
  };
}

export type Api = ReturnType<typeof createApi>;
