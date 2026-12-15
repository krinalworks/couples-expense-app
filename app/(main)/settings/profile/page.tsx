"use client";

import { useState } from "react";
import { PhotoPicker } from "@/components/app/photo-picker";
import { BackHeader, Screen, ScreenSkeleton } from "@/components/app/screen";
import { useToast } from "@/components/ui/overlay";
import { SwatchPicker } from "@/components/ui/people";
import { Banner, Button, ChipChoice, TextField } from "@/components/ui/primitives";
import { api, type Gender, type Member } from "@/lib/data";
import { useAction, useCouple } from "@/lib/data/hooks";
import { person } from "@/lib/view";

// S28 Profile: photo, name, colour, gender.
export default function ProfilePage() {
  const c = useCouple();
  if (!c.data) return <ScreenSkeleton />;
  return <ProfileForm me={c.data.me} partner={c.data.partner} />;
}

function ProfileForm({ me, partner }: { me: Member; partner: Member }) {
  const toast = useToast();
  const [name, setName] = useState(me.name);
  const [colour, setColour] = useState(me.colour);
  const [gender, setGender] = useState<Gender | "">(me.gender ?? "");
  const save = useAction(async () => {
    await api.updateMember(me.id, { name, colour, gender: gender || undefined });
    toast({ text: "Profile saved", tone: "success" });
  });
  const changed = name.trim() !== me.name || colour !== me.colour || (gender || undefined) !== me.gender;
  return (
    <Screen>
      <BackHeader title="Profile" back="/settings" />
      <form className="grid grid-cols-[minmax(0,1fr)] gap-6 px-4" onSubmit={(e) => { e.preventDefault(); save.run(); }}>
        <PhotoPicker person={{ ...person(me), name: name || "?", colour }}
          onPick={async (photo) => { await api.setMemberPhoto(me.id, photo); toast({ text: "Photo saved", tone: "success" }); }}
          onRemove={async () => { await api.setMemberPhoto(me.id, null); toast({ text: "Photo removed", tone: "success" }); }} />
        <TextField label="Your name" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} error={!name.trim() ? "Your name can't be empty." : undefined} />
        <div>
          <p className="mb-2 text-sm font-semibold">Your colour</p>
          <SwatchPicker value={colour} onChange={setColour} partner={person(partner)} />
        </div>
        <ChipChoice label="Gender (optional)" value={gender} onChange={setGender} options={[
          { value: "woman", label: "Woman" }, { value: "man", label: "Man" }, { value: "non_binary", label: "Non-binary" }, { value: "prefer_not", label: "Prefer not to say" },
        ]} />
        <TextField label="Email" value={api.getSession()?.email ?? ""} readOnly hint="You sign in with this. Changing it comes later." />
        {save.error && <Banner tone="danger">{save.error}</Banner>}
        <Button type="submit" size="lg" block loading={save.pending} disabled={!changed || !name.trim()}>Save</Button>
      </form>
    </Screen>
  );
}
