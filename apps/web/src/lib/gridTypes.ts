// Types for the official GRID aggregate scouting bundle.

export interface GridBounds {
  min: { x: number; y: number };
  max: { x: number; y: number };
}

export interface GridCallout {
  name: string;
  x: number;
  y: number;
}

export interface GridSiteBox {
  label: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface GridMapMeta {
  id: string;
  label: string;
  callouts: GridCallout[];
  sites: GridSiteBox[];
  lanes: number[][][];
  spawn: { x: number; y: number };
}

export interface GridUtilityRow {
  kind: "cast" | "landing";
  team: string;
  opponent: string;
  map: string;
  side: string;
  ability: string;
  abilityLabel: string;
  category: string;
  bucket: string;
  bx: number;
  by: number;
  casts: number;
  rounds: number;
  matches: number;
  landingEstimates: number;
  topAgent?: string | null;
  zone?: string;
  denominator?: number | null;
  share?: number | null;
  ci?: [number, number] | null;
}

export interface GridOperatorHeatRow {
  team: string;
  opponent: string;
  player: string;
  map: string;
  side: string;
  bucket: string;
  bx: number;
  by: number;
  samples: number;
  rounds: number;
  matches: number;
  zone?: string;
  depth?: "forward" | "deep";
}

export interface GridOperatorBuyRow {
  team: string;
  player: string;
  map: string;
  side: string;
  possessionRounds: number;
  roundsPlayed: number;
  buyRate: number;
  ci?: [number, number];
}

export interface GridHandoffRow {
  team: string;
  map: string;
  changes: number;
}

export interface GridInsight {
  id: string;
  type: "utility" | "operator" | "self";
  scope?: "self" | "opponent";
  team: string;
  opponent: string;
  map: string;
  mapLabel?: string;
  title: string;
  statement: string;
  evidence: {
    casts?: number;
    rounds?: number;
    matches?: number;
    denominator?: number;
    possessionRounds?: number;
    roundsPlayed?: number;
    samples?: number;
    ci?: number[];
  };
  counter: string;
  zone: string;
  bucket: string;
  category: string;
  ability?: string | null;
  abilityLabel?: string | null;
  side?: string | null;
  agent?: string | null;
  player?: string | null;
  heat: { bx: number; by: number; weight: number }[];
  curated?: boolean;
}

export interface GridTeamRow {
  team: string;
  matches: number;
  maps: string[];
  opponents: { opponent: string; matches: number }[];
}

export interface GridTeamSideRound {
  team: string;
  map: string;
  side: string;
  rounds: number;
}

export interface GridBundle {
  generatedAt: string;
  assembledAt: string;
  source: string;
  selection: string;
  coverage: { series: number; maps: number; rounds: number; abilityCasts: number; operatorDamageEvents: number };
  cloud9Coverage: { series: number; maps: number; rounds: number; abilityCasts: number; operatorDamageEvents: number };
  denominatorCoverage: string;
  maps: Record<string, GridBounds>;
  mapMeta: Record<string, GridMapMeta>;
  utility: GridUtilityRow[];
  operatorHeat: GridOperatorHeatRow[];
  operatorBuy: GridOperatorBuyRow[];
  operatorHandoffs: GridHandoffRow[];
  insights: GridInsight[];
  teamSideRounds: GridTeamSideRound[];
  teams: GridTeamRow[];
  note: string;
}

export interface GridZoneRow {
  zone: string;
  casts: number;
  rounds: number;
  matches: number;
  rows: number;
  share: number;
  bx: number;
  by: number;
  topAbility: string | null;
  abilities: Record<string, number>;
}

export interface GridAbilityRow {
  ability: string;
  abilityLabel: string;
  category: string;
  casts: number;
  rounds: number;
  matches: number;
  topAgent?: string | null;
  landingEstimates: number;
  share: number;
}

export interface GridUtilityProfile {
  rows: GridUtilityRow[];
  zones: GridZoneRow[];
  abilities: GridAbilityRow[];
  totals: { casts: number; roundsWithCast: number; matches: number; landingEstimates: number };
}

export interface GridHolder {
  player: string;
  possessionRounds: number;
  roundsPlayed: number;
  buyRate: number | null;
  ci: [number, number] | null;
  bestMap: string | null;
  bestMapBuyRate: number | null;
  maps: string[];
  sides: string[];
  damageSamples: number;
  damageRounds: number;
  damageMatches: number;
}

export interface GridOperatorProfile {
  heat: GridOperatorHeatRow[];
  buy: GridOperatorBuyRow[];
  holders: GridHolder[];
  handoffs: GridHandoffRow[];
  handoffTotal: number;
  timing: { bucket: string; samples: number; rounds: number; share: number }[];
  setupDepth: { depth: "forward" | "deep"; label: string; samples: number; rounds: number; share: number }[];
  zones: { zone: string; samples: number; rounds: number; matches: number; share: number; ci: [number, number]; bx: number; by: number; topPlayer: string | null }[];
  totals: { samples: number; rounds: number; matches: number; possessionRounds: number; roundsPlayed: number; holders: number };
}

export interface GridCitation {
  label: string;
  detail: string;
  kind: string;
}

export interface GridAnalystResponse {
  team: string;
  map: string | null;
  question: string;
  answer: string;
  citations: GridCitation[];
  follow_ups: string[];
  engine: "llm" | "heuristic";
  intent: string;
  grounded: boolean;
  evidence_count: number;
  latency_ms: number;
}

export interface GridOverview {
  generatedAt: string;
  assembledAt: string;
  source: string;
  selection: string;
  note: string;
  coverage: GridBundle["coverage"];
  cloud9Coverage: GridBundle["cloud9Coverage"];
  denominatorCoverage: string;
  maps: { id: string; label: string; bounds: GridBounds; meta: GridMapMeta }[];
  teams: GridTeamRow[];
  categories: { id: string; label: string; abilityCount: number }[];
  abilities: { id: string; label: string; category: string }[];
  agents: string[];
  players: string[];
  buckets: string[];
  counts: Record<string, number>;
}
