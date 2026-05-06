"use client";

import { SkillButton } from "./navbar/SkillButton";

interface NavAuthControlsProps {
  authMode?: "context" | "isolated";
  mobile?: boolean;
}

function Controls({ mobile = false }: { mobile?: boolean }) {
  if (mobile) {
    return (
      <div className="flex justify-center">
        <SkillButton />
      </div>
    );
  }

  return <SkillButton />;
}

export default function NavAuthControls({
  mobile = false,
}: NavAuthControlsProps) {
  return <Controls mobile={mobile} />;
}
