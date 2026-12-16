"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { SetupStep } from "@/components/app/setup-step";
import { Avatar, SwatchPicker } from "@/components/ui/people";
import { Button, TextField } from "@/components/ui/primitives";
import { coloursWorkTogether, partnerColours, type PartnerColour } from "@/lib/partners";
import { readDraft, writeDraft } from "@/lib/setup";

// S04 Your partner: a placeholder they claim when they join.
export default function Partner() {
  const router = useRouter();
  const [draft] = useState(() => (typeof window === "undefined" ? {} : readDraft()));
  const mine = draft.me?.colour ?? "amber";
  const firstGood = partnerColours.find((c) => coloursWorkTogether(c, mine)) ?? "violet";
  const [name, setName] = useState(draft.partner?.name ?? "");
  const [colour, setColour] = useState<PartnerColour>(draft.partner?.colour && coloursWorkTogether(draft.partner.colour, mine) ? draft.partner.colour : (mine === "amber" ? "violet" : firstGood));
  const [touched, setTouched] = useState(false);
  const error = touched && !name.trim() ? "Add your partner's name. They can change it when they join." : undefined;
  const next = () => {
    setTouched(true);
    if (!name.trim()) return;
    writeDraft({ partner: { name: name.trim(), colour } });
    router.push("/setup/split");
  };
  return (
    <SetupStep step={2} title="Your partner" intro="Start without them. They'll pick this up when they join, and can change it." back="/setup/profile"
      footer={<Button size="lg" block onClick={next}>Next</Button>}>
      <form className="grid gap-6" onSubmit={(e) => { e.preventDefault(); next(); }}>
        <div className="flex justify-center">
          <Avatar person={{ name: name || "?", colour }} size={88} />
        </div>
        <TextField label="Their name" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} onBlur={() => setTouched(true)} error={error} />
        <div>
          <p className="mb-2 text-sm font-semibold">Their colour</p>
          <SwatchPicker value={colour} onChange={setColour} partner={{ name: draft.me?.name ?? "You", colour: mine }} />
        </div>
      </form>
    </SetupStep>
  );
}
