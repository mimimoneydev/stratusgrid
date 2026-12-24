// StratusGrid shared types — mirrors the FastAPI/Pydantic models 1:1.

export type Side = "attack" | "defense";
export type Role = "Controller" | "Initiator" | "Sentinel" | "Duelist";
export type BuyTier = "Pistol" | "Eco" | "Force" | "Bonus" | "Full Buy";
export type LayerKey = "floorplan" | "heatmap" | "sightlines" | "utility" | "counter";
export type InspectorTab = "overview" | "sightlines" | "combos" | "counter" | "ai";
export type CounterToolType = "smoke" | "flash";
export type OutcomeFilter = "all" | "c9_win" | "opp_win" | "planted";
export type HeatmapMode = "kills" | "presence";

export const ROLES: Role[] = ["Controller", "Initiator", "Sentinel", "Duelist"];
export const BUY_TIERS: BuyTier[] = ["Pistol", "Eco", "Force", "Bonus", "Full Buy"];

export const ROLE_COLORS: Record<Role, string> = {
  Controller: "#38BDF8",
  Initiator: "#F59E0B",
  Sentinel: "#34D399",
  Duelist: "#FB7185",
};

export const TIER_COLORS: Record<BuyTier, string> = {
  Pistol: "#94A3B8",
  Eco: "#64748B",
  Force: "#F59E0B",
  Bonus: "#A78BFA",
  "Full Buy": "#00AEEF",
};

export interface Point {
  x: number;
  y: number;
}

export interface RawBounds {
  min_x: number;
  max_x: number;
  min_y: number;
  max_y: number;
}

export interface MapRoom {
  id: string;
  name: string;
  x: number;
  y: number;
  w: number;
  h: number;
  kind: "lane" | "site" | "room" | "corridor" | "spawn";
  elevation: string;
}

export interface MapSite {
  id: string;
  name: string;
  x: number;
  y: number;
  w: number;
  h: number;
  center: Point;
  plant_points: Point[];
}

export interface MapElevation {
  id: string;
  name: string;
  kind: "Heaven" | "Underpass";
  x: number;
  y: number;
  w: number;
  h: number;
  label_x: number;
  label_y: number;
}

export interface MapCallout {
  id: string;
  name: string;
  short: string;
  x: number;
  y: number;
  kind: "site" | "lane" | "elevation" | "spawn" | "room";
  site: string | null;
}

export interface MapWall {
  points: number[][];
  thickness: number;
  style: "outer" | "inner";
}

export interface MapCover {
  x: number;
  y: number;
  w: number;
  h: number;
  kind: "crate" | "barrier" | "box";
  label?: string | null;
}

export interface MapTeleporter {
  id: string;
  name: string;
  entry: Point;
  exit: Point;
  bidirectional: boolean;
}

export interface MapDefinition {
  id: string;
  name: string;
  tagline: string;
  description: string;
  layout: string;
  raw_bounds: RawBounds;
  rooms: MapRoom[];
  sites: MapSite[];
  elevations: MapElevation[];
  callouts: MapCallout[];
  walls: MapWall[];
  cover: MapCover[];
  teleporters: MapTeleporter[];
  spawns: { attack: Point; defense: Point };
  accent: string;
}

export interface TeamInfo {
  id: string;
  name: string;
  short_name: string;
  score: number;
  is_focus: boolean;
  color: string;
}

export interface PlayerInfo {
  id: string;
  name: string;
  team_id: string;
  team_name: string;
  role: Role;
  agent: string;
  number: number;
  country: string;
  is_sniper: boolean;
  is_focus: boolean;
}

export interface UtilityCast {
  id: string;
  round: number;
  t: number;
  team_id: string;
  side: Side;
  player_id: string;
  player_name: string;
  role: Role;
  agent: string;
  ability: string;
  utility_type: string;
  x: number;
  y: number;
  elevation: string;
  callout: string;
  site: string | null;
}

export interface ExecuteSequence {
  id: string;
  round: number;
  team_id: string;
  side: Side;
  site: string | null;
  name: string;
  start_t: number;
  end_t: number;
  duration: number;
  centroid_x: number;
  centroid_y: number;
  callout: string;
  cast_ids: string[];
  casts: UtilityCast[];
  size: number;
  phase: "execute" | "fake" | "retake" | "setup";
  plant_linked: boolean;
  path: Point[];
}

