"use client";

import { useState } from "react";
import { AiOutlineQuestionCircle } from "react-icons/ai";
import { Dialog, DialogContent, DialogTrigger } from "./ui/dialog";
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
      "Pick a template and describe what you want to build. Or import an existing app.",
  },
  {
    key: 2,
    label: "Step 2",
    image: "/images/how_it_works/step-2.png",
    title: "Step 2",
    description:
      "Your app is generated for free, fully working, with revenue built in from day one. No coding required.",
  },
  {
    key: 3,
    label: "Step 3",
    image: "/images/how_it_works/step-3.png",
    title: "Step 3",
    description:
      "Once your token hits a threshold, demand is proven. Your app gets built automatically.",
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
        <div className="hidden lg:flex items-center px-3 md:px-2.5 min-h-[40px] md:min-h-[44px] border border-border rounded-full hover:border-gray-400 transition-colors duration-200">
          <AiOutlineQuestionCircle className="w-4 h-4 sm:w-5 sm:h-5 md:w-6 md:h-6" />
        </div>
      </DialogTrigger>
      <DialogTrigger asChild>
        <div className="flex text-xl lg:hidden hover:text-text-muted">
          How it works
        </div>
      </DialogTrigger>

      <DialogContent className="max-w-2xl bg-bg p-0 overflow-hidden border border-border rounded-[3rem] shadow-2xl flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="bg-bg/50 px-8 py-6 border-b border-border-light">
          <h2 className="text-xl font-bold text-text">How it works</h2>
        </div>

        {/* Content */}
        <div className="p-6 overflow-hidden flex-1 bg-bg">
          {currentStep !== "fee" && currentStepData ? (
            <div className="flex flex-col gap-6">
              {/* Step image */}
              <div className="px-6">
                <div
                  className="w-full h-[300px] rounded-[2rem] bg-cover bg-center bg-no-repeat"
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

              <p className="text-sm text-text leading-relaxed">
                <span className="font-bold">Token Trading Fees:</span> A 1% fee
                is applied to every trade. The platform takes 45% of this fee,
                while you earn 42.25% as the creator. The remaining portion is
                allocated to ecosystem growth, with 10% going toward MINI
                buybacks and 2.75% to the Doppler Protocol. These fee splits are
                set on-chain at deployment and cannot be changed.
              </p>

              <p className="text-sm text-text leading-relaxed">
                <span className="font-bold">App Revenue:</span> Revenue
                generated from your launchpad is distributed across all
                participants. As the launchpad creator, you receive 42.75%,
                while token creators earn 38%. The platform takes 10%, and 4.75%
                allocated to MINI buybacks and 4.5% to the Doppler Protocol.
                These splits apply to all tokens launched within your launchpad.
              </p>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-8 pb-5 flex items-center">
          <button
            onClick={handleFooterBtn}
            className="w-full py-3 bg-primary text-bg rounded-full font-medium hover:bg-primary-hover transition-colors disabled:opacity-20 flex items-center justify-center gap-2"
          >
            {footerLabel}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
