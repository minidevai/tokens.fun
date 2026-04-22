"use client";

import { ReferButton } from "./ReferButton";
import { SkillButton } from "./SkillButton";
import { SocialsButton } from "./SocialsButton";

interface NavAuthControlsProps {
  authMode?: "context" | "isolated";
  mobile?: boolean;
}

function Controls({ mobile = false }: { mobile?: boolean }) {
  if (mobile) {
    return (
      <>
        <div className="flex justify-center">
          <ReferButton />
        </div>
        <div className="flex justify-center">
          <SkillButton />
        </div>
        <SocialsButton />
      </>
    );
  }

  return (
    <>
      <ReferButton />
      <SkillButton />
    </>
  );
}

export default function NavAuthControls({
  authMode = "isolated",
  mobile = false,
}: NavAuthControlsProps) {
  return <Controls mobile={mobile} />;
}
