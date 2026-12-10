// Money is whole paise (minor units). Display uses Indian grouping: ₹1,23,456.50.

type Paise = number;

const cache = new Map<string, Intl.NumberFormat>();
function fmt(currency: string, digits: number) {
  const key = `${currency}:${digits}`;
  let f = cache.get(key);
  if (!f) {
    f = new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency,
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    });
    cache.set(key, f);
  }
  return f;
}

export interface MoneyOptions {
  currency?: string;
  /** auto: hide .00 on whole rupees. always: show paise. */
  paise?: "auto" | "always";
  /** Prefix + or − (a real minus sign). */
  signed?: boolean;
}

export function formatMoney(minor: Paise, opts: MoneyOptions = {}): string {
  const { currency = "INR", paise = "auto", signed = false } = opts;
  const abs = Math.abs(minor);
  const digits = paise === "always" || abs % 100 !== 0 ? 2 : 0;
  const body = fmt(currency, digits).format(abs / 100);
  if (minor < 0) return `−${body}`;
  if (signed && minor > 0) return `+${body}`;
  return body;
}

/** For screen readers: "minus ₹640" instead of "−₹640". */
export function spokenMoney(minor: Paise, opts: MoneyOptions = {}): string {
  const text = formatMoney(Math.abs(minor), opts);
  return minor < 0 ? `minus ${text}` : text;
}

/** Keypad text ("1234.5") to paise, or null if it is not a valid amount. */
export function parseAmount(text: string): Paise | null {
  if (!/^\d{1,10}(\.\d{0,2})?$/.test(text)) return null;
  const [r, p = ""] = text.split(".");
  return Number(r) * 100 + Number((p + "00").slice(0, 2));
}

/** Keypad text shown with Indian grouping while typing: "123456.5" -> "1,23,456.5". */
export function groupTyped(text: string): string {
  if (!text) return "0";
  const [r, p] = text.split(".");
  const grouped = new Intl.NumberFormat("en-IN").format(Number(r));
  return p === undefined ? grouped : `${grouped}.${p}`;
}
