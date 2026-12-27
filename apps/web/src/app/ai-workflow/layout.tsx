import type { ReactNode } from "react";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "AI Workflow Story — StratusGrid",
  description: "How StratusGrid combines deterministic spatial telemetry, DuckDB evidence, optional grounded LLM synthesis and JetBrains tooling to compress a coach's anti-strat workflow.",
};

export default function AiWorkflowLayout({ children }: { children: ReactNode }) {
  return children;
}
