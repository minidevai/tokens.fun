"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { BUILDER_LAUNCH, useCountdown, useViewerLaunchTime } from "./builderLaunch";

const pad = (n: number) => String(n).padStart(2, "0");

/**
 * Pre-launch lock screen for the Builder agent page. The password is verified
 * SERVER-SIDE (/api/builder-preview sets an httpOnly cookie); this component
 * only collects it. Once the countdown hits zero the page refreshes open.
 */
export default function BuilderPreviewGate() {
  const router = useRouter();
  const rem = useCountdown(BUILDER_LAUNCH);
  const localTime = useViewerLaunchTime(BUILDER_LAUNCH);
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // The moment the countdown completes, re-render the page server-side — the
  // gate no longer applies and the real page comes back. Effect, not render
  // body: refresh() is a side effect and must never run during render.
  const launched = rem?.done === true;
  useEffect(() => {
    if (launched) router.refresh();
  }, [launched, router]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/builder-preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      if (res.ok) {
        router.refresh();
        return;
      }
      setError(res.status === 401 ? "Wrong password." : "Something went wrong — try again.");
    } catch {
      setError("Something went wrong — try again.");
    } finally {
      setBusy(false);
    }
  };

  const units: [string, number | undefined][] = [
    ["Days", rem?.days],
    ["Hrs", rem?.hours],
    ["Min", rem?.minutes],
    ["Sec", rem?.seconds],
  ];

  return (
    <main className="min-h-screen flex items-center justify-center p-6">
      <div className="w-full max-w-md bg-card border border-border rounded-[2.5rem] p-8 text-center">
        <div className="w-20 h-20 mx-auto rounded-3xl overflow-hidden border border-border bg-[#0a1a3f] mb-5">
          <img src="/builder-logo.jpg" alt="Builder" className="w-full h-full object-cover" />
        </div>
        <h1 className="text-2xl font-bold text-foreground mb-1">Builder</h1>
        <p className="text-sm text-muted-foreground mb-6">
          Launching {localTime ?? "soon"}. Early access is password-protected until then.
        </p>

        <div className="grid grid-cols-4 gap-2 mb-6">
          {units.map(([label, v]) => (
            <div key={label} className="flex flex-col items-center rounded-2xl border border-border bg-accent/40 py-3">
              <span className="text-xl font-bold tabular-nums text-foreground leading-none">
                {v === undefined ? "--" : pad(v)}
              </span>
              <span className="text-[10px] font-bold uppercase tracking-wider text-gray-400 mt-1">{label}</span>
            </div>
          ))}
        </div>

        <form onSubmit={submit} className="flex flex-col gap-3">
          <input
            type="password"
            inputMode="numeric"
            autoComplete="off"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Password"
            className="w-full rounded-2xl border border-border bg-background px-4 py-3 text-center text-foreground focus:outline-none focus:ring-2 focus:ring-primary/50"
          />
          {error && <p className="text-xs text-red-500">{error}</p>}
          <button
            type="submit"
            disabled={busy || password.length === 0}
            className="w-full rounded-2xl bg-primary text-primary-foreground font-bold py-3 disabled:opacity-50"
          >
            {busy ? "Checking…" : "Unlock early access"}
          </button>
        </form>
      </div>
    </main>
  );
}
