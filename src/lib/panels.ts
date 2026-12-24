/** One global way to open the shared settings, walkthrough and legal dialogs. */
export type LegalKind =
  | "about"
  | "privacy"
  | "terms"
  | "disclaimer"
  | "health"
  | "accessibility"
  | "money";

export const LEGAL_LINKS: ReadonlyArray<readonly [LegalKind, string]> = [
  ["privacy", "Privacy Policy"],
  ["terms", "Terms of Use"],
  ["disclaimer", "Disclaimer"],
  ["health", "Health Data Privacy"],
  ["accessibility", "Accessibility"],
  ["money", "Donations & Payments"],
  ["about", "About"],
];

export type Panel = "settings" | "tour" | LegalKind;

export const PANEL_EVENT = "bndr:open-panel";

export function openPanel(panel: Panel) {
  window.dispatchEvent(new CustomEvent(PANEL_EVENT, { detail: panel }));
}
