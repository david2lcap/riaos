import { useEffect, useRef, useState } from "react";
import { Camera, Check, Sparkle } from "../components/icons";
import { Notice, Spinner } from "../components/ui";
import { ApiError, type Api, type ClientCase } from "../lib/api";
import { firstName } from "../lib/format";

const PROMPTS = ["Show us your best smile 😄", "Say cheese! 🧀", "Strike a pose ✌️", "Big smile — you just did the hard part 🎉"];
const SIZE = 512;

type Mode = "idle" | "camera" | "countdown" | "preview" | "uploading" | "saved";

export function DoneStep({ c, api, onCase }: { c: ClientCase; api: Api; onCase: (c: ClientCase) => void }) {
  const owner = c.people.find((p) => c.accounts.some((a) => a.ownerIds.includes(p.id)));
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);

  return (
    <div className="step done-hero">
      <div className="done-mark"><Check width={38} height={38} /></div>
      <h1 ref={heading} tabIndex={-1}>You're all set{owner?.firstName ? `, ${firstName(owner.firstName)}` : ""}!</h1>
      <p className="lede">We've got everything we need. {c.firm.name} will review it and be in touch about next steps.</p>

      <ol className="timeline">
        <li><span className="tl-dot done"><Check width={14} height={14} /></span><span><div className="tl-title">Information submitted</div><div className="tl-desc">Securely saved and encrypted</div></span></li>
        <li><span className="tl-dot">2</span><span><div className="tl-title">Your advisor reviews it</div><div className="tl-desc">Usually within one business day</div></span></li>
        <li><span className="tl-dot">3</span><span><div className="tl-title">Sign your advisory agreement</div><div className="tl-desc">We'll send it to your email</div></span></li>
        <li><span className="tl-dot">4</span><span><div className="tl-title">Accounts opened at Schwab</div><div className="tl-desc">You'll get your account numbers and login details from Schwab</div></span></li>
      </ol>

      <Selfie c={c} api={api} onCase={onCase} />
    </div>
  );
}

