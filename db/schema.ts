/**
 * The app-owned PostgreSQL schema. Define tables with drizzle-orm/pg-core,
 * then run `appdb push` immediately. appdb updates the development database
 * and the generated db/snapshot.json used to plan production changes.
 *
 * Store only data created by this app. Incorta data remains live and
 * per-user, so never copy or cache Incorta query results here.
 */

import { sql } from "drizzle-orm";
import { doublePrecision, integer, pgTable, primaryKey, text, timestamp } from "drizzle-orm/pg-core";

/** Annual sales target per branch, entered in the Forecast & Targets tab. */
export const branchTargets = pgTable(
  "branch_targets",
  {
    branch: text("branch").notNull(),
    year: integer("year").notNull(),
    targetSar: doublePrecision("target_sar").notNull(),
    updatedBy: text("updated_by").notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .default(sql`now()`),
  },
  (t) => [primaryKey({ columns: [t.branch, t.year] })],
);

/** Per-user app preferences (display language). */
export const userPreferences = pgTable("user_preferences", {
  userSub: text("user_sub").primaryKey(),
  language: text("language").notNull().default("en"),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .default(sql`now()`),
});
