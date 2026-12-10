"use client";

import { Loader2, ChevronRight, CircleAlert, Clock, Info, TriangleAlert, X, type LucideIcon } from "lucide-react";
import { RadioGroup, Switch as RadixSwitch } from "radix-ui";
import { forwardRef, useId, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode } from "react";
import { cn } from "@/lib/cn";

/* ------------------------------------------------------------------ Button */

type Variant = "primary" | "secondary" | "ghost" | "danger" | "inverse";
type Size = "sm" | "md" | "lg";

const variantClass: Record<Variant, string> = {
  primary: "bg-accent text-on-accent hover:bg-accent-hover",
  secondary: "bg-surface-2 text-fg hover:bg-border",
  ghost: "bg-transparent text-accent-text hover:bg-surface-2",
  danger: "bg-danger text-on-danger hover:brightness-95",
  inverse: "bg-inverse text-on-inverse hover:opacity-90",
};
const sizeClass: Record<Size, string> = {
  sm: "h-8 px-3 text-sm font-semibold gap-1.5",
  md: "h-11 px-4 text-sm font-semibold gap-2",
  lg: "h-13 px-6 text-base font-semibold gap-2",
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  loading?: boolean;
  icon?: LucideIcon;
  block?: boolean;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = "primary", size = "md", loading, icon: Icon, block, className, children, disabled, ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={cn(
        "inline-flex select-none items-center justify-center rounded-pill transition-[background-color,transform,opacity] duration-[var(--motion-fast)] active:scale-[.98] disabled:pointer-events-none disabled:opacity-45",
        // sm buttons are 32px tall; the hit area still reaches 44px
        size === "sm" && "relative after:absolute after:-inset-1.5 after:content-['']",
        variantClass[variant],
        sizeClass[size],
        block && "w-full",
        className,
      )}
      {...rest}
    >
      {loading ? <Loader2 aria-hidden className="size-4 animate-spin" /> : Icon ? <Icon aria-hidden className="size-4" /> : null}
      {children}
    </button>
  );
});

export function IconButton({
  label, icon: Icon, tinted, className, ...rest
}: { label: string; icon: LucideIcon; tinted?: boolean } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      aria-label={label}
      className={cn(
        "relative inline-grid size-9 place-items-center rounded-pill text-fg transition-colors after:absolute after:-inset-1 after:content-[''] hover:bg-surface-2 active:bg-border disabled:opacity-45",
        tinted && "bg-surface-2 hover:bg-border",
        className,
      )}
      {...rest}
    >
      <Icon aria-hidden className="size-5" />
    </button>
  );
}

/* -------------------------------------------------------------------- Card */

export function Card({ className, children, as: Tag = "section", ...rest }: {
  className?: string; children: ReactNode; as?: "section" | "div" | "article";
} & React.HTMLAttributes<HTMLElement>) {
  return (
    <Tag className={cn("rounded-lg bg-surface p-4 shadow-card", className)} {...rest}>
      {children}
    </Tag>
  );
}

export function CardTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-3 flex items-center justify-between gap-2">
      <h2 className="text-base font-semibold">{children}</h2>
      {action}
    </div>
  );
}

/* ------------------------------------------------------- Segmented control */

export function Segmented<T extends string>({
  label, options, value, onChange, size = "md", className,
}: {
  label: string;
  options: { value: T; label: string; icon?: LucideIcon }[];
  value: T;
  onChange: (v: T) => void;
  size?: "sm" | "md";
  className?: string;
}) {
  return (
    <RadioGroup.Root
      aria-label={label}
      value={value}
      onValueChange={(v) => onChange(v as T)}
      orientation="horizontal"
      className={cn("inline-flex rounded-pill bg-surface-2 p-1", className)}
    >
      {options.map((o) => (
        <RadioGroup.Item
          key={o.value}
          value={o.value}
          className={cn(
            "inline-flex items-center justify-center gap-1.5 rounded-pill font-semibold text-muted transition-colors duration-[var(--motion-base)] data-[state=checked]:bg-inverse data-[state=checked]:text-on-inverse",
            size === "sm" ? "h-7 px-3 text-xs" : "h-9 px-4 text-sm",
          )}
        >
          {o.icon && <o.icon aria-hidden className="size-3.5" />}
          {o.label}
        </RadioGroup.Item>
      ))}
    </RadioGroup.Root>
  );
}

/* ------------------------------------------------------------------ Switch */

