import React from "react";

export default function CountdownOverlay({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="relative border border-border rounded-[2.5rem] lg:rounded-[3rem] bg-bg shadow-sm overflow-hidden">
      <div className="p-4 sm:p-8">{children}</div>
    </div>
  );
}