export interface KillEvent {
  id: string;
  round: number;
  t: number;
  killer_id: string;
  killer_name: string;
  killer_team_id: string;
  killer_role: Role;
  killer_agent: string;
  victim_id: string;
  victim_name: string;
  victim_team_id: string;
  victim_role: Role;
  victim_agent: string;
  weapon: string;
  weapon_category: string;
  headshot: boolean;
  first_duel: boolean;
  killer_x: number;
  killer_y: number;
  victim_x: number;
  victim_y: number;
  killer_elevation: string;
  victim_elevation: string;
  distance: number;
  callout: string;
  site: string | null;
  traded: boolean;
  trade_time: number | null;
  trade_killer_id: string | null;
  trade_killer_name: string | null;
  trade_killer_team_id: string | null;
  nearest_teammate_distance: number | null;
  trade_spacing_score: number;
  sightline_kind: "first_duel" | "sniper" | "both" | null;
}

export interface PlantEvent {
  round: number;
  t: number;
  player_id: string;
  player_name: string;
  team_id: string;
  site: string;
  x: number;
  y: number;
  callout: string;
  elevation: string;
}

export interface RoundSummary {
  round: number;
  attack_team_id: string;
  defense_team_id: string;
  c9_side: Side;
  winner_team_id: string;
  winner_side: Side;
  c9_won: boolean;
  buy_tier_attack: BuyTier;
  buy_tier_defense: BuyTier;
  buy_tier_c9: BuyTier;
  buy_tier_opp: BuyTier;
  loadout_attack: number;
  loadout_defense: number;
  loadout_c9: number;
  loadout_opp: number;
  buy_diff_c9: number;
  site: string | null;
  planted: boolean;
  plant_time: number | null;
  round_end_time: number;
  timeline_max: number;
  end_reason: string;
  mvp_id: string;
  mvp_name: string;
  mvp_team_id: string;
  mvp_role: Role;
  mvp_agent: string;
  score_c9: number;
  score_opp: number;
  first_blood_killer_id: string | null;
  first_blood_victim_id: string | null;
  first_blood_team_id: string | null;
  first_blood_time: number | null;
  trades: number;
  utility_casts: number;
  execute_sequence_ids: string[];
  win_prob_pre: number;
  win_prob_post: number;
  round_type: string;
  clutch: boolean;
}

export interface RotationProfile {
  player_id: string;
  player_name: string;
  team_id: string;
  role: Role;
  agent: string;
  anchor_site: string;
  rounds_evaluated: number;
  avg_speed_px_s: number;
  max_speed_px_s: number;
  avg_displacement_px: number;
  over_rotation_count: number;
  over_rotation_rate: number;
  avg_reaction_time: number | null;
  label: string;
  anchor_x: number;
  anchor_y: number;
}

export interface RotationEvent {
  round: number;
  player_id: string;
  player_name: string;
  team_id: string;
  role: Role;
  anchor_site: string;
  hit_site: string;
  trigger_t: number;
  trigger_kind: "utility" | "contact";
  trigger_callout: string;
  displacement_px: number;
  avg_speed_px_s: number;
  over_rotated: boolean;
  threshold_px_s: number;
  delay_s: number | null;
}

export interface RotationAnalysis {
  profiles: RotationProfile[];
  events: RotationEvent[];
  threshold_px_s: number;
  window_s: number;
}

export interface Trajectory {
  xs: number[];
  ys: number[];
}

export interface SiteSplit {
  site: string;
  rounds: number;
  c9_attack_rounds: number;
  c9_attack_wins: number;
  c9_defense_rounds: number;
  c9_defense_wins: number;
  plant_rate: number;
}

export interface PlayerStat {
  player_id: string;
  name: string;
  team_id: string;
  team_short: string;
  role: Role;
  agent: string;
  kills: number;
  deaths: number;
  first_kills: number;
  first_deaths: number;
  sniper_kills: number;
  traded_deaths: number;
  kast_pct: number;
  rating: number;
}

export interface MatchSummary {
  rounds: number;
  c9_score: number;
  opp_score: number;
  total_kills: number;
  total_utility_casts: number;
  execute_sequences: number;
  attack_execute_sequences: number;
  first_duels: number;
  c9_first_duel_wins: number;
  sniper_kills: number;
  c9_sniper_kills: number;
  opp_sniper_kills: number;
  avg_plant_time: number | null;
  plant_rate: number;
  c9_attack_win_rate: number;
  c9_defense_win_rate: number;
  traded_kill_rate: number;
  site_split: SiteSplit[];
  player_stats: PlayerStat[];
}

