import { useState } from "react";
import { Check } from "../components/icons";
import { dateTime } from "./format";

export function CopyLink({ url, expiresAt }: { url: string; expiresAt: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      // Clipboard blocked: select the text so the user can copy it manually.
      const r = document.createRange();
      const el = document.getElementById("client-link");
      if (el) { r.selectNodeContents(el); window.getSelection()?.removeAllRanges(); window.getSelection()?.addRange(r); }
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };
  return (
    <>
      <div className="linkbox">
        <code id="client-link">{url}</code>
        <button type="button" className="btn btn-primary btn-sm" onClick={copy}>{copied ? <><Check width={16} height={16} /> Copied</> : "Copy link"}</button>
      </div>
      <p className="field-hint">Expires {dateTime(expiresAt)}. Anyone with the link can fill in this household's information, so send it only to the client.</p>
    </>
  );
}
