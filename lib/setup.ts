// What onboarding has collected so far, kept for this tab until the couple is created.
import type { Gender } from "@/lib/data";
import type { PartnerColour } from "@/lib/partners";

export interface SetupDraft {
  me?: { name: string; colour: PartnerColour; gender?: Gender };
  partner?: { name: string; colour: PartnerColour };
}
const KEY = "couples-setup";
export const readDraft = (): SetupDraft => {
  try { return JSON.parse(sessionStorage.getItem(KEY) ?? "{}"); } catch { return {}; }
};
export const writeDraft = (d: SetupDraft) => sessionStorage.setItem(KEY, JSON.stringify({ ...readDraft(), ...d }));
export const clearDraft = () => sessionStorage.removeItem(KEY);
