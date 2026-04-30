"use client";

import { useState } from "react";
import { FiCopy } from "react-icons/fi";
import { IoCheckmarkOutline } from "react-icons/io5";
import { Details } from "@/types/details";

/* -----------------------------------------------------
 * Helpers
 * --------------------------------------------------- */

function shortenHash(value: string, start = 6, end = 4) {
  if (!value || value.length < start + end + 3) return value;
  return `${value.slice(0, start)}…${value.slice(-end)}`;
}

async function copyToClipboard(text: string) {
  try {
    await navigator.clipboard.writeText(text);
  } catch (error) {
    console.error("Copy failed:", error);
  }
}

/* -----------------------------------------------------
 * Row component
 * --------------------------------------------------- */

interface DetailsRowProps {
  label: string;
  value: string;
  copyable?: boolean;
}

function DetailsRow({ label, value, copyable }: DetailsRowProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    await copyToClipboard(value);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div className="flex items-center justify-between py-1">
      {/* Label */}
      <span className="text-sm text-muted-foreground">{label}</span>

      {/* Value */}
      {copyable ? (
        <button
          type="button"
          onClick={handleCopy}
          className="flex items-center gap-2 text-sm font-semibold text-foreground hover:text-primary transition-colors group"
          title="Click to copy"
        >
          <span className="truncate max-w-[140px]">{shortenHash(value)}</span>
          {copied ? (
            <IoCheckmarkOutline className="w-4 h-4 text-primary" />
          ) : (
            <FiCopy className="w-4 h-4 opacity-50 group-hover:opacity-100" />
          )}
        </button>
      ) : (
        <span className="text-sm font-semibold text-foreground truncate max-w-[160px]">
          {value}
        </span>
      )}
    </div>
  );
}

interface DetailsListProps {
  details: Details;
}

export default function DetailsList({ details }: DetailsListProps) {
  return (
    <div className="space-y-2">
      <DetailsRow label="Interface" value={details.interface} />
      <DetailsRow label="Platform" value={details.platform} />
      <DetailsRow
        label="Contract Address"
        value={details.contractAddress}
        copyable
      />
      {details.deployerAddress && (
        <DetailsRow
          label="Deployer Address"
          value={details.deployerAddress}
          copyable
        />
      )}
      {details.creatorAddress && (
        <DetailsRow
          label="Creator Address"
          value={details.creatorAddress}
          copyable
        />
      )}
      {details.adminAddress && (
        <DetailsRow
          label="Admin Address"
          value={details.adminAddress}
          copyable
        />
      )}
      <DetailsRow label="Created" value={details.created} />
      <DetailsRow label="Cast Hash" value={details.castHash} copyable />
    </div>
  );
}
