import type { Checklist } from "@riaos/module-onboarding/requirements";
import { useEffect, useMemo, useState } from "react";
import { Wizard } from "../App";
import { Notice } from "../components/ui";
import type { ClientCase } from "../lib/api";
import type { AdvisorApi } from "./api";
import { navigate } from "./router";

/** The client's guided form, running against advisor routes. */
export function EditOnBehalf({ api, id, firmName, step }: { api: AdvisorApi; id: string; firmName: string; step?: string }) {
  const intake = useMemo(() => api.intake(id, firmName), [api, id, firmName]);
  const [data, setData] = useState<{ c: ClientCase; checklist: Checklist } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([intake.get(), intake.checklist()]).then(([c, checklist]) => setData({ c, checklist })).catch((e) => setError(e.message));
  }, [intake]);

  if (error) return <div className="center-screen"><Notice kind="error" title="Couldn't open the case">{error}</Notice></div>;
  if (!data) return null;
  if (!["collecting", "in-review", "agreement-out", "ready-to-open"].includes(data.c.status)) {
    return <div className="center-screen"><Notice kind="warn" title="This case can't be edited any more">It's {data.c.status}.</Notice></div>;
  }
  return <Wizard api={intake} initial={data.c} initialChecklist={data.checklist} mode="advisor" startAt={step} onExit={() => navigate(`/advisor/cases/${id}`)} />;
}
