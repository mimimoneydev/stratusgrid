import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Pre-Match Coach Dossier — StratusGrid",
  description: "Printable pre-match coach dossier: executive brief, execute tendencies, sightline matrix, rotation discipline, counter-strat blueprint and round-by-round appendix.",
};

export default function DossierLayout({ children }: { children: React.ReactNode }) {
  return children;
}
