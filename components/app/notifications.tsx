"use client";

import { BellOff, BellRing, Share, Smartphone } from "lucide-react";
import { useEffect, useState } from "react";
import { INSTALL_DISMISSED, installed } from "@/components/app/install";
import { BackHeader, Screen, ScreenSkeleton } from "@/components/app/screen";
import { useToast } from "@/components/ui/overlay";
import { Banner, Button, Card, CardTitle, Switch, TextField } from "@/components/ui/primitives";
import { api, type NotificationPrefs } from "@/lib/data";
import { useAction, useCouple, useLive } from "@/lib/data/hooks";
import { clockLabel } from "@/lib/notify";
import { pushState, turnOffPush, turnOnPush, type PushState } from "@/lib/push";

/** This browser's notification state, read once after the first render. */
export function usePushState() {
  const [state, setState] = useState<PushState | null>(null);
  useEffect(() => {
    let live = true;
    pushState().then((s) => live && setState(s), () => live && setState("unsupported"));
    return () => { live = false; };
  }, []);
  return [state, setState] as const;
}

// S31 Notifications: this phone on or off, which kinds, and quiet hours.
export function NotificationSettings() {
  const prefs = useLive(() => api.notificationPrefs());
  const couple = useCouple();
  if (prefs.error) {
    return (
      <Screen>
        <BackHeader title="Notifications" back="/settings" />
        <div className="px-4"><Banner tone="danger">{prefs.error.message || "Couldn't load your settings. Try again."}</Banner></div>
      </Screen>
    );
  }
  if (!prefs.data || !couple.data) return <ScreenSkeleton />;
  return <Settings initial={prefs.data} partner={couple.data.partner.name} />;
}

function Settings({ initial, partner }: { initial: NotificationPrefs; partner: string }) {
  const toast = useToast();
  const [p, setP] = useState(initial);
  const [quietOn, setQuietOn] = useState(initial.quietStart != null);
  const [start, setStart] = useState(initial.quietStart ?? "22:00");
  const [end, setEnd] = useState(initial.quietEnd ?? "07:00");

  const save = useAction(async (next: NotificationPrefs, message?: string) => {
    await api.setNotificationPrefs(next);
    setP(next);
    if (message) toast({ text: message, tone: "success" });
    return true;
  });
  const flip = (key: "partnerActivity" | "budgetAlerts" | "billReminders" | "weeklySummary") => (on: boolean) => {
    const next = { ...p, [key]: on };
    setP(next);
    save.run(next).then((r) => { if (r === undefined) setP(p); });
  };

  const savedQuiet = p.quietStart != null;
  const quietChanged = quietOn !== savedQuiet || (quietOn && (start !== p.quietStart || end !== p.quietEnd));
  const sameTime = quietOn && start === end;

  return (
    <Screen>
      <BackHeader title="Notifications" back="/settings" />
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 px-4">
        <ThisDevice />

        <Card>
          <CardTitle>Tell me when</CardTitle>
          <div className="grid divide-y divide-border">
            <Switch label={`${partner} adds or changes something`} description="New expenses, edits, settle-ups and goal money"
              checked={p.partnerActivity} onCheckedChange={flip("partnerActivity")} />
            <Switch label="A budget is getting close" description="At 80% and when it's used up"
              checked={p.budgetAlerts} onCheckedChange={flip("budgetAlerts")} />
            <Switch label="Reminders" description="A repeating cost coming due, and settling up at the end of a period"
              checked={p.billReminders} onCheckedChange={flip("billReminders")} />
            <Switch label="Weekly recap" description="Monday morning: last week against your usual week"
              checked={p.weeklySummary} onCheckedChange={flip("weeklySummary")} />
          </div>
        </Card>

        <Card className="grid gap-3">
          <Switch label="Quiet hours" description="Nothing buzzes in this window. It still shows up in Activity."
            checked={quietOn} onCheckedChange={setQuietOn} />
          {quietOn && (
            <div className="grid grid-cols-2 gap-3">
              <TextField label="From" type="time" required value={start} onChange={(e) => setStart(e.target.value)} />
              <TextField label="Until" type="time" required value={end} onChange={(e) => setEnd(e.target.value)} />
            </div>
          )}
          {sameTime && <p className="text-sm text-danger-text">Pick two different times.</p>}
          {quietOn && !sameTime && start && end && (
            <p className="text-sm text-muted">Quiet from {clockLabel(start)} until {clockLabel(end)}{start > end ? " the next morning" : ""}, in your couple&apos;s time zone.</p>
          )}
          <Button variant="secondary" disabled={!quietChanged || sameTime || (quietOn && (!start || !end))} loading={save.pending}
            onClick={() => save.run({ ...p, quietStart: quietOn ? start : null, quietEnd: quietOn ? end : null }, quietOn ? "Quiet hours saved" : "Quiet hours off")}>
            Save quiet hours
          </Button>
        </Card>
        {save.error && <Banner tone="danger">{save.error}</Banner>}
        <p className="px-1 pb-6 text-sm text-muted">These choices follow you to every phone and computer you sign in on.</p>
      </div>
    </Screen>
  );
}

