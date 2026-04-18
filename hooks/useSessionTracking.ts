'use client';

import { useEffect, useRef } from 'react';
import { usePrivy } from '@privy-io/react-auth';

export function useSessionTracking() {
  const { authenticated, getAccessToken, user } = usePrivy();
  const trackedTodayRef = useRef(false);

  useEffect(() => {
    if (!authenticated || trackedTodayRef.current) return;

    const todayKey = `session_tracked_${new Date().toISOString().split('T')[0]}`;
    if (typeof window !== 'undefined' && localStorage.getItem(todayKey)) {
      trackedTodayRef.current = true;
      return;
    }

    let cancelled = false;

    getAccessToken()
      .then((token) => {
        if (cancelled || !token) return null;
        return fetch('/api/track/session', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ walletAddress: user?.wallet?.address }),
        });
      })
      .then((res) => {
        if (cancelled || !res) return;
        if (res.ok) {
          const key = `session_tracked_${new Date().toISOString().split('T')[0]}`;
          localStorage.setItem(key, '1');
          trackedTodayRef.current = true;
        }
      })
      .catch(() => {
        // Non-critical — session tracking must never break the app
      });

    return () => {
      cancelled = true;
    };
  }, [authenticated, getAccessToken, user?.wallet?.address]);
}