export interface MatchInfo {
  id: string;
  map_id: string;
  map_name: string;
  tournament: string;
  stage: string;
  date: string;
  patch: string;
  duration_label: string;
  focus_team_id: string;
  opponent_team_id: string;
  teams: TeamInfo[];
  players: PlayerInfo[];
  score_c9: number;
  score_opp: number;
  round_count: number;
  source: "simulated" | "uploaded";
  source_label: string;
  event_count: number;
}

export interface MatchPayload {
  match: MatchInfo;
  map: MapDefinition;
  rounds: RoundSummary[];
  utility_casts: UtilityCast[];
  kills: KillEvent[];
  sightlines: KillEvent[];
  plants: PlantEvent[];
  sequences: ExecuteSequence[];
  rotation: RotationAnalysis;
  trajectories: Record<string, Record<string, Trajectory>>;
  summary: MatchSummary;
  generated_at: string;
}

export interface MatchListItem {
  id: string;
  map_id: string;
  map_name: string;
  opponent_name: string;
  opponent_short: string;
  score_c9: number;
  score_opp: number;
  rounds: number;
  source: string;
  source_label: string;
  date: string;
  tournament: string;
  event_count: number;
  c9_attack_win_rate: number;
  c9_defense_win_rate: number;
  top_execute_name: string | null;
  top_execute_rounds: number;
}

export interface CounterUtility {
  id?: string;
  type: CounterToolType | "incendiary" | "wall";
  x: number;
  y: number;
  radius: number;
  label?: string | null;
}

export interface PlacedUtility extends CounterUtility {
  id: string;
  type: CounterToolType;
  label: string;
}

export interface CounterUtilityResult {
  id: string;
  type: string;
  x: number;
  y: number;
  radius: number;
  label?: string | null;
  execute_disruption: number;
  sightline_denial: number;
  sequences_intersected: number;
  sightlines_intersected: number;
  rounds_covered: number;
}

export interface CounterSequenceHit {
  sequence_id: string;
  name: string;
  round: number;
  site: string | null;
  phase: string;
  path_coverage: number;
  cast_coverage: number;
  weight: number;
  start_t: number;
  end_t: number;
}

export interface CounterSightlineHit {
  kill_id: string;
  round: number;
  t: number;
  killer_name: string;
  victim_name: string;
  weapon: string;
  weapon_category: string;
  blocked_fraction: number;
  distance: number;
}

export interface CounterRoundDisruption {
  round: number;
  site: string | null;
  disruption: number;
  sequences_hit: string[];
  sightlines_blocked: number;
  planted: boolean;
}

export interface CounterStratResponse {
  match_id: string;
  score: number;
  grade: string;
  headline: string;
  breakdown: { execute_disruption: number; sightline_denial: number; round_coverage: number };
  utilities: CounterUtilityResult[];
  affected_sequences: CounterSequenceHit[];
  blocked_sightlines: CounterSightlineHit[];
  round_disruptions: CounterRoundDisruption[];
  recommendations: string[];
  evaluated_rounds: number[];
  total_target_sequences: number;
  total_target_sightlines: number;
  source: string;
}

export interface Citation {
  round: number;
  label: string;
  detail: string;
  t: number | null;
  kind: string;
}

export interface AnalystResponse {
  match_id: string;
  question: string;
  answer: string;
  citations: Citation[];
  follow_ups: string[];
  engine: "llm" | "heuristic";
  intent: string;
  grounded: boolean;
  evidence_count: number;
  latency_ms: number;
}

export interface UploadResponse {
  match: MatchListItem;
  ingested_events: number;
  normalized_frames: number;
  warnings: string[];
}

export interface HealthResponse {
  status: string;
  service: string;
  version: string;
  matches_loaded: number;
  total_events: number;
  duckdb_version: string;
  llm_configured: boolean;
  maps: string[];
}

export interface FilterState {
  perspective: Side;
  buyTiers: BuyTier[];
  roles: Role[];
  outcome: OutcomeFilter;
}

export const DEFAULT_FILTERS: FilterState = {
  perspective: "attack",
  buyTiers: [...BUY_TIERS],
  roles: [...ROLES],
  outcome: "all",
};

export const DEFAULT_LAYERS: Record<LayerKey, boolean> = {
  floorplan: true,
  heatmap: true,
  sightlines: true,
  utility: true,
  counter: false,
};