function Selfie({ c, api, onCase }: { c: ClientCase; api: Api; onCase: (c: ClientCase) => void }) {
  const [mode, setMode] = useState<Mode>(c.selfie ? "saved" : "idle");
  const [count, setCount] = useState(3);
  const [photo, setPhoto] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [flash, setFlash] = useState(false);
  const [burst, setBurst] = useState(0);
  const [prompt] = useState(() => PROMPTS[Math.floor(Math.random() * PROMPTS.length)]!);
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const stop = () => {
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
  };
  useEffect(() => stop, []);

  const start = async () => {
    setError(null);
    if (!navigator.mediaDevices?.getUserMedia) return fileInput.current?.click();
    try {
      stream.current = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user", width: { ideal: 720 }, height: { ideal: 720 } }, audio: false });
      setMode("camera");
      requestAnimationFrame(() => {
        if (video.current && stream.current) {
          video.current.srcObject = stream.current;
          void video.current.play();
        }
      });
    } catch {
      // No camera or permission denied: fall back to the photo picker (opens the camera on phones).
      fileInput.current?.click();
    }
  };

  const snap = () => {
    setMode("countdown");
    let n = 3;
    setCount(n);
    const tick = setInterval(() => {
      n -= 1;
      if (n > 0) return setCount(n);
      clearInterval(tick);
      const v = video.current;
      if (!v) return;
      setFlash(true);
      setTimeout(() => setFlash(false), 500);
      setPhoto(squareCrop(v, v.videoWidth, v.videoHeight, true));
      stop();
      setMode("preview");
    }, 900);
  };

  const fromFile = (file: File | undefined) => {
    if (!file) return;
    const img = new Image();
    img.onload = () => {
      setPhoto(squareCrop(img, img.naturalWidth, img.naturalHeight, false));
      setMode("preview");
      URL.revokeObjectURL(img.src);
    };
    img.onerror = () => setError("That file doesn't look like a photo. Try another?");
    img.src = URL.createObjectURL(file);
  };

  const upload = async () => {
    if (!photo) return;
    setMode("uploading");
    setError(null);
    try {
      onCase(await api.setSelfie(photo));
      setMode("saved");
      setBurst((b) => b + 1);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Upload failed. Try again?");
      setMode("preview");
    }
  };

  const remove = async () => {
    try {
      onCase(await api.removeSelfie());
      setPhoto(null);
      setMode("idle");
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Couldn't remove it. Try again?");
    }
  };

  return (
    <div className="card selfie-card" style={{ position: "relative", overflow: "hidden" }}>
      {flash && <div className="flash" />}
      {burst > 0 && <Burst key={burst} />}
      <span className="hero-badge" style={{ marginBottom: 8 }}><Sparkle width={15} height={15} /> One last thing — totally optional</span>
      <h2>{mode === "saved" ? "Looking great!" : "Snap a quick selfie?"}</h2>
      <p>
        {mode === "saved"
          ? "Thanks! Now our team can put a face to the name. 👋"
          : "Help our team put a face to the name. It's just for us to say hi properly — not for ID verification."}
      </p>

      {error && <Notice kind="error">{error}</Notice>}

      {(mode === "camera" || mode === "countdown") && (
        <div className="selfie-stage">
          <video ref={video} className="mirror" playsInline muted />
          {mode === "countdown" && <div className="selfie-count" key={count}>{count}</div>}
        </div>
      )}
      {(mode === "preview" || mode === "uploading") && photo && (
        <div className="selfie-stage"><img src={photo} alt="Your selfie preview" /></div>
      )}
      {mode === "saved" && (
        <div className="selfie-stage" style={{ display: "grid", placeItems: "center" }}>
          {photo ? <img src={photo} alt="Your saved selfie" /> : <span style={{ fontSize: 64 }}>😊</span>}
        </div>
      )}

      <div className="selfie-actions">
        {mode === "idle" && (
          <button type="button" className="btn btn-primary" onClick={start}><Camera /> Take a selfie</button>
        )}
        {mode === "camera" && (
          <>
            <button type="button" className="btn btn-primary" onClick={snap}><Camera /> {prompt}</button>
            <button type="button" className="btn btn-ghost" onClick={() => { stop(); setMode("idle"); }}>Cancel</button>
          </>
        )}
        {mode === "preview" && (
          <>
            <button type="button" className="btn btn-primary" onClick={upload}><Check /> Use this one</button>
            <button type="button" className="btn btn-outline" onClick={() => { setPhoto(null); void start(); }}>Retake</button>
          </>
        )}
        {mode === "uploading" && <button type="button" className="btn btn-primary" disabled><Spinner /> Saving…</button>}
        {mode === "saved" && (
          <>
            <button type="button" className="btn btn-outline" onClick={() => { setPhoto(null); void start(); }}>Retake</button>
            <button type="button" className="btn btn-ghost" onClick={remove}>Remove</button>
          </>
        )}
      </div>
      <input ref={fileInput} type="file" accept="image/*" capture="user" hidden onChange={(e) => { fromFile(e.target.files?.[0]); e.target.value = ""; }} />
      {mode === "idle" && <p className="selfie-fine">Your photo is only visible to your advisory team.</p>}
    </div>
  );
}

/** Center-crops to a square, resizes to SIZE px, returns a JPEG data URL. */
function squareCrop(src: CanvasImageSource, w: number, h: number, mirror: boolean): string {
  const side = Math.min(w, h);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = SIZE;
  const ctx = canvas.getContext("2d")!;
  if (mirror) {
    ctx.translate(SIZE, 0);
    ctx.scale(-1, 1);
  }
  ctx.drawImage(src, (w - side) / 2, (h - side) / 2, side, side, 0, 0, SIZE, SIZE);
  return canvas.toDataURL("image/jpeg", 0.85);
}

function Burst() {
  const emojis = ["🎉", "✨", "😄", "🙌", "💚", "⭐"];
  return (
    <>
      {Array.from({ length: 14 }, (_, i) => {
        const angle = (i / 14) * Math.PI * 2;
        return (
          <span
            key={i}
            className="emoji-burst"
            aria-hidden
            style={{ left: "50%", top: "45%", ["--dx" as string]: `${Math.cos(angle) * 160}px`, ["--dy" as string]: `${Math.sin(angle) * 140}px` }}
          >
            {emojis[i % emojis.length]}
          </span>
        );
      })}
    </>
  );
}
