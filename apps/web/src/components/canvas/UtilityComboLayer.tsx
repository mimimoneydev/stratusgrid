"use client";

import { useState } from "react";
import { Circle, Group, Label, Line, Rect, Tag, Text } from "react-konva";
import type { ExecuteSequence, MatchPayload, Role, UtilityCast } from "@/lib/types";
import { AMBER, hexToRgba } from "@/lib/analytics";

interface Props {
  payload: MatchPayload;
  selectedRound: number;
  roles: Role[];
  activeSequenceId: string | null;
  currentTime: number;
  onSelectSequence?: (sequenceId: string, t: number) => void;
}

const TYPE_COLOR: Record<string, string> = {
  smoke: "#7DD3FC",
  flash: "#FDE047",
  recon: "#A78BFA",
  incendiary: "#FB923C",
  wall: "#94A3B8",
  trap: "#34D399",
};

const TYPE_RADIUS: Record<string, number> = {
  smoke: 34,
  flash: 27,
  recon: 30,
  incendiary: 27,
  wall: 24,
  trap: 22,
};

const PHASE_LABEL: Record<string, string> = {
  execute: "EXECUTE",
  fake: "FAKE",
  retake: "RETAKE",
  setup: "SETUP",
};

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function phaseColor(seq: ExecuteSequence): string {
  if (seq.phase === "execute") return AMBER;
  if (seq.phase === "retake") return "#38BDF8";
  if (seq.phase === "fake") return "#94A3B8";
  return "#64748B";
}

