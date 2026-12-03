import { useEffect, useMemo, useState } from "react";
import { Arrow } from "../components/icons";
import { TextField } from "../components/ui";
import "./advisor.css";
import { createAdvisorApi, loadUser, saveUser, type User } from "./api";
import { CaseDetail } from "./CaseDetail";
import { CaseList } from "./CaseList";
import { EditOnBehalf } from "./EditOnBehalf";
import { NewCase } from "./NewCase";
import { linkProps, match, usePath } from "./router";

export default function AdvisorApp() {
  const [user, setUser] = useState<User | null>(loadUser);
  const api = useMemo(() => (user ? createAdvisorApi(user) : null), [user]);
  const [firm, setFirm] = useState("RIAos");
  const path = usePath();
  const route = match(path);

  useEffect(() => {
    document.title = "Onboarding · RIAos";
    api?.firm().then((f) => setFirm(f.name)).catch(() => {});
  }, [api]);

  if (!user || !api) return <DevSignIn onSignIn={(u) => { saveUser(u); setUser(u); }} />;
  if (route.name === "edit") return <EditOnBehalf api={api} id={route.id} firmName={firm} step={route.step} />;

  const initials = firm.split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase();
  return (
    <div className="adv">
      <header className="adv-header">
        <span className="brand"><span className="brand-mark" style={{ width: 28, height: 28, fontSize: 12 }}>{initials}</span><span>{firm}</span></span>
        <nav className="adv-nav">
          <a {...linkProps("/advisor")} aria-current={route.name !== "new" ? "page" : undefined}>Onboarding</a>
        </nav>
        <div className="adv-user">
          <span className="dev-pill" title="Development sign-in. Real authentication is coming.">Dev</span>
          <span>{user.name}</span>
          <button type="button" onClick={() => { saveUser(null); setUser(null); }}>Sign out</button>
        </div>
      </header>
      <main className="adv-main">
        {route.name === "list" && <CaseList api={api} user={user} />}
        {route.name === "new" && <NewCase api={api} />}
        {route.name === "case" && <CaseDetail key={route.id} api={api} id={route.id} user={user} />}
        {route.name === "notfound" && <div className="empty"><h2>Page not found</h2><a {...linkProps("/advisor")}>Back to onboarding</a></div>}
      </main>
    </div>
  );
}

function DevSignIn({ onSignIn }: { onSignIn: (u: User) => void }) {
  const [name, setName] = useState("");
  const id = name.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return (
    <div className="center-screen">
      <form
        className="card"
        style={{ width: "100%", maxWidth: 400, textAlign: "left", padding: 28 }}
        onSubmit={(e) => {
          e.preventDefault();
          if (id) onSignIn({ id, name: name.trim() });
        }}
      >
        <span className="brand-mark" style={{ marginBottom: 18 }}>R</span>
        <h1 style={{ fontSize: 22, margin: "0 0 6px", letterSpacing: "-0.01em" }}>Advisor sign-in</h1>
        <p style={{ color: "var(--muted)", margin: "0 0 20px", fontSize: 14.5 }}>
          Development mode: enter your name to continue. Real sign-in (SSO) replaces this before any client data goes in.
        </p>
        <TextField label="Your name" value={name} onChange={setName} placeholder="e.g. Jordan Lee" autoComplete="name" />
        <button type="submit" className="btn btn-primary" style={{ width: "100%", marginTop: 18 }} disabled={!id}>
          Continue <Arrow />
        </button>
      </form>
    </div>
  );
}
