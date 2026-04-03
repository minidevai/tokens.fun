"use client";

import React, { useState } from "react";
import { FaRegCopy, FaCheck } from "react-icons/fa";
import { Dialog, DialogContent, DialogTrigger } from "./ui/dialog";

export function SkillButton() {
  const [copied, setCopied] = useState(false);
  const githubLink = "https://github.com/minidevai/minidev-skills";

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(githubLink);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (err) {
      console.error("Failed to copy!", err);
    }
  };

  return (
    <Dialog>
      <DialogTrigger asChild>
        <div className="hidden lg:flex px-4 md:px-5 py-2 md:py-2.5 min-h-[40px] md:min-h-[44px] rounded-full md:border md:border-border md:hover:border-gray-400 transition-all duration-200 md:text-sm font-medium items-center gap-2 cursor-pointer">
          <span>Skill</span>
        </div>
        <div className="flex text-xl lg:hidden hover:text-text-muted cursor-pointer">
          Skill
        </div>
      </DialogTrigger>
      <DialogContent className="max-w-2xl bg-bg p-0 overflow-hidden border border-border rounded-[3rem] shadow-2xl flex flex-col max-h-[90vh]">
        {/* Header Section */}
        <div className="bg-bg/50 px-8 py-6 border-b border-border-light">
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-bold text-text">Add Skill</h2>
          </div>
        </div>

        {/* Content Section */}
        <div className="p-8 overflow-y-auto scrollbar-hide flex-1 bg-bg space-y-8">
          <p className="text-text leading-relaxed">
            Connect tokens.fun to your AI agent or coding assistant.
          </p>

          {/* Step 1: Add Skill */}
          <div className="space-y-4">
            <div className="flex flex-col gap-1">
              <span className="text-primary text-xs font-bold uppercase tracking-widest">
                Step 1 — Add Skill
              </span>
            </div>
            <p className="text-sm text-text-muted leading-relaxed">
              add tokens.fun skill
            </p>
            <div className="relative group p-4 bg-bg-secondary border border-border rounded-2xl text-sm text-text-subtle overflow-hidden">
              <div className="overflow-x-auto custom-scrollbar pr-10">
                <code className="whitespace-nowrap">{githubLink}</code>
              </div>
              {/* Copy Button Overlay */}
              <button
                onClick={handleCopy}
                className="absolute right-3 top-1/2 -translate-y-1/2 p-2 rounded-lg bg-bg border border-border hover:border-primary hover:text-primary transition-all duration-200"
                title="Copy link"
              >
                {copied ? (
                  <FaCheck className="w-3.5 h-3.5 text-primary" />
                ) : (
                  <FaRegCopy className="w-3.5 h-3.5" />
                )}
              </button>
            </div>
          </div>

          {/* Step 2: API Key */}
          <div className="space-y-4">
            <div className="flex flex-col gap-1">
              <span className="text-primary text-xs font-bold uppercase tracking-widest">
                Step 2 — API Key
              </span>
            </div>
            <div className="pt-4 flex flex-col items-start gap-4">
              <a
                href="https://app.minidev.fun"
                target="_blank"
                rel="noopener noreferrer"
                className="w-full py-3 bg-primary text-bg rounded-full font-medium hover:bg-primary-hover transition-colors flex items-center justify-center gap-2"
              >
                <svg
                  className="w-5 h-5"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M12 4v16m8-8H4"
                  />
                </svg>{" "}
                Create New API Key
              </a>
            </div>
            <div className="bg-gray-50 rounded-xl p-4">
              <p className="text-xs text-gray-600">
                <strong>Usage:</strong> Include your API key in requests as{" "}
                <code className="bg-gray-200 px-1 py-0.5 rounded text-xs">
                  Authorization: Bearer mk_xxx...
                </code>
              </p>
              <a
                href="/api/v1"
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs text-primary hover:text-primary-hover mt-2 inline-block"
              >
                View API Documentation →
              </a>
            </div>
          </div>
        </div>

        {/* Footer Section */}
        {/* <div className="px-8 py-6 border-t border-border-light bg-bg/50 flex items-center justify-end">
          <DialogTrigger asChild>
            <button className="px-8 py-3 bg-primary w-full text-white rounded-full font-bold transition-all shadow-lg hover:bg-primary-hover uppercase tracking-tight">
              Done
            </button>
          </DialogTrigger>
        </div> */}
      </DialogContent>
    </Dialog>
  );
}
