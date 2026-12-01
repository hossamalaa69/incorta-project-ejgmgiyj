import { and, eq, inArray, sql } from "drizzle-orm";

import { branchTargets } from "../../db/schema";
import { db } from "./db";

/** Annual sales targets for the given branches (app-owned data, not Incorta). */
export async function readTargets(year: number, branches: string[]) {
  if (!branches.length) return new Map<string, number>();
  const rows = await db
    .select({ branch: branchTargets.branch, target: branchTargets.targetSar })
    .from(branchTargets)
    .where(and(eq(branchTargets.year, year), inArray(branchTargets.branch, branches)));
  return new Map(rows.map((r) => [r.branch, r.target]));
}

/** Upserts targets; a null target clears it. */
export async function writeTargets(year: number, items: { branch: string; target: number | null }[], updatedBy: string) {
  const clear = items.filter((i) => i.target == null).map((i) => i.branch);
  const set = items.filter((i): i is { branch: string; target: number } => i.target != null);
  await db.transaction(async (tx) => {
    if (clear.length) {
      await tx.delete(branchTargets).where(and(eq(branchTargets.year, year), inArray(branchTargets.branch, clear)));
    }
    if (set.length) {
      await tx
        .insert(branchTargets)
        .values(set.map((i) => ({ branch: i.branch, year, targetSar: i.target, updatedBy })))
        .onConflictDoUpdate({
          target: [branchTargets.branch, branchTargets.year],
          set: { targetSar: sql`excluded.target_sar`, updatedBy, updatedAt: sql`now()` },
        });
    }
  });
}
