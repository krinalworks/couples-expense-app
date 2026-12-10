"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { SetupStep } from "@/components/app/setup-step";
import { Avatar, SwatchPicker } from "@/components/ui/people";
import { Button, ChipChoice, TextField } from "@/components/ui/primitives";
import type { Gender } from "@/lib/data";
import type { PartnerColour } from "@/lib/partners";
import { readDraft, writeDraft } from "@/lib/setup";

const genders: { value: Gender; label: string }[] = [
  { value: "woman", label: "Woman" },
  { value: "man", label: "Man" },
  { value: "non_binary", label: "Non-binary" },
  { value: "prefer_not", label: "Prefer not to say" },
];

// S03 Your profile. Photo upload comes with storage (M2 part 2b).
export default function Profile() {
  const router = useRouter();
  const [draft] = useState(() => (typeof window === "undefined" ? {} : readDraft()));
  const [name, setName] = useState(draft.me?.name ?? "");
  const [colour, setColour] = useState<PartnerColour>(draft.me?.colour ?? "teal");
  const [gender, setGender] = useState<Gender | "">(draft.me?.gender ?? "");
  const [touched, setTouched] = useState(false);
  const error = touched && !name.trim() ? "Add the name your partner calls you." : undefined;
  const next = () => {
    setTouched(true);
    if (!name.trim()) return;
    writeDraft({ me: { name: name.trim(), colour, gender: gender || undefined } });
    router.push("/setup/partner");
  };
  return (
    <SetupStep step={1} title="About you" intro="This is how you'll show up to your partner." back="/welcome"
      footer={<Button size="lg" block onClick={next}>Next</Button>}>
      <form className="grid gap-6" onSubmit={(e) => { e.preventDefault(); next(); }}>
        <div className="flex justify-center">
          <Avatar person={{ name: name || "?", colour }} size={88} />
        </div>
        <TextField label="Your name" value={name} maxLength={40} autoComplete="given-name" onChange={(e) => setName(e.target.value)} onBlur={() => setTouched(true)} error={error} />
        <div>
          <p className="mb-2 text-sm font-semibold">Your colour</p>
          <SwatchPicker value={colour} onChange={setColour} />
          <p className="mt-2 text-sm text-muted">Used for your share in charts and lists.</p>
        </div>
        <ChipChoice label="Gender (optional)" options={genders} value={gender} onChange={setGender} />
      </form>
    </SetupStep>
  );
}