function ThisDevice() {
  const [state, setState] = usePushState();
  const toggle = useAction(async (on: boolean) => setState(await (on ? turnOnPush() : turnOffPush())));

  if (state === null) return <Card><div className="h-13" aria-hidden /></Card>;
  if (state === "install") {
    return (
      <Banner icon={Smartphone}>
        <strong>On iPhone, add the app to your Home Screen first.</strong> In Safari tap <Share aria-label="Share" className="inline size-4 align-text-bottom" />,
        then &quot;Add to Home Screen&quot;, and open it from there. Notifications can be turned on inside it.
      </Banner>
    );
  }
  if (state === "unsupported") {
    return <Banner icon={BellOff}>This browser can&apos;t show notifications. The choices below still apply on your other devices.</Banner>;
  }
  if (state === "denied") {
    return (
      <Banner tone="warning" icon={BellOff}>
        <strong>Notifications are blocked for this app.</strong> Allow them in your browser&apos;s site settings, then come back here.
      </Banner>
    );
  }
  return (
    <Card>
      <Switch label="Notifications on this device" description={state === "on" ? "On. You'll hear about the things below." : "Off. Turn on to hear about the things below."}
        checked={state === "on"} disabled={toggle.pending} onCheckedChange={(on) => toggle.run(on)} />
      {toggle.error && <p className="mt-2 text-sm text-danger-text">{toggle.error}</p>}
    </Card>
  );
}

const DISMISSED = "couples:push-card-dismissed";

/** A one-time nudge on Home: only when this phone could get notifications and hasn't been asked. */
export function PushCard() {
  const [state, setState] = usePushState();
  const [hidden, setHidden] = useState(true);
  useEffect(() => {
    // Reading browser-only facts once, after the first render. One card at a time: the install card comes first, until it's done or dismissed.
    const installCardGone = installed() || !!localStorage.getItem(INSTALL_DISMISSED);
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setHidden(!installCardGone || !!localStorage.getItem(DISMISSED) || typeof Notification === "undefined" || Notification.permission !== "default");
  }, []);
  const on = useAction(async () => {
    const s = await turnOnPush();
    setState(s);
    localStorage.setItem(DISMISSED, "1");
  });
  if (hidden || state !== "off") return null;
  return (
    <Banner icon={BellRing} onDismiss={() => { localStorage.setItem(DISMISSED, "1"); setHidden(true); }}
      action={<Button size="sm" loading={on.pending} onClick={() => on.run()}>Turn on notifications</Button>}>
      <strong>Know when your partner adds something.</strong> You choose which kinds in Settings.
      {on.error && <span className="mt-1 block">{on.error}</span>}
    </Banner>
  );
}
