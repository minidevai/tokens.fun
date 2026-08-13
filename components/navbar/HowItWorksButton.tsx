"use client";

import { useState } from "react";
import { AiOutlineQuestionCircle } from "react-icons/ai";
import { Dialog, DialogContent, DialogTrigger } from "../ui/dialog";
import { useRouter } from "next/navigation";

type StepKey = 1 | 2 | 3 | 4 | "fee";

const STEPS: {
  key: StepKey;
  label: string;
  image: string;
  title: string;
  description: string;
}[] = [
  {
    key: 1,
    label: "Step 1",
    image: "/images/how_it_works/step-1.png",
    title: "Step 1",
    description:
      "Connect your X or Farcaster account, then pick a template and describe what you want to build. Or import an existing app. Your account must meet minimum eligibility requirements — account age, followers, and on-chain activity on Base.",
  },
  {
    key: 2,
    label: "Step 2",
    image: "/images/how_it_works/step-2.png",
    title: "Step 2",
    description:
      "Your app is generated for free, fully working, with revenue built in from day one. No coding required. Token names and tickers are checked against reserved symbols, trademarks, and content policies before launch.",
  },
  {
    key: 3,
    label: "Step 3",
    image: "/images/how_it_works/step-3.png",
    title: "Step 3",
    description:
      "Once your token hits a threshold, demand is proven. Your app gets built automatically. You can launch up to 2 tokens per day.",
  },
  {
    key: 4,
    label: "Step 4",
    image: "/images/how_it_works/step-4.png",
    title: "Step 4",
    description:
      "Start earning from two streams: app revenue and trading fees from your token.",
  },
];

export function HowItWorksButton() {
  const router = useRouter();
  const [currentStep, setCurrentStep] = useState<StepKey>(1);
  const [open, setOpen] = useState(false);

  const handleOpenChange = (val: boolean) => {
    setOpen(val);
    if (val) setCurrentStep(1); // reset on open
  };

  const handleFooterBtn = () => {
    if (currentStep === 1) setCurrentStep(2);
    else if (currentStep === 2) setCurrentStep(3);
    else if (currentStep === 3) setCurrentStep(4);
    else if (currentStep === 4) setCurrentStep("fee");
    else {
      // fee model → Launch
      setOpen(false);
      router.push("/create");
    }
  };

  const footerLabel =
    currentStep === 4
      ? "View Fee Model"
      : currentStep === "fee"
        ? "Launch"
        : "Next";

  const activeStepIndex =
    currentStep === "fee" ? 4 : (currentStep as number) - 1;
  const currentStepData = currentStep !== "fee" ? STEPS[activeStepIndex] : null;

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <div className="hidden lg:flex items-center px-3 md:px-2.5 min-h-[40px] md:min-h-[44px] border border-border rounded-full hover:border-border-hover transition-colors duration-200 cursor-pointer">
          <AiOutlineQuestionCircle className="w-4 h-4 sm:w-5 sm:h-5 md:w-6 md:h-6" />
        </div>
      </DialogTrigger>
      <DialogTrigger asChild>
        <div className="flex text-xl lg:hidden hover:text-muted-foreground">
          How it works
        </div>
      </DialogTrigger>

      <DialogContent className="max-w-2xl bg-background p-0 overflow-hidden border border-border rounded-[3rem] shadow-2xl flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="bg-background px-8 py-6 border-b border-border">
          <h2 className="text-xl font-bold text-foreground">How it works</h2>
        </div>

        {/* Content */}
        <div className="p-6 overflow-hidden flex-1 bg-background">
          {currentStep !== "fee" && currentStepData ? (
            <div className="flex flex-col gap-6">
              {/* Step image */}
              <div className="px-6">
                <div
                  className="w-full h-[220px] md:h-[300px] rounded-[2rem] bg-cover bg-center bg-no-repeat"
                  style={{
                    backgroundImage: `url(${currentStepData.image})`,
                  }}
                />
              </div>
            </div>
          ) : (
            /* Fee Model */
            <div className="p-6 rounded-[2rem] border border-[#34C759] space-y-4">
              <h2 className="font-bold text-lg">Fee Model</h2>

              <p className="text-sm text-foreground leading-relaxed">
                <span className="font-bold">Liquidity Fees:</span> Trading fees
                are collected in the token your coin is paired against — WETH by
                default — and distributed on-chain. Of the
                distributable fees, the platform receives 50%, you (the creator)
                receive 40%, and 10% goes to the MINI buyback. New tokens also
                launch with anti-sniper protection — a high fee that taxes snipers
                in the first ~45 seconds and decays to the normal rate. These
                splits are set on-chain at deployment and cannot be changed.
              </p>

              <p className="text-sm text-foreground leading-relaxed">
                <span className="font-bold">App Revenue:</span> Revenue generated
                from your launchpad is distributed across all participants. Token
                creators receive 50%, you as the launchpad owner receive 45%, and
                5% is the platform fee. These splits apply to all tokens launched
                within your launchpad.
              </p>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-8 pb-5 flex items-center">
          <button
            onClick={handleFooterBtn}
            className="w-full py-4 bg-primary text-primary-foreground rounded-full font-medium hover:bg-primary-hover transition-colors disabled:opacity-20 flex items-center justify-center gap-2 cursor-pointer"
          >
            {footerLabel}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
