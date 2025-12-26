"use client";

import React from "react";
import Card from "@/components/Card";
import type { CardData } from "@/types/card";

interface SectionProps {
  title: React.ReactNode;
  apps: CardData[];
}

export default function Section({ title, apps }: SectionProps) {
  return (
    <section className="w-full max-w-7xl px-4 lg:px-6 mb-12 mx-auto">
      {/* Section Title */}
      <div className="mb-6">
        {typeof title === "string" ? (
          <h2 className="text-2xl lg:text-3xl font-title font-bold text-gray-900">
            {title}
          </h2>
        ) : (
          title
        )}
      </div>

      {/* Cards Grid */}
      {apps && apps.length > 0 ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 lg:gap-6">
          {apps.map((app, index) => (
            <Card key={app.id || index} data={app} />
          ))}
        </div>
      ) : (
        <div className="text-center py-12 text-gray-500">
          <p>No tokens deployed yet. Deploy your first token to see it here!</p>
        </div>
      )}
    </section>
  );
}
