"use client";

/**
 * One host for the shared dialogs (settings, walkthrough, legal) plus the
 * first-visit welcome card and the device-saving messages. Any button opens a
 * panel with openPanel() from "@/lib/panels".
 */
import { useEffect, useState } from "react";
import { useTheme } from "next-themes";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { LegalModal } from "@/components/bndr/legal-modals";
import { localSaving } from "@/lib/local-saving";
import { PANEL_EVENT, openPanel, type LegalKind, type Panel } from "@/lib/panels";

const WELCOME_SEEN = "bndr:welcome-seen";

export const TOUR_STEPS: ReadonlyArray<{ title: string; body: string }> = [
  { title: "Two sites, one switch", body: "ResourceCite™ is a directory of organizations. QR Resets™ describes an early idea that is not operating yet. The switch in the top bar moves between them." },
  { title: "Find help", body: "Type in the search box, or pick a category. Press / to jump to search. “All listings and sources” in the footer shows everything on one page." },
  { title: "Use a listing", body: "Open a card to call, email, visit the website or get directions. Every listing names its source, so you can check it yourself." },
  { title: "Crisis help", body: "The round button at the bottom right opens crisis lines. In an emergency call 911. For a suicidal or mental health crisis call or text 988." },
  { title: "Keep track", body: "Save listings, group them into collections, add private notes and ratings, and record when you made contact. Dashboard shows follow-ups and weekly goals." },
  { title: "Compare and print", body: "Add up to three listings to Compare to see them side by side. You can copy or share a listing, and print pages." },
  { title: "Day and night", body: "The sun or moon button in the top bar changes the colors." },
  { title: "Shortcuts", body: "On a keyboard: / search, S saved, D dashboard, C compare, X random, Esc clear, ? help." },
  { title: "Blog", body: "Updates from BNDR LLC are in the Blog, linked in the footer." },
  { title: "Saving and settings", body: "Nothing is saved on this device unless you turn saving on. Settings (in the footer and the menu) turns it on or off, clears saved data and replays this walkthrough." },
];