export function Switch({ label, description, checked, onCheckedChange, disabled }: {
  label: string; description?: string; checked: boolean; onCheckedChange: (v: boolean) => void; disabled?: boolean;
}) {
  const id = useId();
  return (
    <div className="flex min-h-13 items-center justify-between gap-4">
      <label htmlFor={id} className={cn("flex-1", disabled && "opacity-45")}>
        <span className="block text-base">{label}</span>
        {description && <span className="block text-sm text-muted">{description}</span>}
      </label>
      <RadixSwitch.Root
        id={id}
        checked={checked}
        onCheckedChange={onCheckedChange}
        disabled={disabled}
        className="relative h-7 w-12 shrink-0 rounded-pill bg-border-input transition-colors data-[state=checked]:bg-accent disabled:opacity-45"
      >
        <RadixSwitch.Thumb className="block size-6 translate-x-0.5 rounded-pill bg-white shadow-card transition-transform duration-[var(--motion-fast)] data-[state=checked]:translate-x-[22px]" />
      </RadixSwitch.Root>
    </div>
  );
}

/* -------------------------------------------------------------- Text field */

export function TextField({
  label, hint, error, prefix, className, ...rest
}: { label: string; hint?: string; error?: string; prefix?: string } & InputHTMLAttributes<HTMLInputElement>) {
  const id = useId();
  const describedBy = error ? `${id}-error` : hint ? `${id}-hint` : undefined;
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1.5 block text-sm font-semibold">{label}</label>
      <div
        className={cn(
          "flex h-12 items-center rounded-md border bg-surface px-3 transition-colors focus-within:border-accent focus-within:ring-2 focus-within:ring-accent/25",
          error ? "border-danger" : "border-border-input",
        )}
      >
        {prefix && <span className="mr-1.5 text-muted">{prefix}</span>}
        <input
          id={id}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          className="h-full w-full bg-transparent text-base text-fg outline-none placeholder:text-muted disabled:opacity-45"
          {...rest}
        />
      </div>
      {error ? (
        <p id={`${id}-error`} className="mt-1.5 flex items-center gap-1.5 text-sm text-danger-text">
          <CircleAlert aria-hidden className="size-4" /> {error}
        </p>
      ) : hint ? (
        <p id={`${id}-hint`} className="mt-1.5 text-sm text-muted">{hint}</p>
      ) : null}
    </div>
  );
}

/* -------------------------------------------------------------- Radio card */

export function RadioCards<T extends string>({ label, options, value, onChange }: {
  label: string;
  options: { value: T; title: string; description?: string; trailing?: ReactNode; disabled?: boolean }[];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <RadioGroup.Root aria-label={label} value={value} onValueChange={(v) => onChange(v as T)} className="grid gap-2">
      {options.map((o) => (
        <RadioGroup.Item
          key={o.value}
          value={o.value}
          disabled={o.disabled}
          className="group flex min-h-14 w-full items-center gap-3 rounded-lg border border-border bg-surface px-4 py-3 text-left transition-colors data-[state=checked]:border-accent data-[state=checked]:ring-1 data-[state=checked]:ring-accent disabled:opacity-45"
        >
          <span className="grid size-5 shrink-0 place-items-center rounded-pill border-2 border-border-input group-data-[state=checked]:border-accent">
            <RadioGroup.Indicator className="size-2.5 rounded-pill bg-accent" />
          </span>
          <span className="flex-1">
            <span className="block text-base font-semibold">{o.title}</span>
            {o.description && <span className="block text-sm text-muted">{o.description}</span>}
          </span>
          {o.trailing}
        </RadioGroup.Item>
      ))}
    </RadioGroup.Root>
  );
}

/* ---------------------------------------------------------------- Skeleton */

export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={cn("animate-shimmer rounded-sm bg-surface-2", className)} />;
}

/* ------------------------------------------------------------------ Banner */

const bannerTone = {
  info: { cls: "bg-accent-soft text-on-accent-soft", icon: Info },
  warning: { cls: "bg-warning-soft text-on-warning-soft", icon: TriangleAlert },
  danger: { cls: "bg-danger-soft text-on-danger-soft", icon: CircleAlert },
};

