"use client";

/**
 * LaunchPasswordGate — soft gate on the /create flow. Keeps casual visitors
 * out while the launch flow is still being rolled out; not real security.
 * The expected password lives in the client bundle, so anyone inspecting
 * the JS can read it — that's fine for the stated purpose.
 *
 * Unlock is persisted to localStorage so returning visitors skip the
 * prompt. Clearing localStorage re-locks. A small hidden button (Shift+L)
 * could be added later if we need a quick manual re-lock during demos.
 */

import { useEffect, useState } from "react";
import { FiLock } from "react-icons/fi";

const STORAGE_KEY = "tokens_launch_unlocked_v1";
const EXPECTED = "tokens@21";

type Props = {
  children: React.ReactNode;
};

export default function LaunchPasswordGate({ children }: Props) {
  // Start locked until we've checked localStorage on the client. First
  // render on the server returns the gate UI, then hydration either
  // unlocks (if the localStorage flag is set) or leaves the gate visible.
  // We intentionally render nothing for one frame to avoid a flicker
  // where the gate flashes for already-unlocked users.
  const [state, setState] = useState<"checking" | "locked" | "unlocked">(
    "checking",
  );
  const [input, setInput] = useState("");
  const [error, setError] = useState(false);

  useEffect(() => {
    try {
      if (window.localStorage.getItem(STORAGE_KEY) === "true") {
        setState("unlocked");
        return;
      }
    } catch {
      // localStorage disabled — fall through to locked.
    }
    setState("locked");
  }, []);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (input === EXPECTED) {
      try {
        window.localStorage.setItem(STORAGE_KEY, "true");
      } catch {
        /* ignore */
      }
      setState("unlocked");
    } else {
      setError(true);
      setInput("");
    }
  }

  if (state === "checking") {
    return null;
  }

  if (state === "unlocked") {
    return <>{children}</>;
  }

  return (
    <div className="min-h-[70vh] flex items-center justify-center px-4">
      <form
        onSubmit={submit}
        className="w-full max-w-sm bg-background border border-border rounded-[2rem] p-8 shadow-sm"
      >
        <div className="flex items-center justify-center w-12 h-12 rounded-2xl bg-secondary mx-auto mb-4 border border-border">
          <FiLock className="w-5 h-5 text-muted-foreground" />
        </div>
        <h2 className="text-lg font-bold text-foreground text-center">
          Launch is gated for now
        </h2>
        <p className="text-sm text-muted-foreground text-center mt-1">
          Enter the password to continue.
        </p>

        <input
          type="password"
          autoFocus
          value={input}
          onChange={(e) => {
            setInput(e.target.value);
            if (error) setError(false);
          }}
          placeholder="password"
          className={`w-full mt-6 px-4 py-3 rounded-xl border bg-secondary text-foreground text-sm placeholder:text-muted-foreground focus:outline-none transition-colors ${
            error
              ? "border-red-400 focus:border-red-500"
              : "border-border focus:border-gray-400"
          }`}
          autoComplete="off"
          spellCheck={false}
        />
        {error ? (
          <p className="text-xs text-red-500 mt-2 text-center">
            Nope. Try again.
          </p>
        ) : null}
        <button
          type="submit"
          disabled={!input}
          className="w-full mt-4 py-3 rounded-xl bg-foreground text-background text-sm font-semibold disabled:opacity-50 transition-opacity"
        >
          Unlock
        </button>
      </form>
    </div>
  );
}
