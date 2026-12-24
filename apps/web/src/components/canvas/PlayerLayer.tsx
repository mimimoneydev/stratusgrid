"use client";

import { Circle, Group, Line, Rect, Shape, Text } from "react-konva";
import type Konva from "konva";
import type { MatchPayload, PlayerInfo, Role, RoundSummary } from "@/lib/types";
import { AMBER, EMERALD, hexToRgba, interpolateTrajectory, OPP_COLOR, FOCUS_COLOR } from "@/lib/analytics";

interface Props {
  payload: MatchPayload;
  round: RoundSummary;
  currentTime: number;
  roles: Role[];
  dimmed?: boolean;
}

function nativeCtx(ctx: Konva.Context): CanvasRenderingContext2D {
  return (ctx as unknown as { _context: CanvasRenderingContext2D })._context;
}

function drawRoleGlyph(c: CanvasRenderingContext2D, role: Role) {
  c.save();
  c.strokeStyle = "#F8FBFF";
  c.fillStyle = "#F8FBFF";
  c.lineWidth = 1.7;
  c.lineCap = "round";
  c.lineJoin = "round";
  if (role === "Controller") {
    c.beginPath();
    c.arc(-2.5, 0, 4.2, Math.PI * 0.5, Math.PI * 1.5);
    c.lineTo(3.5, -4.2);
    c.stroke();
    c.beginPath();
    c.moveTo(-5, 3.2);
    c.lineTo(5.5, 3.2);
    c.stroke();
  } else if (role === "Initiator") {
    c.beginPath();
    c.moveTo(1.8, -6);
    c.lineTo(-4.2, 0.8);
    c.lineTo(-0.2, 0.8);
    c.lineTo(-1.8, 6);
    c.lineTo(4.4, -1.2);
    c.lineTo(0.2, -1.2);
    c.closePath();
    c.fill();
  } else if (role === "Sentinel") {
    c.beginPath();
    c.moveTo(0, -5.8);
    c.lineTo(4.8, -3.8);
    c.lineTo(4.8, 0.4);
    c.quadraticCurveTo(4.4, 4.4, 0, 6.2);
    c.quadraticCurveTo(-4.4, 4.4, -4.8, 0.4);
    c.lineTo(-4.8, -3.8);
    c.closePath();
    c.stroke();
    c.beginPath();
    c.moveTo(0, -2);
    c.lineTo(0, 2.4);
    c.moveTo(-2, 0.2);
    c.lineTo(2, 0.2);
    c.stroke();
  } else {
    c.beginPath();
    c.moveTo(-4.6, -4.6);
    c.lineTo(4.6, 4.6);
    c.moveTo(4.6, -4.6);
    c.lineTo(-4.6, 4.6);
    c.stroke();
    c.beginPath();
    c.arc(0, 0, 1.6, 0, Math.PI * 2);
    c.fill();
  }
  c.restore();
}

