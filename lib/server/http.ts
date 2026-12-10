import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import type { z } from "zod";

export const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store", ...headers } });

export const problem = (status: number, message: string) => json({ error: message }, status);

/** Parse and validate a JSON body. Returns the data, or a 400 response. */
export async function body<T extends z.ZodType>(req: Request, schema: T): Promise<z.infer<T> | Response> {
  let raw: unknown = {};
  const text = await req.text();
  if (text.length > 10_000) return problem(413, "Request too large.");
  if (text) {
    try {
      raw = JSON.parse(text);
    } catch {
      return problem(400, "Send JSON.");
    }
  }
  const r = schema.safeParse(raw);
  return r.success ? r.data : problem(400, "Check the details and try again.");
}

/** Constant-time string comparison, for secrets and signatures. */
export function sameSecret(a: string | null | undefined, b: string | null | undefined): boolean {
  if (!a || !b) return false;
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export const hmacHex = (secret: string, data: string) => createHmac("sha256", secret).update(data).digest("hex");

/** Only the app's own pages may call the cookie-authenticated routes. */
export function sameOrigin(req: Request): boolean {
  const origin = req.headers.get("origin");
  if (!origin) return req.headers.get("sec-fetch-site") === "same-origin";
  return origin === new URL(req.url).origin || origin === process.env.NEXT_PUBLIC_SITE_URL;
}
