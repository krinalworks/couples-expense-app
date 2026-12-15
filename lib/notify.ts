import { DataError, type NotificationPrefs } from "@/lib/data/types";

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Quiet hours are both set or both empty, and not the same minute. */
export function checkQuiet(p: NotificationPrefs) {
  if ((p.quietStart == null) !== (p.quietEnd == null)) throw new DataError(400, "Set both a start and an end for quiet hours.");
  if (p.quietStart != null && (!HHMM.test(p.quietStart) || !HHMM.test(p.quietEnd!))) throw new DataError(400, "Use a time like 22:00.");
  if (p.quietStart != null && p.quietStart === p.quietEnd) throw new DataError(400, "Quiet hours need to start and end at different times.");
}

/** "22:00" -> "10 pm", "07:30" -> "7:30 am". */
export function clockLabel(hhmm: string) {
  const [h, m] = hhmm.split(":").map(Number);
  const suffix = h < 12 ? "am" : "pm";
  const h12 = h % 12 || 12;
  return m ? `${h12}:${String(m).padStart(2, "0")} ${suffix}` : `${h12} ${suffix}`;
}
