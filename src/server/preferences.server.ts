import { eq, sql } from "drizzle-orm";

import { userPreferences } from "../../db/schema";
import type { Lang } from "../lib/i18n";
import { db } from "./db";

export async function readLanguage(userSub: string): Promise<Lang> {
  const rows = await db.select({ language: userPreferences.language }).from(userPreferences).where(eq(userPreferences.userSub, userSub)).limit(1);
  return rows[0]?.language === "ar" ? "ar" : "en";
}

export async function writeLanguage(userSub: string, language: Lang) {
  await db
    .insert(userPreferences)
    .values({ userSub, language })
    .onConflictDoUpdate({ target: userPreferences.userSub, set: { language, updatedAt: sql`now()` } });
}
