import { NextRequest, NextResponse } from 'next/server';
import { PrivyClient } from '@privy-io/server-auth';
import { db } from '@/db';
import { growthSessions, retentionCohorts } from '@/db/analytics';
import { eq, sql } from 'drizzle-orm';
import { nanoid } from 'nanoid';

const privy = new PrivyClient(
  process.env.NEXT_PUBLIC_PRIVY_APP_ID!,
  process.env.PRIVY_APP_SECRET!,
);

export async function POST(request: NextRequest) {
  try {
    const authToken = request.headers.get('authorization')?.replace('Bearer ', '');
    if (!authToken) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const claims = await privy.verifyAuthToken(authToken);
    const userId = claims.userId;

    const body = await request.json().catch(() => ({}));
    const walletAddress = (body as { walletAddress?: string }).walletAddress;

    const today = new Date().toISOString().split('T')[0];
    const now = new Date();

    await db
      .insert(growthSessions)
      .values({
        id: nanoid(),
        userId,
        walletAddress,
        sessionDate: today,
        firstSeenAt: now,
        lastSeenAt: now,
        sessionCount: 1,
      })
      .onConflictDoUpdate({
        target: [growthSessions.userId, growthSessions.sessionDate],
        set: {
          lastSeenAt: now,
          sessionCount: sql`${growthSessions.sessionCount} + 1`,
        },
      });

    const existing = await db
      .select({ cohortDate: retentionCohorts.cohortDate })
      .from(retentionCohorts)
      .where(eq(retentionCohorts.userId, userId))
      .limit(1);

    if (existing.length === 0) {
      await db.insert(retentionCohorts).values({
        userId,
        cohortDate: today,
        d7Retained: false,
        d30Retained: false,
        firstSeenAt: now,
        updatedAt: now,
      });
    } else {
      const cohortDate = new Date(existing[0].cohortDate as string);
      const daysSince = Math.floor((now.getTime() - cohortDate.getTime()) / 86_400_000);
      const updates: Record<string, unknown> = { updatedAt: now };
      if (daysSince >= 1 && daysSince <= 7) updates.d7Retained = true;
      if (daysSince >= 1 && daysSince <= 30) updates.d30Retained = true;
      await db.update(retentionCohorts).set(updates).where(eq(retentionCohorts.userId, userId));
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error('[track/session]', error);
    return NextResponse.json({ error: 'Failed to track session' }, { status: 500 });
  }
}
