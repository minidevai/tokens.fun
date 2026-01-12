"use client";

import { useState, useEffect } from "react";
import type { CardData } from "@/types/card";
import {
  fetchBaseAndMonadTokens,
  fetchRecentTokens,
  transformToCardData,
} from "@/lib/clanker";

interface UseClankerTokensResult {
  tokens: CardData[];
  loading: boolean;
  error: Error | null;
}

export function useClankerTokens(limit = 8): UseClankerTokensResult {
  const [tokens, setTokens] = useState<CardData[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        setLoading(true);
        const data = await fetchBaseAndMonadTokens(limit);
        if (!cancelled) {
          const transformed = transformToCardData(data);
          setTokens(transformed);
          setError(null);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err : new Error("Failed to fetch tokens"));
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    load();

    return () => {
      cancelled = true;
    };
  }, [limit]);

  return { tokens, loading, error };
}

export function useRecentTokens(limit = 8): UseClankerTokensResult {
  const [tokens, setTokens] = useState<CardData[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        setLoading(true);
        const data = await fetchRecentTokens(limit);
        if (!cancelled) {
          const transformed = transformToCardData(data);
          setTokens(transformed);
          setError(null);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err : new Error("Failed to fetch tokens"));
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    load();

    return () => {
      cancelled = true;
    };
  }, [limit]);

  return { tokens, loading, error };
}
