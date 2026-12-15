"use client";

import { Camera, Trash2 } from "lucide-react";
import { useRef, useState } from "react";
import { Avatar } from "@/components/ui/people";
import { Button } from "@/components/ui/primitives";
import type { Person } from "@/lib/partners";
import { squarePhoto } from "@/lib/photo";

/**
 * The big avatar with "Add a photo" / "Change photo" and "Remove".
 * Photos are squared and shrunk on the phone; onPick gets the small version.
 */
export function PhotoPicker({ person, onPick, onRemove, busy }: {
  person: Person; onPick: (photo: Blob) => Promise<unknown> | void; onRemove: () => Promise<unknown> | void; busy?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pending = busy || working;

  const pick = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    setWorking(true);
    try {
      await onPick(await squarePhoto(file));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't use that photo. Try another one.");
    } finally {
      setWorking(false);
      if (input.current) input.current.value = "";
    }
  };

  return (
    <div className="grid justify-items-center gap-3 pt-2">
      <button type="button" onClick={() => input.current?.click()} disabled={pending}
        aria-label={person.photo ? "Change your photo" : "Add a photo"}
        className="relative rounded-pill focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent disabled:opacity-60">
        <Avatar person={person} size={88} decorative />
        <span aria-hidden className="absolute -right-1 -bottom-1 grid size-8 place-items-center rounded-pill border-2 border-bg bg-accent text-on-accent">
          <Camera className="size-4" />
        </span>
      </button>
      <input ref={input} type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif" className="sr-only" tabIndex={-1}
        aria-hidden onChange={(e) => pick(e.target.files?.[0])} data-testid="photo-input" />
      <div className="flex flex-wrap justify-center gap-2">
        <Button type="button" size="sm" variant="secondary" icon={Camera} loading={pending} onClick={() => input.current?.click()}>
          {person.photo ? "Change photo" : "Add a photo"}
        </Button>
        {person.photo && (
          <Button type="button" size="sm" variant="ghost" icon={Trash2} disabled={pending}
            onClick={async () => { setError(null); setWorking(true); try { await onRemove(); } catch (e) { setError(e instanceof Error ? e.message : "Couldn't remove it. Try again."); } finally { setWorking(false); } }}>
            Remove
          </Button>
        )}
      </div>
      {error && <p role="alert" className="text-center text-sm text-danger-text">{error}</p>}
    </div>
  );
}
