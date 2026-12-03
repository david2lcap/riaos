import type { OpeningPacket } from "@riaos/module-onboarding/ports";
import { Fragment, useEffect, useState } from "react";
import { Alert } from "../components/icons";
import { formatPhone, fromIsoDate } from "../lib/format";
import { fullName } from "../lib/steps";

type P = OpeningPacket["accounts"][number]["owners"][number];

export function PacketModal({ packet, onClose }: { packet: OpeningPacket; onClose: () => void }) {
  const [reveal, setReveal] = useState(false);
  const hide = (v: string | undefined) => (!v ? "—" : reveal ? v : `•••• ${v.slice(-4)}`);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const download = () => {
    const blob = new Blob([JSON.stringify(packet, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${packet.householdName.replace(/\s+/g, "-").toLowerCase()}-schwab-packet.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const Person = ({ p, role }: { p: P; role: string }) => (
    <div className="packet-person">
      <strong>{fullName(p)} <span className="tag">{role}</span></strong>
      <dl className="kv-compact" style={{ marginTop: 0 }}>
        <dt>SSN</dt><dd className="mono">{hide(p.ssn)}</dd>
        <dt>DOB</dt><dd>{fromIsoDate(p.dateOfBirth)}</dd>
        <dt>Email</dt><dd>{p.email}</dd>
        <dt>Phone</dt><dd>{p.phone ? formatPhone(p.phone) : "—"}</dd>
        <dt>Address</dt><dd>{p.residentialAddress ? `${p.residentialAddress.line1}${p.residentialAddress.line2 ? `, ${p.residentialAddress.line2}` : ""}, ${p.residentialAddress.city}, ${p.residentialAddress.state} ${p.residentialAddress.postalCode}` : "—"}</dd>
        <dt>Citizenship</dt><dd>{({ "us-citizen": "U.S. citizen", "us-resident-alien": "U.S. resident alien", "non-resident-alien": "Non-resident alien" } as Record<string, string>)[p.citizenship ?? ""] ?? p.citizenship ?? "—"}{p.countryOfCitizenship ? ` (${p.countryOfCitizenship})` : ""}</dd>
        <dt>Employment</dt><dd>{[p.employment?.status, p.employment?.occupation, p.employment?.employer].filter(Boolean).join(" · ")}</dd>
        <dt>ID</dt><dd className="mono">{p.governmentId ? `${p.governmentId.type.replace(/-/g, " ")} ${hide(p.governmentId.number)} (${p.governmentId.issuer}) exp ${fromIsoDate(p.governmentId.expirationDate)}` : "—"}</dd>
      </dl>
    </div>
  );

  return (
    <div className="modal-back" role="dialog" aria-modal="true" aria-label="Schwab opening packet" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal">
        <div className="modal-head">
          <div>
            <h2>Schwab opening packet</h2>
            <div className="field-hint" style={{ margin: 0 }}>{packet.householdName} · generated {new Date(packet.generatedAt).toLocaleString()}</div>
          </div>
          <div className="action-row">
            <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 14 }}>
              <input type="checkbox" checked={reveal} onChange={(e) => setReveal(e.target.checked)} /> Show full numbers
            </label>
            <button type="button" className="btn btn-outline btn-sm" onClick={download}>Download JSON</button>
            <button type="button" className="btn btn-outline btn-sm" onClick={() => window.print()}>Print</button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={onClose} aria-label="Close">✕</button>
          </div>
        </div>
        <div className="modal-body">
          <div className="notice notice-warn"><Alert /><div>Contains full Social Security and account numbers. Handle under your firm's privacy policy and don't email it unencrypted.</div></div>
          {packet.notes.length > 0 && <div className="notice notice-info"><div><strong>Notes for ops</strong><ul>{packet.notes.map((n) => <li key={n}>{n}</li>)}</ul></div></div>}

          {packet.accounts.map((a) => (
            <section className="packet-acct" key={a.accountId}>
              <h3>{a.registration}{a.jointTenancy && <span className="tag">{a.jointTenancy.toUpperCase()}</span>}</h3>
              <div className="packet-grid">
                {a.owners.map((p) => <Person key={p.id} p={p} role="Owner" />)}
                {a.trustees.map((p) => <Person key={p.id} p={p} role="Trustee" />)}
              </div>
              {a.trust && <p style={{ fontSize: 13.5, margin: "10px 0 0" }}><strong>Trust:</strong> {a.trust.name}, dated {fromIsoDate(a.trust.dateEstablished)}, TIN <span className="mono">{hide(a.trust.tin)}</span>, {a.trust.revocable ? "revocable" : "irrevocable"}, governed by {a.trust.governingState}</p>}
              {a.beneficiaries.length > 0 && <p style={{ fontSize: 13.5, margin: "10px 0 0" }}><strong>Beneficiaries:</strong> {a.beneficiaries.map((b) => `${b.name} (${b.designation}, ${b.percentage}%${b.relationship ? `, ${b.relationship}` : ""})`).join("; ")}</p>}
              {a.funding && <p style={{ fontSize: 13.5, margin: "10px 0 0" }}><strong>Funding:</strong> {a.funding.method}{a.funding.fromFirm ? ` from ${a.funding.fromFirm}` : ""}{a.funding.fromAccountNumber ? `, account ${hide(a.funding.fromAccountNumber)}` : ""}{a.funding.transferType ? `, ${a.funding.transferType}` : ""}</p>}
              <strong style={{ display: "block", fontSize: 13.5, marginTop: 12 }}>Paperwork</strong>
              <ul className="paperwork">{a.paperwork.map((p) => <li key={p}>{p}</li>)}</ul>
            </section>
          ))}

          <section className="packet-acct">
            <h3>Investment profile & trusted contact</h3>
            <dl className="kv-compact">
              {Object.entries(packet.investmentProfile).map(([k, v]) => (<Fragment key={k}><dt>{k.replace(/([A-Z])/g, " $1").toLowerCase()}</dt><dd>{Array.isArray(v) ? v.join(", ") : typeof v === "number" ? v.toLocaleString() : String(v)}</dd></Fragment>))}
              <dt>Trusted contact</dt><dd>{!packet.trustedContact ? "—" : packet.trustedContact.declined ? "Declined" : `${packet.trustedContact.name}${packet.trustedContact.relationship ? ` (${packet.trustedContact.relationship})` : ""} ${packet.trustedContact.phone ?? ""} ${packet.trustedContact.email ?? ""}`}</dd>
              <dt>Agreement signed</dt><dd>{packet.agreement.signedAt ? new Date(packet.agreement.signedAt).toLocaleDateString() : "—"}{packet.agreement.feeSchedule ? ` · ${packet.agreement.feeSchedule}` : ""}</dd>
            </dl>
          </section>
        </div>
      </div>
    </div>
  );
}
