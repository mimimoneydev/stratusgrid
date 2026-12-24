"use client";

import { useMemo, useState } from "react";
import { Circle, Group, Label, Line, Rect, Tag, Text } from "react-konva";
import type { KillEvent, MatchPayload, Role } from "@/lib/types";
import { EMERALD, OPP_COLOR, FOCUS_COLOR, teamColor, teamShort, weaponShort } from "@/lib/analytics";

interface Props {
  payload: MatchPayload;
  roundIds: number[];
  roles: Role[];
  selectedRound: number;
  onJumpToEvent?: (round: number, t: number) => void;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

export function SightlineLayer({ payload, roundIds, roles, selectedRound, onJumpToEvent }: Props) {
  const [hovered, setHovered] = useState<string | null>(null);
  const roleSet = new Set(roles);

  const sightlines = useMemo(() => {
    const set = new Set(roundIds);
    return payload.sightlines
      .filter((k) => set.has(k.round) && (roleSet.has(k.killer_role) || roleSet.has(k.victim_role)))
      .sort((a, b) => {
        const sa = a.round === selectedRound ? 1 : 0;
        const sb = b.round === selectedRound ? 1 : 0;
        if (sa !== sb) return sa - sb;
        return (a.weapon_category === "Long-Range Sniper" ? 1 : 0) - (b.weapon_category === "Long-Range Sniper" ? 1 : 0);
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [payload, roundIds, roles, selectedRound]);

  const hoveredKill = hovered ? sightlines.find((k) => k.id === hovered) : null;

  return (
    <Group>
      {sightlines.map((k) => {
        const isSel = k.round === selectedRound;
        const color = k.traded ? EMERALD : teamColor(payload, k.killer_team_id);
        const opacity = isSel ? 0.95 : 0.22;
        const dx = k.victim_x - k.killer_x;
        const dy = k.victim_y - k.killer_y;
        const len = Math.hypot(dx, dy) || 1;
        const ux = dx / len;
        const uy = dy / len;
        const arrowLen = 14;
        const tipX = k.victim_x - ux * 5;
        const tipY = k.victim_y - uy * 5;
        const baseX = tipX - ux * arrowLen;
        const baseY = tipY - uy * arrowLen;
        const px = -uy;
        const py = ux;
        const arrow = [tipX, tipY, baseX + px * 5.5, baseY + py * 5.5, baseX - px * 5.5, baseY - py * 5.5];
        const midX = k.killer_x + dx * 0.52;
        const midY = k.killer_y + dy * 0.52;
        const badgeOffset = 16;
        return (
          <Group key={k.id}>
            <Line
              points={[k.killer_x, k.killer_y, k.victim_x, k.victim_y]}
              stroke={color}
              strokeWidth={isSel ? (k.weapon_category === "Long-Range Sniper" ? 2.6 : 2.1) : 1.5}
              dash={k.weapon_category === "Long-Range Sniper" ? [11, 7] : undefined}
              opacity={opacity}
              shadowColor={color}
              shadowBlur={isSel ? 10 : 0}
              shadowOpacity={0.5}
              lineCap="round"
            />
            <Line points={arrow} closed fill={color} opacity={opacity} />
            <Circle x={k.killer_x} y={k.killer_y} radius={isSel ? 5 : 3.5} fill="#081221" stroke={color} strokeWidth={isSel ? 2 : 1.4} opacity={opacity} />
            <Circle x={k.victim_x} y={k.victim_y} radius={isSel ? 4 : 2.5} fill={color} opacity={opacity} />
            {isSel && (
              <Group x={midX + px * badgeOffset} y={midY + py * badgeOffset}>
                <Rect x={-31} y={-10} width={62} height={20} cornerRadius={5} fill="#08101D" opacity={0.94} stroke={color} strokeOpacity={0.55} strokeWidth={1} />
                <Text text={weaponShort(k.weapon_category)} x={-31} y={-4.5} width={62} align="center" fontSize={8.6} fontStyle="bold" fontFamily="JetBrains Mono, monospace" fill={color} letterSpacing={0.8} />
              </Group>
            )}
            <Line
              points={[k.killer_x, k.killer_y, k.victim_x, k.victim_y]}
              stroke="rgba(0,0,0,0.001)"
              strokeWidth={18}
              hitStrokeWidth={18}
              onMouseEnter={(e) => {
                setHovered(k.id);
                const stage = e.target.getStage();
                if (stage) stage.container().style.cursor = "pointer";
              }}
              onMouseLeave={(e) => {
                setHovered((prev) => (prev === k.id ? null : prev));
                const stage = e.target.getStage();
                if (stage) stage.container().style.cursor = "";
              }}
              onClick={(e) => {
                e.cancelBubble = true;
                onJumpToEvent?.(k.round, k.t);
              }}
            />
          </Group>
        );
      })}

      {hoveredKill && (
        <Label
          x={clamp((hoveredKill.killer_x + hoveredKill.victim_x) / 2 - 150, 14, 686)}
          y={clamp((hoveredKill.killer_y + hoveredKill.victim_y) / 2 - 98, 14, 880)}
          listening={false}
        >
          <Tag fill="#08101D" opacity={0.97} stroke={hoveredKill.traded ? EMERALD : teamColor(payload, hoveredKill.killer_team_id)} strokeWidth={1.2} cornerRadius={8} />
          <Text
            text={[
              `${hoveredKill.killer_name.toUpperCase()} (${teamShort(payload, hoveredKill.killer_team_id)})  →  ${hoveredKill.victim_name.toUpperCase()} (${teamShort(payload, hoveredKill.victim_team_id)})`,
              `${hoveredKill.weapon} · ${Math.round(hoveredKill.distance)}px · Round ${hoveredKill.round} @ ${hoveredKill.t.toFixed(1)}s · ${hoveredKill.callout}`,
              `${hoveredKill.first_duel ? "FIRST DUEL" : "SNIPER ANGLE"}${hoveredKill.sightline_kind === "both" ? " + SNIPER" : ""} · ${hoveredKill.traded ? `TRADED in ${((hoveredKill.trade_time ?? hoveredKill.t) - hoveredKill.t).toFixed(1)}s (score 100)` : `Untraded · spacing score ${Math.round(hoveredKill.trade_spacing_score)} · nearest mate ${hoveredKill.nearest_teammate_distance != null ? `${Math.round(hoveredKill.nearest_teammate_distance)}px` : "n/a"}`}`,
            ].join("\n")}
            fontSize={11.5}
            lineHeight={1.45}
            fontFamily="JetBrains Mono, monospace"
            fill="#DCE8F7"
            padding={9}
            width={300}
          />
        </Label>
      )}
    </Group>
  );
}
