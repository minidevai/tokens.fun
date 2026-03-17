"use client";

import React from "react";
import { useRouter } from "next/navigation";
import { AiOutlineQuestionCircle } from "react-icons/ai";
import { Dialog, DialogContent, DialogTrigger } from "./ui/dialog";

export function HowItWorksButton() {
  const router = useRouter();

  return (
    <Dialog>
      <DialogTrigger asChild>
        <button className="flex items-center px-3 md:px-2.5 min-h-[40px] md:min-h-[44px] border border-border rounded-full hover:border-gray-400 transition-colors duration-200">
          <AiOutlineQuestionCircle className="w-4 h-4 sm:w-5 sm:h-5 md:w-6 md:h-6" />
        </button>
      </DialogTrigger>

      <DialogContent className="max-w-2xl bg-bg p-0 overflow-hidden border border-border rounded-[3rem] shadow-2xl flex flex-col max-h-[90vh]">
        {/* Header Section */}
        <div className="bg-bg/50 px-8 py-6 border-b border-border-light">
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-bold text-text">How it works</h2>
          </div>
        </div>

        <div className="p-8 overflow-y-auto custom-scrollbar flex-1 bg-bg">
          {/* Timeline Steps Section */}
          <div className="relative space-y-0 ml-2">
            {/* The Dotted Vertical Line */}
            <div className="absolute left-[7px] top-2 bottom-2 w-0 border-l-2 border-dotted border-primary/30" />

            <Step
              number={1}
              title="Pick an app template and describe your idea"
            />
            <Step
              number={2}
              title="Minidev generates your app with monetisation built in (powered by EarnKit)"
            />
            <Step
              number={3}
              title="Your token goes live instantly — trade on Base"
            />
            <Step
              number={4}
              title="Earn revenue from two streams: your app's usage and token trading fees"
              isLast
            />
          </div>

          {/* Action Button */}
          <div className="mt-10 p-6 rounded-[3rem] bg-gradient-to-br from-[#34C759]/20 via-[#34C759]/40 to-[#34C759]/60 border border-[#34C759]">
            <div className="space-y-4 mb-6">
              <h2 className="font-bold">Fee Model</h2>
              <p className="text-sm text-text leading-relaxed">
                <span className="font-bold">Token Trading Fees</span> Every time
                your token is traded, fees are generated. 40% goes to you as the
                builder. 60% goes to Minidev Protocol.
              </p>
              <p className="text-sm text-text leading-relaxed">
                <span className="font-bold">App Revenue</span> Every transaction
                inside your app earns fees. 80% goes to you as the builder. 20%
                goes to Minidev Protocol.
              </p>
              <p className="text-sm italic font-medium text-text-muted">
                Minidev Protocol allocates 10% of its share to MINI buyback and
                burns.
              </p>
            </div>
          </div>
        </div>
        <div className="px-8 py-5 border-t border-border-light bg-bg/50 flex items-center">
          <button
            onClick={() => router.push("/create")}
            className="px-8 py-3 w-full bg-primary text-white rounded-full font-bold transition-all shadow-lg hover:bg-primary-hover uppercase tracking-tight"
          >
            Launch
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function Step({
  number,
  title,
  isLast,
}: {
  number: number;
  title: string;
  isLast?: boolean;
}) {
  return (
    <div className={`relative pl-8 ${isLast ? "pb-0" : "pb-10"}`}>
      {/* Timeline Node */}
      <div className="absolute left-0 top-1 w-4 h-4 rounded-full bg-bg border-2 border-primary z-10 flex items-center justify-center">
        <div className="w-1.5 h-1.5 rounded-full bg-primary" />
      </div>

      <div className="flex flex-col gap-1">
        <span className="text-primary text-xs font-bold uppercase tracking-widest">
          Step {number}
        </span>
        <p className="text-text text-sm leading-relaxed font-medium">{title}</p>
      </div>
    </div>
  );
}