function Tour({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [step, setStep] = useState(0);
  const last = step === TOUR_STEPS.length - 1;
  const close = () => {
    setStep(0);
    onClose();
  };
  return (
    <Dialog open={open} onOpenChange={(o) => !o && close()}>
      <DialogContent className="max-h-[88dvh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="text-foreground">{TOUR_STEPS[step].title}</DialogTitle>
          <DialogDescription>Step {step + 1} of {TOUR_STEPS.length}</DialogDescription>
        </DialogHeader>
        <p key={step} className="bndr-rise min-h-24 text-sm leading-relaxed text-foreground">{TOUR_STEPS[step].body}</p>
        <div className="flex items-center justify-between gap-2">
          <Button type="button" variant="ghost" onClick={close}>Close</Button>
          <div className="flex gap-2">
            <Button type="button" variant="outline" disabled={step === 0} onClick={() => setStep(step - 1)}>Back</Button>
            <Button type="button" onClick={() => (last ? close() : setStep(step + 1))}>{last ? "Done" : "Next"}</Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function Settings({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { theme, setTheme } = useTheme();
  const [, refresh] = useState(0);
  const [confirmClear, setConfirmClear] = useState(false);
  const saving = open ? localSaving() : null;
  const on = saving?.isOn() ?? false;
  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) { setConfirmClear(false); onClose(); } }}>
      <DialogContent className="max-h-[88dvh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="text-foreground">Settings</DialogTitle>
          <DialogDescription>These apply to this browser only.</DialogDescription>
        </DialogHeader>

        <div className="flex items-start justify-between gap-4">
          <label htmlFor="bndr-save-switch" className="text-sm font-medium text-foreground">
            Save on this device
            <span className="mt-1 block text-xs font-normal leading-relaxed text-muted-foreground">
              Keeps saved listings, notes, history and display choices after you leave. On a shared or monitored device, leave this off.
            </span>
          </label>
          <Switch
            id="bndr-save-switch"
            checked={on}
            onCheckedChange={(next) => {
              if (next) saving?.turnOn();
              else saving?.turnOff();
              refresh((n) => n + 1);
            }}
          />
        </div>

        <div className="flex items-center justify-between gap-4">
          <span className="text-sm font-medium text-foreground">Night view</span>
          <Switch aria-label="Night view" checked={theme === "dark"} onCheckedChange={(next) => setTheme(next ? "dark" : "light")} />
        </div>

        <div className="space-y-2 rounded-xl bg-muted/40 p-4 text-xs leading-relaxed text-foreground">
          <p>If something looks wrong or old, clear the saved data and reload. You can also clear it from your browser&apos;s “site data” settings.</p>
          {confirmClear ? (
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold">Remove all saved listings, notes and history here?</span>
              <Button
                type="button"
                size="sm"
                variant="destructive"
                onClick={() => {
                  saving?.clear();
                  window.location.reload();
                }}
              >
                Yes, clear
              </Button>
              <Button type="button" size="sm" variant="ghost" onClick={() => setConfirmClear(false)}>Keep</Button>
            </div>
          ) : (
            <Button type="button" size="sm" variant="outline" onClick={() => setConfirmClear(true)}>Clear saved data</Button>
          )}
        </div>

        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" onClick={() => { onClose(); openPanel("tour"); }}>Walkthrough</Button>
          <Button type="button" variant="ghost" onClick={() => { onClose(); openPanel("privacy"); }}>Privacy</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Non-blocking: the page stays usable, including the crisis button. */
function Welcome() {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const saving = localSaving();
    // Read after mount so server and client markup match.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setVisible(!window.localStorage.getItem(WELCOME_SEEN) && !saving?.isOn());
    const hide = () => setVisible(false);
    window.addEventListener("bndr:saving-changed", hide);
    return () => window.removeEventListener("bndr:saving-changed", hide);
  }, []);
  if (!visible) return null;
  const done = (save: boolean) => {
    if (save) localSaving()?.turnOn();
    window.localStorage.setItem(WELCOME_SEEN, "1");
    setVisible(false);
  };
  return (
    <section
      aria-label="Welcome"
      data-testid="welcome-card"
      className="bndr-rise fixed bottom-[max(0.75rem,env(safe-area-inset-bottom))] left-3 right-[5.25rem] z-30 max-h-[45dvh] overflow-y-auto rounded-2xl bg-popover p-4 text-popover-foreground shadow-[var(--shadow-surface-hover),var(--shadow-accent-soft)] sm:right-auto sm:max-w-sm print:hidden"
    >
      <h2 className="text-sm font-semibold">Welcome</h2>
      <p className="mt-1 text-xs leading-relaxed">
        Want your saved listings and settings kept on this device? Nothing is saved unless you say so. You can change this in Settings.
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button type="button" size="sm" onClick={() => done(true)}>Save on this device</Button>
        <Button type="button" size="sm" variant="outline" onClick={() => done(false)}>Don&apos;t save</Button>
        <Button type="button" size="sm" variant="ghost" onClick={() => openPanel("tour")}>Show me around</Button>
      </div>
    </section>
  );
}

export function Experience() {
  const [panel, setPanel] = useState<Panel | null>(null);

  useEffect(() => {
    const open = (event: Event) => setPanel((event as CustomEvent<Panel>).detail);
    let told = false;
    const blocked = (event: Event) => {
      const key = (event as CustomEvent<{ key: string }>).detail.key;
      if (told || key === WELCOME_SEEN) return;
      told = true;
      toast("Kept for this visit only", {
        description: "Turn on “Save on this device” to keep it.",
        action: { label: "Settings", onClick: () => openPanel("settings") },
      });
    };
    const failed = () =>
      toast.error("Your browser could not save that", {
        description: "Storage may be full or blocked. Clearing saved data usually fixes it.",
        action: { label: "Settings", onClick: () => openPanel("settings") },
      });
    window.addEventListener(PANEL_EVENT, open);
    window.addEventListener("bndr:saving-blocked", blocked);
    window.addEventListener("bndr:saving-error", failed);
    return () => {
      window.removeEventListener(PANEL_EVENT, open);
      window.removeEventListener("bndr:saving-blocked", blocked);
      window.removeEventListener("bndr:saving-error", failed);
    };
  }, []);

  const close = () => setPanel(null);
  const legal: LegalKind | null = panel && panel !== "settings" && panel !== "tour" ? panel : null;
  // The dialog keeps its content while it animates closed.
  const [shown, setShown] = useState<LegalKind>("about");
  if (legal && legal !== shown) setShown(legal);

  return (
    <>
      <Welcome />
      <Settings open={panel === "settings"} onClose={close} />
      <Tour open={panel === "tour"} onClose={close} />
      <LegalModal kind={shown} open={legal !== null} onOpenChange={(o) => !o && close()} />
    </>
  );
}
