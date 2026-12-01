import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { z } from "zod";

import { getServerSession } from "../../server/auth";
import { readLanguage, writeLanguage } from "../../server/preferences.server";
import type { Lang } from "../i18n";

/** The signed-in user's display language (English when unset or anonymous). */
export const getLanguage = createServerFn({ method: "GET" }).handler(async (): Promise<Lang> => {
  const session = await getServerSession(getRequest());
  if (!session) return "en";
  try {
    return await readLanguage(session.user.sub);
  } catch {
    return "en";
  }
});

export const saveLanguage = createServerFn({ method: "POST" })
  .validator(z.object({ lang: z.enum(["en", "ar"]) }))
  .handler(async ({ data }) => {
    const session = await getServerSession(getRequest());
    if (!session) throw new Error("Sign in to save preferences.");
    await writeLanguage(session.user.sub, data.lang);
    return { lang: data.lang };
  });
