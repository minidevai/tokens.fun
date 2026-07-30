"use client";

import { useState } from "react";
import { IoChevronDown } from "react-icons/io5";

/** Overview section 6 — collapsible "How Builder works" credibility block. */
export default function HowBuilderWorks({
  contractAddress,
}: {
  contractAddress: string;
}) {
  const [open, setOpen] = useState(false);

  const rows: { label: string; value: string }[] = [
    { label: "Created by", value: "Tokens.fun" },
    {
      label: "Primary objective",
      value: "Build and operate revenue-generating onchain products.",
    },
    {
      label: "Human involvement",
      value:
        "Human engineering, review, and approval may be used and are disclosed in the activity log.",
    },
    {
      label: "Revenue model",
      value: "External services, creator fees, and token trading fees.",
    },
    { label: "Inference provider", value: "Venice" },
    { label: "Network", value: "Base" },
    { label: "Contract", value: contractAddress },
    {
      label: "Known limitations",
      value:
        "Some economic figures (operating costs, treasury, distributions) appear once their onchain/metering sources are wired.",
    },
  ];

  return (
    <section aria-labelledby="how-heading">
      <div className="rounded-2xl border border-border bg-background">
        <button
          id="how-heading"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          className="w-full flex items-center justify-between p-4 cursor-pointer"
        >
          <span className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">
            How Builder works
          </span>
          <IoChevronDown
            className={`w-4 h-4 text-muted-foreground transition-transform ${
              open ? "rotate-180" : ""
            }`}
          />
        </button>

        {open && (
          <dl className="px-4 pb-4 divide-y divide-border/60">
            {rows.map((r) => (
              <div key={r.label} className="py-2.5">
                <dt className="text-[11px] uppercase tracking-wide text-muted-foreground/70">
                  {r.label}
                </dt>
                <dd className="text-sm text-foreground break-words">
                  {r.value}
                </dd>
              </div>
            ))}
          </dl>
        )}
      </div>
    </section>
  );
}