export function UtilityComboLayer({ payload, selectedRound, roles, activeSequenceId, currentTime, onSelectSequence }: Props) {
  const [hovered, setHovered] = useState<{ seqId: string; castId: string } | null>(null);
  const roleSet = new Set(roles);
  const sequences = payload.sequences
    .filter((s) => s.round === selectedRound && s.casts.some((c) => roleSet.has(c.role)))
    .sort((a, b) => (a.side === "attack" ? 1 : 0) - (b.side === "attack" ? 1 : 0));

  let hoveredCast: UtilityCast | null = null;
  let hoveredSeq: ExecuteSequence | null = null;
  if (hovered) {
    hoveredSeq = sequences.find((s) => s.id === hovered.seqId) ?? null;
    hoveredCast = hoveredSeq?.casts.find((c) => c.id === hovered.castId) ?? null;
  }

  return (
    <Group>
      {sequences.map((seq) => {
        const color = phaseColor(seq);
        const isActive = seq.id === activeSequenceId;
        const inWindow = currentTime >= seq.start_t - 1.2 && currentTime <= seq.end_t + 2.6;
        const opacity = isActive ? 1 : inWindow ? 0.95 : seq.phase === "fake" ? 0.46 : 0.62;
        const pathFlat = seq.path.flatMap((p) => [p.x, p.y]);
        const lastPoint = seq.path[seq.path.length - 1];
        const targetIsExtra = seq.path.length > seq.casts.length;
        return (
          <Group key={seq.id} opacity={opacity}>
            {/* Connector choreography path */}
            {pathFlat.length >= 4 && (
              <Line
                points={pathFlat}
                stroke={color}
                strokeWidth={isActive ? 2.6 : 2}
                dash={seq.phase === "fake" ? [3, 6] : [8, 6]}
                opacity={0.6}
                lineCap="round"
                lineJoin="round"
                shadowColor={color}
                shadowBlur={isActive ? 8 : 0}
                shadowOpacity={0.4}
              />
            )}
            {targetIsExtra && lastPoint && (
              <Group x={lastPoint.x} y={lastPoint.y}>
                <Circle radius={12} stroke={color} strokeWidth={1.6} opacity={0.8} dash={[4, 3]} />
                <Line points={[-6, 0, 6, 0]} stroke={color} strokeWidth={1.6} opacity={0.9} />
                <Line points={[0, -6, 0, 6]} stroke={color} strokeWidth={1.6} opacity={0.9} />
              </Group>
            )}

            {/* Sequence label */}
            <Group x={seq.centroid_x - 62} y={seq.centroid_y - 58}>
              <Rect width={124} height={21} cornerRadius={6} fill="#08101D" opacity={0.92} stroke={hexToRgba(color, isActive ? 0.85 : 0.45)} strokeWidth={1} shadowColor={color} shadowBlur={isActive ? 10 : 0} shadowOpacity={0.35} />
              <Text
                text={`${PHASE_LABEL[seq.phase] ?? seq.phase.toUpperCase()} · ${seq.size} CASTS · ${seq.start_t.toFixed(0)}s`}
                x={0}
                y={5.5}
                width={124}
                align="center"
                fontSize={8.4}
                fontStyle="bold"
                fontFamily="JetBrains Mono, monospace"
                fill={isActive ? "#FFE8B0" : hexToRgba(color, 0.95)}
                letterSpacing={0.7}
              />
            </Group>

            {/* Cast nodes */}
            {seq.casts.map((cast, idx) => {
              const typeColor = TYPE_COLOR[cast.utility_type] ?? AMBER;
              const aoe = TYPE_RADIUS[cast.utility_type] ?? 28;
              const live = currentTime >= cast.t - 0.6 && currentTime <= cast.t + 1.2;
              return (
                <Group key={cast.id}>
                  <Circle
                    x={cast.x}
                    y={cast.y}
                    radius={aoe}
                    fill={hexToRgba(typeColor, live ? 0.2 : 0.1)}
                    stroke={hexToRgba(typeColor, live ? 0.95 : 0.62)}
                    strokeWidth={live ? 2 : 1.3}
                    dash={[5, 4]}
                  />
                  {live && <Circle x={cast.x} y={cast.y} radius={aoe + 7} stroke={color} strokeWidth={1.4} opacity={0.55} />}
                  <Circle
                    x={cast.x}
                    y={cast.y}
                    radius={12.5}
                    fill="#081221"
                    stroke={color}
                    strokeWidth={2.2}
                    shadowColor={color}
                    shadowBlur={isActive ? 12 : 6}
                    shadowOpacity={0.65}
                  />
                  <Text
                    text={String(idx + 1)}
                    x={cast.x - 8}
                    y={cast.y - 6.5}
                    width={16}
                    align="center"
                    fontSize={11.5}
                    fontStyle="bold"
                    fontFamily="JetBrains Mono, monospace"
                    fill="#F8FBFF"
                  />
                  <Circle
                    x={cast.x}
                    y={cast.y}
                    radius={19}
                    fill="rgba(0,0,0,0.001)"
                    onMouseEnter={(e) => {
                      setHovered({ seqId: seq.id, castId: cast.id });
                      const stage = e.target.getStage();
                      if (stage) stage.container().style.cursor = "pointer";
                    }}
                    onMouseLeave={(e) => {
                      setHovered((prev) => (prev?.castId === cast.id ? null : prev));
                      const stage = e.target.getStage();
                      if (stage) stage.container().style.cursor = "";
                    }}
                    onClick={(e) => {
                      e.cancelBubble = true;
                      onSelectSequence?.(seq.id, cast.t);
                    }}
                  />
                </Group>
              );
            })}
          </Group>
        );
      })}

      {hoveredCast && hoveredSeq && (
        <Label x={clamp(hoveredCast.x + 22, 14, 650)} y={clamp(hoveredCast.y - 94, 14, 876)} listening={false}>
          <Tag fill="#08101D" opacity={0.97} stroke={hexToRgba(phaseColor(hoveredSeq), 0.65)} strokeWidth={1.1} cornerRadius={7} />
          <Text
            text={[
              `#${hoveredSeq.casts.findIndex((c) => c.id === hoveredCast!.id) + 1} · ${hoveredCast.ability} (${hoveredCast.utility_type.toUpperCase()})`,
              `${hoveredCast.player_name} · ${hoveredCast.role} · ${hoveredCast.agent}`,
              `${hoveredCast.callout} · Round ${hoveredCast.round} @ ${hoveredCast.t.toFixed(1)}s`,
              hoveredSeq.name,
            ].join("\n")}
            fontSize={11}
            lineHeight={1.45}
            fontFamily="JetBrains Mono, monospace"
            fill="#DCE8F7"
            padding={8}
            width={280}
          />
        </Label>
      )}
    </Group>
  );
}
