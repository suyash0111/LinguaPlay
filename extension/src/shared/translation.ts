export type TranslationLanguage = "de" | "en";

export const languageNames = { de: "German", en: "English" } as const;

export function oppositeLanguage(source: TranslationLanguage): TranslationLanguage {
  return source === "de" ? "en" : "de";
}
