// Section: Recently Deployed Tokens

"use client";

import Card from "../Card";
import { useRecentTokens } from "@/hooks/useClankerTokens";

export default function YesterdaysTopAppsSection({
  title = "Recently deployed",
}: {
  title?: string;
}) {
  const { tokens, loading, error } = useRecentTokens(8);

  return (
    <section className="w-full flex justify-center py-5 md:py-6 lg:py-8">
      <div className="w-full max-w-6xl px-4">
        {/* Header row: title + small action */}
        <div className="flex items-baseline justify-between mb-4 sm:mb-5 lg:mb-6 gap-4">
          <h3 className="text-2xl md:text-3xl font-bold font-title text-gray-900">
            {title}
          </h3>
        </div>

        {loading && (
          <div className="flex justify-center py-12">
            <div className="animate-spin h-8 w-8 border-4 border-primary border-t-transparent rounded-full" />
          </div>
        )}

        {error && (
          <div className="text-center py-12 text-red-500">
            Failed to load tokens. Please try again.
          </div>
        )}

        {!loading && !error && (
          <ol>
            {tokens.map((token) => (
              <li key={token.id} className="list-none">
                <Card data={token} />
              </li>
            ))}
          </ol>
        )}

        <button className="w-full h-16 mt-5 border-2 rounded-full text-text-muted">
          See all recent tokens
        </button>
      </div>
    </section>
  );
}
