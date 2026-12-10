import data from "@/app/styles/partner-pairs.json";

export const partnerColours = ["teal", "coral", "blue", "violet", "pink", "amber", "green", "red"] as const;
export type PartnerColour = (typeof partnerColours)[number];

export interface Person {
  name: string;
  colour: PartnerColour;
  photo?: string;
  joined?: boolean;
}

const pairs = data.partner_pairs as Record<string, boolean>;

/** False when two partner colours are too close to tell apart (computed in tokens.json). */
export function coloursWorkTogether(a: PartnerColour, b: PartnerColour): boolean {
  if (a === b) return false;
  return pairs[`${a}+${b}`] ?? pairs[`${b}+${a}`] ?? false;
}

export const solid = (c: PartnerColour) => `var(--partner-${c}-solid)`;
export const tint = (c: PartnerColour) => `var(--partner-${c}-tint)`;

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/);
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}
