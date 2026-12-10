import type { Invite } from "@/lib/data";

export const inviteLink = (inv: Invite) => `${location.origin}/join?t=${inv.token}`;
export const inviteMessage = (from: string, inv: Invite) =>
  `${from} invited you to track your shared spending together. Join here: ${inviteLink(inv)} (or enter code ${inv.code})`;
