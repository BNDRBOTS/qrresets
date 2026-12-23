import type { Metadata } from "next";
import { QrResetsView } from "./view";

export const metadata: Metadata = {
  title: "QR Resets™ — an early idea, not yet operating",
  description:
    "The first description of QR Resets™ by BNDR LLC. It is not operating, takes no requests or money, and sends no information anywhere.",
  alternates: { canonical: "/qr-resets" },
};

export default function Page() {
  return <QrResetsView />;
}