export function PlayerLayer({ payload, round, currentTime, roles, dimmed = false }: Props) {
  const trajByPlayer = payload.trajectories[String(round.round)] ?? {};
  const roundKills = payload.kills.filter((k) => k.round === round.round);
  const deathTime = new Map<string, number>();
  const deathPos = new Map<string, { x: number; y: number }>();
  for (const k of roundKills) {
    deathTime.set(k.victim_id, k.t);
    deathPos.set(k.victim_id, { x: k.victim_x, y: k.victim_y });
  }
  const roleSet = new Set(roles);
  const plant = payload.plants.find((p) => p.round === round.round);
  const roundOver = currentTime >= round.round_end_time - 0.001;
  const detonated = Boolean(plant && roundOver && round.end_reason === "spike");
  const defused = Boolean(plant && roundOver && round.end_reason === "defuse");

  const players: PlayerInfo[] = payload.match.players;

  return (
    <Group>
      {/* Movement trails */}
      {!dimmed &&
        players.map((p) => {
          const dt = deathTime.get(p.id);
          if (dt != null && currentTime >= dt - 0.001) return null;
          const traj = trajByPlayer[p.id];
          if (!traj) return null;
          const color = p.team_id === payload.match.focus_team_id ? FOCUS_COLOR : OPP_COLOR;
          const pts: number[] = [];
          const start = Math.max(0, currentTime - 3.2);
          for (let t = start; t <= currentTime + 0.001; t += 0.4) {
            const pos = interpolateTrajectory(traj, t);
            pts.push(pos.x, pos.y);
          }
          const end = interpolateTrajectory(traj, currentTime);
          pts.push(end.x, end.y);
          if (pts.length < 4) return null;
          const active = roleSet.has(p.role);
          return (
            <Line
              key={`trail-${p.id}`}
              points={pts}
              stroke={color}
              strokeWidth={2.2}
              opacity={active ? 0.3 : 0.08}
              lineCap="round"
              lineJoin="round"
            />
          );
        })}

      {/* Spike marker */}
      {plant && currentTime >= plant.t && (
        <Group x={plant.x} y={plant.y}>
          <Circle
            radius={detonated ? 30 + ((currentTime * 26) % 26) : 17 + ((currentTime * 18) % 9)}
            stroke={detonated ? "#FB7185" : defused ? EMERALD : AMBER}
            strokeWidth={detonated ? 3 : 1.6}
            opacity={detonated ? 0.8 : 0.55}
          />
          <Rect
            x={-8}
            y={-8}
            width={16}
            height={16}
            rotation={45}
            fill={detonated ? "#F43F5E" : defused ? EMERALD : AMBER}
            stroke="#081221"
            strokeWidth={2}
            shadowColor={detonated ? "#F43F5E" : defused ? EMERALD : AMBER}
            shadowBlur={14}
            shadowOpacity={0.8}
          />
          <Group x={-37} y={-38}>
            <Rect width={74} height={18} cornerRadius={5} fill="#08101D" opacity={0.95} stroke={hexToRgba(detonated ? "#F43F5E" : defused ? EMERALD : AMBER, 0.65)} strokeWidth={1} />
            <Text
              text={detonated ? "DETONATED" : defused ? "DEFUSED" : `SPIKE · ${plant.site}`}
              x={0}
              y={4.5}
              width={74}
              align="center"
              fontSize={8}
              fontStyle="bold"
              fontFamily="JetBrains Mono, monospace"
              fill={detonated ? "#FDA4AF" : defused ? "#6EE7B7" : "#FCD34D"}
              letterSpacing={0.8}
            />
          </Group>
        </Group>
      )}

      {/* Dead markers */}
      {!dimmed &&
        players.map((p) => {
          const dt = deathTime.get(p.id);
          if (dt == null || currentTime < dt) return null;
          const pos = deathPos.get(p.id) ?? interpolateTrajectory(trajByPlayer[p.id], dt);
          const active = roleSet.has(p.role);
          return (
            <Group key={`dead-${p.id}`} x={pos.x} y={pos.y} opacity={active ? 0.8 : 0.25} listening={false}>
              <Circle radius={9} fill="#150A12" stroke="#F43F5E" strokeWidth={1.4} />
              <Line points={[-3.5, -3.5, 3.5, 3.5]} stroke="#FDA4AF" strokeWidth={1.5} lineCap="round" />
              <Line points={[3.5, -3.5, -3.5, 3.5]} stroke="#FDA4AF" strokeWidth={1.5} lineCap="round" />
            </Group>
          );
        })}

      {/* Alive player tokens */}
      {players.map((p) => {
        const dt = deathTime.get(p.id);
        if (dt != null && currentTime >= dt - 0.001) return null;
        const pos = interpolateTrajectory(trajByPlayer[p.id], currentTime);
        const color = p.team_id === payload.match.focus_team_id ? FOCUS_COLOR : OPP_COLOR;
        const active = roleSet.has(p.role);
        const opacity = dimmed ? 0.34 : active ? 1 : 0.2;
        const isPlanter = Boolean(plant && plant.player_id === p.id && currentTime >= plant.t - 0.5);
        return (
          <Group key={p.id} x={pos.x} y={pos.y} opacity={opacity} listening={false}>
            <Circle radius={18} fill="rgba(0,0,0,0.28)" />
            <Circle radius={15} fill="#081221" stroke={color} strokeWidth={2.8} shadowColor={color} shadowBlur={active && !dimmed ? 14 : 5} shadowOpacity={0.7} />
            <Circle radius={10.5} fill={hexToRgba(color, 0.92)} />
            <Shape
              sceneFunc={(ctx) => {
                drawRoleGlyph(nativeCtx(ctx), p.role);
              }}
              listening={false}
            />
            {isPlanter && (
              <Group x={11} y={-14}>
                <Rect width={8} height={8} rotation={45} fill={AMBER} stroke="#081221" strokeWidth={1.2} />
              </Group>
            )}
            <Group x={-27} y={19}>
              <Rect width={54} height={15} cornerRadius={4} fill="#07101E" opacity={0.93} stroke={hexToRgba(color, 0.45)} strokeWidth={1} />
              <Text text={p.name.toUpperCase()} x={0} y={3.6} width={54} align="center" fontSize={8.2} fontStyle="bold" fontFamily="JetBrains Mono, monospace" fill="#EAF4FF" letterSpacing={0.5} />
            </Group>
          </Group>
        );
      })}
    </Group>
  );
}
