// The product's name and one-line pitch, in one place. Renaming the app is a change here
// (plus public/sw.js and supabase/templates, which can't import TypeScript).
export const BRAND = {
  // Plain letters wherever people type or search: titles, emails, the store listing, file names.
  name: "Hum-2",
  // For file names and other places that need no spaces or capitals.
  slug: "hum-2",
  // The logo: "hum" (we) in Devanagari, then the digit 2. Shown only as the wordmark.
  wordmark: "हम-2",
  pitch: "Log what you spend together in seconds. Free to log, always.",
} as const;
