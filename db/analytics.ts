import {
  pgTable, text, timestamp, varchar, integer, boolean, jsonb, date, unique,
} from 'drizzle-orm/pg-core';

export const growthSessions = pgTable(
  'growth_sessions',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').notNull(),
    walletAddress: varchar('wallet_address', { length: 42 }),
    sessionDate: date('session_date').notNull(),
    firstSeenAt: timestamp('first_seen_at').defaultNow().notNull(),
    lastSeenAt: timestamp('last_seen_at').defaultNow().notNull(),
    sessionCount: integer('session_count').default(1).notNull(),
  },
  (t) => ({
    userDateUnique: unique('growth_sessions_user_date_unique').on(t.userId, t.sessionDate),
  }),
);

export const growthEvents = pgTable('growth_events', {
  id: text('id').primaryKey(),
  userId: text('user_id'),
  walletAddress: varchar('wallet_address', { length: 42 }),
  eventType: varchar('event_type', { length: 50 }).notNull(),
  eventData: jsonb('event_data').$type<Record<string, unknown>>(),
  occurredAt: timestamp('occurred_at').defaultNow().notNull(),
});

export const dailyActivityMetrics = pgTable('daily_activity_metrics', {
  date: date('date').primaryKey(),
  dau: integer('dau').default(0).notNull(),
  newUsers: integer('new_users').default(0).notNull(),
  tokenCreations: integer('token_creations').default(0).notNull(),
  computedAt: timestamp('computed_at').defaultNow().notNull(),
});

export const retentionCohorts = pgTable('retention_cohorts', {
  userId: text('user_id').primaryKey(),
  cohortDate: date('cohort_date').notNull(),
  d7Retained: boolean('d7_retained').default(false).notNull(),
  d30Retained: boolean('d30_retained').default(false).notNull(),
  firstSeenAt: timestamp('first_seen_at').notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export type GrowthSession = typeof growthSessions.$inferSelect;
export type GrowthEvent = typeof growthEvents.$inferSelect;
export type RetentionCohort = typeof retentionCohorts.$inferSelect;
