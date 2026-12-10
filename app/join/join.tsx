"use client";

import { Heart } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { BackHeader, Screen, ScreenSkeleton } from "@/components/app/screen";
import { Avatar, SwatchPicker } from "@/components/ui/people";
import { Banner, Button, EmptyState, TextField } from "@/components/ui/primitives";
import { api } from "@/lib/data";
import { useAction, useLive, useMounted } from "@/lib/data/hooks";
import type { PartnerColour } from "@/lib/partners";

const reasons = {
  invalid: "This invite isn't valid any more. Ask your partner to send a new one.",
  expired: "This invite expired. Ask your partner to make a new one from Home.",
  already_in_couple: "You're already in a couple on this account. Unlink first in Settings, or sign in with another email.",
  own_invite: "That's your own invite. Send it to your partner instead.",
  too_many_attempts: "Too many tries with the wrong code. Wait 15 minutes, or ask your partner for the link instead.",
};

// S07 Join your partner.
export function Join() {
  const params = useSearchParams();
  const router = useRouter();
  const mounted = useMounted();
  const [typed, setTyped] = useState("");
  const [key, setKey] = useState(params.get("t") ?? params.get("code") ?? "");
  const preview = useLive(() => (key ? api.previewInvite(key) : Promise.resolve(null)), [key]);
  const [name, setName] = useState<string | null>(null);
  const [colour, setColour] = useState<PartnerColour | null>(null);
  const accept = useAction(async () => {
    const r = await api.acceptInvite(key, { name: name ?? undefined, colour: colour ?? undefined });
    if (!r.ok) throw new Error(reasons[r.reason]);
    sessionStorage.removeItem("couples-join");
    router.replace("/home");
  });

  if (!mounted || (key && preview.loading)) return <ScreenSkeleton />;
  const signedIn = !!api.getSession();
  const p = preview.data;

  if (!key || (!p && !preview.loading)) {
    return (
      <Screen className="px-6">
        <BackHeader title="Join your partner" back="/welcome" />
        {key && <div className="mt-4"><Banner tone="warning">{reasons.invalid}</Banner></div>}
        <form className="mt-6 grid gap-4" onSubmit={(e) => { e.preventDefault(); setKey(typed); }}>
          <TextField label="Invite code" placeholder="6 letters or numbers" autoCapitalize="characters" autoComplete="off" maxLength={8}
            value={typed} onChange={(e) => setTyped(e.target.value.toUpperCase())} hint="Your partner can see it on their Home screen." />
          <Button type="submit" size="lg" block disabled={typed.replace(/\s/g, "").length < 6}>Find invite</Button>
        </form>
      </Screen>
    );
  }

  if (p!.expired) {
    return (
      <Screen className="px-6 pt-16">
        <EmptyState icon={Heart} title="This invite expired" body={reasons.expired} />
      </Screen>
    );
  }

  const me = { name: (name ?? p!.placeholderName) || "?", colour: colour ?? p!.placeholderColour };
  return (
    <Screen className="flex flex-col px-6">
      <div className="flex flex-1 flex-col items-center pt-16 text-center">
        <div className="flex -space-x-3">
          {!p!.fromCode && <Avatar person={{ name: p!.inviterName, colour: p!.inviterColour }} size={88} />}
          <Avatar person={me} size={88} />
        </div>
        {p!.fromCode ? (
          <>
            <h1 className="mt-6 text-2xl">Join with code {key.toUpperCase()}</h1>
            <p className="mt-2 text-muted">Add your name and colour, then join. Anything your partner has added so far is already there.</p>
          </>
        ) : (
          <>
            <h1 className="mt-6 text-2xl">{p!.inviterName} invited you</h1>
            <p className="mt-2 text-muted">Join to see and add shared expenses together. Anything {p!.inviterName} has added so far is already there.</p>
          </>
        )}
      </div>
      {signedIn ? (
        <form className="mt-8 grid gap-5 pb-8" onSubmit={(e) => { e.preventDefault(); accept.run(); }}>
          <TextField label="Your name" value={name ?? p!.placeholderName} maxLength={40} onChange={(e) => setName(e.target.value)} />
          <div>
            <p className="mb-2 text-sm font-semibold">Your colour</p>
            <SwatchPicker value={me.colour} onChange={setColour} partner={p!.fromCode ? undefined : { name: p!.inviterName, colour: p!.inviterColour }} />
          </div>
          {accept.error && <Banner tone="danger">{accept.error}</Banner>}
          <Button type="submit" size="lg" block loading={accept.pending} disabled={!me.name.trim() || me.name === "?"}>{p!.fromCode ? "Join" : `Join ${p!.inviterName}`}</Button>
        </form>
      ) : (
        <div className="mt-8 grid gap-3 pb-8">
          <Button size="lg" block onClick={() => { sessionStorage.setItem("couples-join", key); router.push("/welcome"); }}>Sign in to join</Button>
          <p className="text-center text-sm text-muted">Use your own email, not {p!.inviterName}&apos;s. You&apos;ll each have your own login.</p>
        </div>
      )}
    </Screen>
  );
}
