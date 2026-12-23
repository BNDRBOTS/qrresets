"use client";

import { useState, type ReactNode } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Shield, FileText, Info, AlertTriangle, HeartPulse, Accessibility, Ban } from "lucide-react";
import { useSiteCopy } from "@/lib/use-site-copy";

import type { LegalKind } from "@/lib/panels";
import { BrandName } from "@/components/shared/brand-name";

export type { LegalKind };

interface LegalModalsProps {
  kind: LegalKind;
  trigger?: ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

const BODY = "space-y-4 text-sm leading-relaxed text-foreground/80";
const H = "text-sm font-semibold text-foreground";

/** The address is set by the site owner in the admin "Site copy" panel. */
function Contact({ purpose }: { purpose: string }) {
  const { contactEmail } = useSiteCopy();
  if (!contactEmail) return <p>A public contact address for {purpose} has not been published yet.</p>;
  return (
    <p>
      For {purpose}, write to{" "}
      <a className="font-medium text-primary underline underline-offset-2" href={`mailto:${contactEmail}`}>{contactEmail}</a>.
    </p>
  );
}

function PrivacyBody() {
  return (
    <div className={BODY}>
      <p>Effective December 23, 2026. ResourceCite™ and QR Resets™ are operated by BNDR LLC. You can browse without an account.</p>
      <h3 className={H}>What stays on your device</h3>
      <p>
        Saved resources, collections, notes, ratings, search history, contact log, goals and display choices are kept only in your
        browser, and only after you turn on &quot;Save on this device&quot; in Settings. While it is off they last for this visit only.
      </p>
      <h3 className={H}>What reaches our server</h3>
      <p>
        Words you search and filters you pick are sent to our server so it can return results. Our application does not store them
        with your identity. The hosting provider may keep ordinary request logs, such as IP address, browser type, time and page address.
      </p>
      <h3 className={H}>What we do not do</h3>
      <p>
        No advertising, no analytics or tracking scripts, no tracking cookies, and no sale or sharing of personal information for
        advertising. Because nothing tracks you across sites, a &quot;Do Not Track&quot; or Global Privacy Control signal changes nothing: there
        is nothing to switch off. Administrators who sign in receive a sign-in cookie.
      </p>
      <h3 className={H}>Your rights</h3>
      <p>
        Depending on where you live (for example California, Colorado, Connecticut, Virginia, Texas, Oregon or Washington) you may
        ask to see, correct or delete personal information a business holds about you, and to appeal a refusal. Data saved on your
        device is yours to remove at any time in Settings.
      </p>
      <h3 className={H}>Children</h3>
      <p>These sites are not directed to children under 13, and we do not knowingly collect their personal information.</p>
      <h3 className={H}>Links and changes</h3>
      <p>Organizations we link to have their own privacy practices. Changes to this policy are posted here with a new date.</p>
      <Contact purpose="privacy requests" />
    </div>
  );
}

function TermsBody() {
  return (
    <div className={BODY}>
      <p>
        ResourceCite is an informational resource directory. Listings and contact information do not constitute legal, medical, financial, or other professional advice and do not create a professional relationship with BNDR LLC or a listed organization.
      </p>
      <p>
        Organization details and availability can change. Confirm important contact information directly with the organization before relying on it for a time-sensitive need.
      </p>
      <p>
        Inclusion in ResourceCite is not an endorsement or guarantee of availability, eligibility, quality, or outcome. Use the directory lawfully and responsibly.
      </p>
      <p>
        QR Resets™ is an early concept, not a service. It accepts no requests and no money. Blog posts are general information and
        opinion, not professional advice.
      </p>
      <p>
        The sites are provided &quot;as is&quot;, without warranties, to the extent the law allows. Some places do not allow certain
        limits, so parts of this may not apply to you, and nothing here removes rights the law says cannot be removed.
      </p>
      <p>ResourceCite™, QR Resets™ and the BNDR marks belong to BNDR LLC.</p>
      <Contact purpose="corrections, listing removal or copyright concerns" />
    </div>
  );
}

function HealthBody() {
  return (
    <div className={BODY}>
      <p>
        This notice covers consumer health data, including under Washington&apos;s My Health My Data Act, Nevada SB 370 and
        Connecticut law.
      </p>
      <p>
        What you search for or save can suggest something about your health. Search words and filters are used only to return the
        results you asked for. Saved items and notes stay in your browser, and only if you turn saving on.
      </p>
      <p>
        We do not sell consumer health data, share it for advertising, build health profiles, or use location fences around any
        health facility. Our hosting provider processes requests on our behalf.
      </p>
      <p>You may withdraw consent to device saving, and delete what was saved, at any time in Settings.</p>
      <Contact purpose="health data access or deletion requests, or to appeal a decision" />
    </div>
  );
}

function AccessibilityBody() {
  return (
    <div className={BODY}>
      <p>
        Our target is WCAG 2.2 level AA. Text contrast, control size and automated rule checks are tested in both day and night views.
        Automated tests cannot find everything, and the sites have not had an independent accessibility audit.
      </p>
      <p>
        Keyboard shortcuts are listed under the &quot;?&quot; key. Motion is reduced when your device asks for reduced motion. The day/night
        button is in the top bar.
      </p>
      <Contact purpose="accessibility problems or a listing in another format" />
    </div>
  );
}

function MoneyBody() {
  return (
    <div className={BODY}>
      <p>
        Nothing on these sites takes money. No donation, subscription or payment is being requested, accepted or processed, and no
        card or bank details are collected. The contribution buttons and calculator on QR Resets™ only illustrate an idea.
      </p>
      <p>
        No tax deduction is offered or implied. Figures shown are planning estimates, not results, promises or an offer of any kind.
      </p>
      <p>If anyone asks you to pay in the name of QR Resets™ or ResourceCite™, do not send money.</p>
    </div>
  );
}

function AboutBody() {
  const copy = useSiteCopy();
  return (
    <div className="space-y-4 text-sm leading-relaxed text-foreground/80">
      <p>{copy.aboutText}</p>
      <p><BrandName name="ResourceCite" /> lists organizations with the source for each listing. <BrandName name="QR Resets" /> is an early idea that is not yet operating.</p>
      <Contact purpose="questions, or to help us get started" />
    </div>
  );
}

function DisclaimerBody() {
  return (
    <div className="space-y-4 text-sm leading-relaxed text-foreground/80">
      <p>
        ResourceCite is not affiliated with, endorsed by, or sponsored by every organization listed. Organization names and trademarks remain the property of their respective owners.
      </p>
      <p>
        Resource information is maintained from source material and verification evidence, but contact details and program availability can change. Verify current information directly with the organization before relying on it.
      </p>
      <p>
        ResourceCite is not an emergency-dispatch service. For an immediate emergency, use the appropriate local emergency service (911 in the United States). For a suicidal or mental health crisis, call or text 988. The Crisis Navigator provides quick access to crisis-related resources but does not replace emergency response.
      </p>
    </div>
  );
}

const CONFIG: Record<LegalKind, { title: string; icon: ReactNode; body: ReactNode }> = {
  privacy: { title: "Privacy Policy", icon: <Shield className="size-4" />, body: <PrivacyBody /> },
  terms: { title: "Terms of Use", icon: <FileText className="size-4" />, body: <TermsBody /> },
  about: { title: "About ResourceCite™", icon: <Info className="size-4" />, body: <AboutBody /> },
  disclaimer: { title: "Disclaimer", icon: <AlertTriangle className="size-4" />, body: <DisclaimerBody /> },
  health: { title: "Consumer Health Data Privacy", icon: <HeartPulse className="size-4" />, body: <HealthBody /> },
  accessibility: { title: "Accessibility", icon: <Accessibility className="size-4" />, body: <AccessibilityBody /> },
  money: { title: "Donations & Payments", icon: <Ban className="size-4" />, body: <MoneyBody /> },
};

export function LegalModal({ kind, trigger, open, onOpenChange }: LegalModalsProps) {
  const [internalOpen, setInternalOpen] = useState(false);
  const isOpen = open ?? internalOpen;
  const setOpen = onOpenChange ?? setInternalOpen;
  const cfg = CONFIG[kind];

  return (
    <Dialog open={isOpen} onOpenChange={setOpen}>
      {trigger ? <DialogTrigger asChild>{trigger}</DialogTrigger> : null}
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-foreground">
            <span className="text-primary">{cfg.icon}</span>
            {cfg.title}
          </DialogTitle>
          <DialogDescription className="sr-only">{cfg.title} from BNDR LLC.</DialogDescription>
        </DialogHeader>
        <ScrollArea className="max-h-[60dvh] overflow-y-auto pr-4">
          <div className="space-y-4">{cfg.body}</div>
        </ScrollArea>
      </DialogContent>
    </Dialog>
  );
}
