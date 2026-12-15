"use client";

import { Check } from "lucide-react";
import { RadioGroup } from "radix-ui";
import { useState } from "react";
import { cn } from "@/lib/cn";
import { coloursWorkTogether, initials, partnerColours, solid, tint, type PartnerColour, type Person } from "@/lib/partners";

const sizes = { 24: "text-[10px]", 32: "text-xs", 40: "text-sm", 56: "text-lg", 88: "text-2xl" } as const;
type AvatarSize = keyof typeof sizes;

export function Avatar({ person, size = 40, decorative, className }: {
  person: Person; size?: AvatarSize; decorative?: boolean; className?: string;
}) {
  // Remembers which link failed, so a new photo gets a fresh try.
  const [failedSrc, setFailedSrc] = useState<string>();
  const failed = !!person.photo && failedSrc === person.photo;
  const placeholder = person.joined === false;
  return (
    <span
      role={decorative ? undefined : "img"}
      aria-label={decorative ? undefined : person.name + (placeholder ? " (invited)" : "")}
      aria-hidden={decorative || undefined}
      className={cn(
        "relative inline-grid shrink-0 place-items-center overflow-hidden rounded-pill font-semibold text-fg",
        sizes[size],
        className,
      )}
      style={{
        width: size,
        height: size,
        background: placeholder ? "var(--surface-2)" : tint(person.colour),
        boxShadow: `inset 0 0 0 ${size >= 56 ? 3 : 2}px ${placeholder ? "var(--border-input)" : solid(person.colour)}`,
        outline: placeholder ? "2px dashed var(--border-input)" : undefined,
        outlineOffset: placeholder ? -2 : undefined,
      }}
    >
      {person.photo && !failed ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={person.photo} alt="" onError={() => setFailedSrc(person.photo)} className="size-full object-cover" />
      ) : (
        <span className={placeholder ? "text-muted" : undefined}>{initials(person.name)}</span>
      )}
    </span>
  );
}

export function AvatarPair({ a, b, size = 32 }: { a: Person; b: Person; size?: AvatarSize }) {
  return (
    <span className="inline-flex" role="img" aria-label={`${a.name} and ${b.name}`}>
      <Avatar person={a} size={size} decorative />
      <Avatar person={b} size={size} decorative className="-ml-2 ring-2 ring-surface" />
    </span>
  );
}

/** "Paid by": a radio group of the two partners. */
export function PayerToggle({ me, partner, value, onChange, future }: {
  me: Person; partner: Person; value: "me" | "partner"; onChange: (v: "me" | "partner") => void;
  /** For something not paid yet: "You pay", "Aarav pays". */
  future?: boolean;
}) {
  return (
    <RadioGroup.Root aria-label={future ? "Who pays" : "Paid by"} value={value} onValueChange={(v) => onChange(v as "me" | "partner")} className="grid grid-cols-2 gap-2">
      {([["me", me, "You"], ["partner", partner, partner.name]] as const).map(([key, p, label]) => (
        <RadioGroup.Item
          key={key}
          value={key}
          className="group flex h-14 items-center gap-2.5 rounded-lg bg-surface-2 px-3 text-left transition-colors data-[state=checked]:bg-surface"
          style={value === key ? { boxShadow: `inset 0 0 0 2px ${solid(p.colour)}` } : undefined}
        >
          <Avatar person={p} size={32} decorative />
          <span className="flex-1 text-sm font-semibold">{label} {future ? (key === "me" ? "pay" : "pays") : "paid"}</span>
          <Check aria-hidden className="size-4 opacity-0 group-data-[state=checked]:opacity-100" />
        </RadioGroup.Item>
      ))}
    </RadioGroup.Root>
  );
}

const colourName = (c: PartnerColour) => c[0].toUpperCase() + c.slice(1);

/** Partner colour picker. Colours too close to the partner's are disabled. */
export function SwatchPicker({ value, onChange, partner }: {
  value: PartnerColour; onChange: (c: PartnerColour) => void; partner?: Person;
}) {
  const clash = partnerColours.filter((c) => partner && !coloursWorkTogether(c, partner.colour));
  return (
    <div>
      <RadioGroup.Root aria-label="Your colour" value={value} onValueChange={(v) => onChange(v as PartnerColour)} orientation="horizontal" className="flex flex-wrap gap-3">
        {partnerColours.map((c) => {
          const disabled = clash.includes(c);
          return (
            <RadioGroup.Item
              key={c}
              value={c}
              disabled={disabled}
              aria-label={colourName(c) + (disabled ? `, too close to ${partner?.name}'s colour` : "")}
              className="relative grid size-11 place-items-center rounded-pill disabled:cursor-not-allowed"
              style={{ background: disabled ? "var(--surface-2)" : solid(c) }}
            >
              {disabled ? (
                <span aria-hidden className="absolute inset-2 rounded-pill opacity-40" style={{ background: solid(c) }}>
                  <span className="absolute left-1/2 top-[-3px] h-[34px] w-0.5 -translate-x-1/2 rotate-45 bg-fg" />
                </span>
              ) : (
                <RadioGroup.Indicator>
                  <Check aria-hidden className="size-5 text-white drop-shadow" strokeWidth={3} />
                </RadioGroup.Indicator>
              )}
              {value === c && <span aria-hidden className="absolute -inset-1 rounded-pill border-2 border-fg" />}
            </RadioGroup.Item>
          );
        })}
      </RadioGroup.Root>
      {partner && clash.length > 0 && (
        <p className="mt-2 text-sm text-muted">Greyed-out colours are too close to {partner.name}&rsquo;s to tell apart in charts.</p>
      )}
    </div>
  );
}
