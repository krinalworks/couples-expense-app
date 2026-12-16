"use client";

import { X } from "lucide-react";
import { AlertDialog, Toast as RadixToast } from "radix-ui";
import { createContext, useCallback, useContext, useState, type ReactNode } from "react";
import { Drawer } from "vaul";
import { cn } from "@/lib/cn";
import { Button, IconButton } from "./primitives";

/* ------------------------------------------------------------ Bottom sheet */

// A modal sheet that can be dragged down to close. Focus is trapped inside,
// Escape and the Close button close it, and focus returns to the opener.
// On screens 768px and wider it stays centred and 480px wide.
export function Sheet({ open, onOpenChange, title, description, children, footer, tall }: {
  open: boolean; onOpenChange: (o: boolean) => void; title: string; description?: string;
  children: ReactNode; footer?: ReactNode; tall?: boolean;
}) {
  return (
    <Drawer.Root open={open} onOpenChange={onOpenChange}>
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-40 bg-[rgba(10,10,15,.4)]" />
        <Drawer.Content
          className={cn(
            "fixed inset-x-0 bottom-0 z-50 mx-auto flex max-w-[480px] flex-col rounded-t-xl bg-surface shadow-pop outline-none",
            tall ? "h-[90dvh]" : "max-h-[90dvh]",
          )}
        >
          <Drawer.Handle className="mx-auto mt-2 h-1 w-9 shrink-0 rounded-pill bg-border" />
          <div className="flex items-start gap-2 px-4 pb-2 pt-3">
            <div className="flex-1">
              <Drawer.Title className="text-lg">{title}</Drawer.Title>
              {description ? (
                <Drawer.Description className="text-sm text-muted">{description}</Drawer.Description>
              ) : (
                <Drawer.Description className="sr-only">{title}</Drawer.Description>
              )}
            </div>
            <Drawer.Close asChild>
              <IconButton label="Close" icon={X} tinted />
            </Drawer.Close>
          </div>
          <div className="flex-1 overflow-y-auto px-4 pb-4">{children}</div>
          {footer && <div className="border-t border-border px-4 pb-[max(16px,env(safe-area-inset-bottom))] pt-3">{footer}</div>}
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}

/* ---------------------------------------------------------- Confirm dialog */

export function ConfirmDialog({ open, onOpenChange, title, body, confirmLabel, destructive, typeToConfirm, onConfirm }: {
  open: boolean; onOpenChange: (o: boolean) => void; title: string; body: ReactNode; confirmLabel: string;
  destructive?: boolean; typeToConfirm?: string; onConfirm: () => void;
}) {
  const [typed, setTyped] = useState("");
  const ok = !typeToConfirm || typed.trim().toLowerCase() === typeToConfirm.toLowerCase();
  return (
    <AlertDialog.Root open={open} onOpenChange={(o) => { setTyped(""); onOpenChange(o); }}>
      <AlertDialog.Portal>
        <AlertDialog.Overlay className="fixed inset-0 z-40 bg-[rgba(10,10,15,.4)]" />
        <AlertDialog.Content className="fixed left-1/2 top-1/2 z-50 w-[calc(100%-32px)] max-w-sm -translate-x-1/2 -translate-y-1/2 rounded-xl bg-surface p-5 shadow-pop">
          <AlertDialog.Title className="text-lg">{title}</AlertDialog.Title>
          <AlertDialog.Description asChild>
            <div className="mt-2 text-sm text-muted">{body}</div>
          </AlertDialog.Description>
          {typeToConfirm && (
            <label className="mt-4 block text-sm">
              <span className="font-semibold">Type <span className="text-fg">{typeToConfirm}</span> to confirm</span>
              <input
                value={typed}
                onChange={(e) => setTyped(e.target.value)}
                // Enter confirms once the word is right, like submitting a form.
                onKeyDown={(e) => {
                  if (e.key !== "Enter" || !ok) return;
                  e.preventDefault();
                  onConfirm();
                  setTyped("");
                  onOpenChange(false);
                }}
                enterKeyHint="done"
                className="mt-1.5 h-11 w-full rounded-md border border-border-input bg-surface px-3 text-base outline-none focus:border-accent focus:ring-2 focus:ring-accent/25"
              />
            </label>
          )}
          <div className="mt-5 grid grid-cols-2 gap-2">
            <AlertDialog.Cancel asChild>
              <Button variant="secondary">Cancel</Button>
            </AlertDialog.Cancel>
            <AlertDialog.Action asChild>
              <Button variant={destructive ? "danger" : "primary"} disabled={!ok} onClick={onConfirm}>{confirmLabel}</Button>
            </AlertDialog.Action>
          </div>
        </AlertDialog.Content>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}

/* ------------------------------------------------------------------- Toast */

interface ToastItem { id: number; text: string; tone: "success" | "error"; undo?: () => void }
const ToastCtx = createContext<(t: Omit<ToastItem, "id">) => void>(() => {});
export const useToast = () => useContext(ToastCtx);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const push = useCallback((t: Omit<ToastItem, "id">) => setItems((xs) => [...xs, { ...t, id: Date.now() + Math.random() }]), []);
  return (
    <ToastCtx.Provider value={push}>
      <RadixToast.Provider swipeDirection="down" label="Notification">
        {children}
        {items.map((t) => (
          <RadixToast.Root
            key={t.id}
            type={t.tone === "error" ? "foreground" : "background"}
            duration={t.tone === "error" ? Infinity : 5000}
            onOpenChange={(o) => !o && setItems((xs) => xs.filter((x) => x.id !== t.id))}
            className="flex items-center gap-3 rounded-md bg-inverse px-4 py-3 text-sm text-on-inverse shadow-pop data-[swipe=end]:translate-y-[var(--radix-toast-swipe-end-y)]"
          >
            <RadixToast.Title className="flex-1">{t.text}</RadixToast.Title>
            {t.undo && (
              <RadixToast.Action altText="Undo" asChild>
                <button onClick={t.undo} className="font-semibold underline underline-offset-2">Undo</button>
              </RadixToast.Action>
            )}
            {t.tone === "error" && (
              <RadixToast.Close aria-label="Close" className="grid size-6 place-items-center"><X aria-hidden className="size-4" /></RadixToast.Close>
            )}
          </RadixToast.Root>
        ))}
        <RadixToast.Viewport className="fixed inset-x-0 bottom-[calc(88px+env(safe-area-inset-bottom))] z-[60] mx-auto flex w-full max-w-[480px] flex-col gap-2 px-4 outline-none" />
      </RadixToast.Provider>
    </ToastCtx.Provider>
  );
}
