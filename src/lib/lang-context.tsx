import { createContext, use } from "react";

import type { Lang } from "./i18n";

export const LangContext = createContext<{ lang: Lang; setLang: (lang: Lang) => void }>({
  lang: "en",
  setLang: () => {},
});

/** Current language; reading it re-renders the caller (and its subtree) on switch. */
export function useLang() {
  return use(LangContext);
}
