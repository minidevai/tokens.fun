"use client";

import { useState } from "react";
import { usePrivy } from "@privy-io/react-auth";
import { FaDownload } from "react-icons/fa";

/**
 * Download the generated source as a zip. Has to be a click-driven fetch
 * (not a plain <a href>) so we can attach the Privy bearer token; we then
 * synthesize a download via blob URL to trigger the browser save dialog.
 *
 * The proxy passes through Content-Disposition from minidev-backend, so
 * the saved filename is the project name (sanitized server-side). If the
 * header is missing or unparseable we fall back to "<appId>.zip".
 */

export default function DownloadCodeButton({ appId }: { appId: string }) {
  const { getAccessToken } = usePrivy();
  const [isDownloading, setIsDownloading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleDownload = async () => {
    setError(null);
    setIsDownloading(true);
    try {
      const token = await getAccessToken();
      if (!token) throw new Error("Not authenticated");

      const res = await fetch(`/api/minidev/apps/${appId}/export`, {
        method: "GET",
        headers: { authorization: `Bearer ${token}` },
        cache: "no-store",
      });
      if (!res.ok) {
        const body = await res.text();
        throw new Error(`Export failed: ${res.status} ${body.slice(0, 120)}`);
      }

      // Pull filename from Content-Disposition: attachment; filename="..."
      let filename = `${appId}.zip`;
      const disp = res.headers.get("content-disposition") || "";
      const m = disp.match(/filename="?([^";]+)"?/i);
      if (m && m[1]) filename = m[1];

      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      // Free the blob URL after the download has been initiated.
      setTimeout(() => URL.revokeObjectURL(url), 5000);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setIsDownloading(false);
    }
  };

  return (
    <div className="flex flex-col items-end">
      <button
        type="button"
        onClick={() => void handleDownload()}
        disabled={isDownloading}
        className="font-normal text-foreground bg-background border border-border rounded-full px-3 md:px-4 h-[6vh] inline-flex items-center gap-1.5 hover:border-border-hover disabled:opacity-50"
      >
        <FaDownload className="text-xs" />
        <span className="hidden md:inline">{isDownloading ? "Preparing…" : "Download code"}</span>
      </button>
      {error ? (
        <span className="text-xs text-red-500 mt-1 max-w-xs truncate">{error}</span>
      ) : null}
    </div>
  );
}