export function Banner({ tone = "info", icon, children, action, onDismiss }: {
  tone?: keyof typeof bannerTone; icon?: LucideIcon; children: ReactNode; action?: ReactNode; onDismiss?: () => void;
}) {
  const t = bannerTone[tone];
  const Icon = icon ?? t.icon;
  return (
    <div role="status" className={cn("flex items-start gap-3 rounded-lg px-4 py-3", t.cls)}>
      <Icon aria-hidden className="mt-0.5 size-5 shrink-0" />
      <div className="flex-1 text-sm">
        {children}
        {action && <div className="mt-2">{action}</div>}
      </div>
      {onDismiss && (
        <button aria-label="Dismiss" onClick={onDismiss} className="relative -m-1 rounded-pill p-1 after:absolute after:-inset-2 after:content-['']">
          <X aria-hidden className="size-4" />
        </button>
      )}
    </div>
  );
}

/* ------------------------------------------------------------- Empty state */

export function EmptyState({ icon: Icon, title, body, action }: {
  icon: LucideIcon; title: string; body: string; action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center px-6 py-10 text-center">
      <div className="mb-4 grid size-16 place-items-center rounded-pill bg-accent-soft text-on-accent-soft">
        <Icon aria-hidden className="size-7" />
      </div>
      <h3 className="text-lg">{title}</h3>
      <p className="mt-1 max-w-72 text-sm text-muted">{body}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

/* --------------------------------------------------------------- Sync badge */

export function SyncBadge({ state, onRetry }: { state: "synced" | "waiting" | "failed"; onRetry?: () => void }) {
  if (state === "synced") return null;
  if (state === "waiting")
    return (
      <span className="inline-flex items-center gap-1 text-xs text-muted">
        <Clock aria-hidden className="size-3.5" /> Waiting to sync
      </span>
    );
  return (
    <span className="inline-flex items-center gap-1 text-xs text-danger-text">
      <CircleAlert aria-hidden className="size-3.5" /> Not synced
      {onRetry && (
        <button onClick={onRetry} className="ml-1 font-semibold underline underline-offset-2">Retry</button>
      )}
    </span>
  );
}

/* ---------------------------------------------------------------- List row */

export function ListRow({ icon: Icon, label, value, destructive, href, onClick, disabled }: {
  icon?: LucideIcon; label: string; value?: string; destructive?: boolean; href?: string; onClick?: () => void; disabled?: boolean;
}) {
  const body = (
    <>
      {Icon && <Icon aria-hidden className={cn("size-5", destructive ? "text-danger-text" : "text-muted")} />}
      <span className={cn("flex-1 text-base", destructive && "text-danger-text")}>{label}</span>
      {value && <span className="text-sm text-muted">{value}</span>}
      {!destructive && <ChevronRight aria-hidden className="size-4 text-muted" />}
    </>
  );
  const cls = cn(
    "flex min-h-13 w-full items-center gap-3 px-4 text-left transition-colors hover:bg-surface-2 active:bg-surface-2",
    disabled && "pointer-events-none opacity-45",
  );
  return href ? <a href={href} className={cls}>{body}</a> : <button onClick={onClick} disabled={disabled} className={cls}>{body}</button>;
}

export function ListGroup({ children, label }: { children: ReactNode; label?: string }) {
  return (
    <div>
      {label && <h3 className="mb-2 px-4 text-xs font-semibold uppercase tracking-wide text-muted">{label}</h3>}
      <div className="divide-y divide-border overflow-hidden rounded-lg bg-surface shadow-card">{children}</div>
    </div>
  );
}

/* -------------------------------------------------------------- Chip choice */

/** A small single-choice group drawn as chips. Pass "" as a value to allow none. */
export function ChipChoice<T extends string>({ label, options, value, onChange, hideLabel }: {
  label: string; options: { value: T; label: string }[]; value: T | ""; onChange: (v: T | "") => void; hideLabel?: boolean;
}) {
  const id = useId();
  return (
    <div>
      <p id={id} className={hideLabel ? "sr-only" : "mb-2 text-sm font-semibold"}>{label}</p>
      <RadioGroup.Root aria-labelledby={id} value={value} onValueChange={(v) => onChange(v as T)} orientation="horizontal" className="flex flex-wrap gap-2">
        {options.map((o) => (
          <RadioGroup.Item
            key={o.value}
            value={o.value}
            onClick={() => { if (o.value === value) onChange(""); }}
            className="inline-flex h-10 items-center rounded-pill bg-surface-2 px-4 text-sm font-semibold transition-colors data-[state=checked]:bg-accent-soft data-[state=checked]:text-on-accent-soft data-[state=checked]:ring-2 data-[state=checked]:ring-accent"
          >
            {o.label}
          </RadioGroup.Item>
        ))}
      </RadioGroup.Root>
    </div>
  );
}
