"use client";

import { Group, Line, Rect, Shape, Text } from "react-konva";
import type Konva from "konva";
import type { MapDefinition, MapElevation, MapRoom } from "@/lib/types";
import { AMBER, hexToRgba, VIOLET } from "@/lib/analytics";

function nativeCtx(ctx: Konva.Context): CanvasRenderingContext2D {
  return (ctx as unknown as { _context: CanvasRenderingContext2D })._context;
}

function roomFill(room: MapRoom): string {
  if (room.kind === "site") return "#0D1C31";
  if (room.kind === "spawn") return "#091524";
  if (room.kind === "corridor") return "#0C192B";
  if (room.kind === "lane") return "#0B1729";
  return "#0B1627";
}

function elevationColors(elev: MapElevation): { fill: string; stroke: string; text: string } {
  if (elev.kind === "Heaven") {
    return { fill: "rgba(245,158,11,0.10)", stroke: "rgba(245,158,11,0.62)", text: "#FBBF24" };
  }
  return { fill: "rgba(139,92,246,0.14)", stroke: "rgba(167,139,250,0.7)", text: "#C4B5FD" };
}

const MAJOR_CALLOUTS = new Set(["A Main", "B Main", "Mid Courtyard", "Mid", "Canal", "Furnace", "A Rail", "B Rail", "A Long", "B Long"]);

export function MapVectorLayer({ map }: { map: MapDefinition }) {
  const siteIds = new Set(map.callouts.filter((c) => c.kind === "site").map((c) => c.id));

  return (
    <Group listening={false}>
      {/* Base plate */}
      <Rect x={0} y={0} width={1000} height={1000} fill="#07101E" cornerRadius={18} stroke="#1B3350" strokeWidth={1.5} shadowColor="#00AEEF" shadowBlur={34} shadowOpacity={0.13} />
      <Rect x={6} y={6} width={988} height={988} fill="none" cornerRadius={14} stroke="rgba(56,189,248,0.08)" strokeWidth={1} />

      {/* Coordinate grid */}
      <Shape
        sceneFunc={(ctx) => {
          const c = nativeCtx(ctx);
          c.save();
          for (let i = 50; i < 1000; i += 50) {
            const major = i % 100 === 0;
            c.strokeStyle = major ? "rgba(56,110,160,0.17)" : "rgba(56,110,160,0.075)";
            c.lineWidth = major ? 1 : 0.8;
            c.beginPath();
            c.moveTo(i, 8);
            c.lineTo(i, 992);
            c.moveTo(8, i);
            c.lineTo(992, i);
            c.stroke();
          }
          // edge ticks
          c.strokeStyle = "rgba(120,160,205,0.35)";
          c.lineWidth = 1.2;
          for (let i = 100; i < 1000; i += 100) {
            c.beginPath();
            c.moveTo(i, 10);
            c.lineTo(i, 18);
            c.moveTo(10, i);
            c.lineTo(18, i);
            c.stroke();
          }
          c.restore();
        }}
      />

      {/* Floor rooms */}
      {map.rooms.map((room) => (
        <Rect
          key={room.id}
          x={room.x}
          y={room.y}
          width={room.w}
          height={room.h}
          cornerRadius={9}
          fill={roomFill(room)}
          stroke="rgba(72,112,162,0.32)"
          strokeWidth={1.2}
        />
      ))}

      {/* Site zones */}
      {map.sites.map((site) => {
        const bracket = 20;
        const corners: { x: number; y: number; dx: number; dy: number }[] = [
          { x: site.x + 6, y: site.y + 6, dx: 1, dy: 1 },
          { x: site.x + site.w - 6, y: site.y + 6, dx: -1, dy: 1 },
          { x: site.x + 6, y: site.y + site.h - 6, dx: 1, dy: -1 },
          { x: site.x + site.w - 6, y: site.y + site.h - 6, dx: -1, dy: -1 },
        ];
        return (
          <Group key={site.id}>
            <Rect
              x={site.x}
              y={site.y}
              width={site.w}
              height={site.h}
              cornerRadius={10}
              fill="rgba(245,158,11,0.05)"
              stroke="rgba(245,158,11,0.42)"
              strokeWidth={1.4}
              dash={[10, 7]}
            />
            {corners.map((c, i) => (
              <Line
                key={i}
                points={[c.x + c.dx * bracket, c.y, c.x, c.y, c.x, c.y + c.dy * bracket]}
                stroke="#F59E0B"
                strokeWidth={2.6}
                lineCap="round"
                lineJoin="round"
                opacity={0.85}
              />
            ))}
            <Text
              text={site.id}
              x={site.center.x - 110}
              y={site.center.y - 105}
              width={220}
              align="center"
              fontSize={190}
              fontStyle="bold"
              fontFamily="Inter, sans-serif"
              fill="rgba(245,158,11,0.06)"
            />
            <Group x={site.x + 14} y={site.y + 14}>
              <Rect width={72} height={24} cornerRadius={6} fill="#0A1322" opacity={0.92} stroke="rgba(245,158,11,0.5)" strokeWidth={1} />
              <Text text={`${site.id}-SITE`} x={0} y={6.5} width={72} align="center" fontSize={10.5} fontStyle="bold" fontFamily="JetBrains Mono, monospace" fill="#FBBF24" letterSpacing={1.3} />
            </Group>
          </Group>
        );
      })}

      {/* Elevation zones */}
      {map.elevations.map((elev) => {
        const colors = elevationColors(elev);
        const label = `${elev.name.toUpperCase()} · ${elev.kind === "Heaven" ? "ELEVATED" : "UNDERPASS"}`;
        const pillW = Math.max(92, label.length * 6.2 + 18);
        return (
          <Group key={elev.id}>
            <Rect x={elev.x} y={elev.y} width={elev.w} height={elev.h} cornerRadius={8} fill={colors.fill} stroke={colors.stroke} strokeWidth={1.3} dash={[5, 4]} />
            <Shape
              sceneFunc={(ctx, shape) => {
                const c = nativeCtx(ctx);
                c.save();
                c.beginPath();
                c.rect(elev.x + 2, elev.y + 2, elev.w - 4, elev.h - 4);
                c.clip();
                c.strokeStyle = elev.kind === "Heaven" ? "rgba(245,158,11,0.22)" : "rgba(167,139,250,0.24)";
                c.lineWidth = 1;
                const step = 14;
                if (elev.kind === "Heaven") {
                  for (let d = -elev.h; d < elev.w + elev.h; d += step) {
                    c.beginPath();
                    c.moveTo(elev.x + d, elev.y);
                    c.lineTo(elev.x + d + elev.h, elev.y + elev.h);
                    c.stroke();
                  }
                } else {
                  for (let d = -elev.h; d < elev.w + elev.h; d += step) {
                    c.beginPath();
                    c.moveTo(elev.x + d, elev.y);
                    c.lineTo(elev.x + d + elev.h, elev.y + elev.h);
                    c.moveTo(elev.x + d + elev.h, elev.y);
                    c.lineTo(elev.x + d, elev.y + elev.h);
                    c.stroke();
                  }
                }
                c.restore();
                void shape;
              }}
            />
            <Group x={elev.label_x - pillW / 2} y={elev.label_y - 10}>
              <Rect width={pillW} height={20} cornerRadius={5} fill="#081221" opacity={0.94} stroke={colors.stroke} strokeWidth={1} />
              <Text text={label} x={0} y={5.5} width={pillW} align="center" fontSize={8.6} fontStyle="bold" fontFamily="JetBrains Mono, monospace" fill={colors.text} letterSpacing={0.8} />
            </Group>
          </Group>
        );
      })}

      {/* Teleporters */}
      {map.teleporters.map((tp) => {
        const dx = tp.exit.x - tp.entry.x;
        const dy = tp.exit.y - tp.entry.y;
        const len = Math.hypot(dx, dy) || 1;
        const sign = dx > 0 ? -1 : 1;
        const cx = (tp.entry.x + tp.exit.x) / 2 + (-dy / len) * 68 * sign;
        const cy = (tp.entry.y + tp.exit.y) / 2 + (dx / len) * 68 * sign;
        const midX = 0.25 * tp.entry.x + 0.5 * cx + 0.25 * tp.exit.x;
        const midY = 0.25 * tp.entry.y + 0.5 * cy + 0.25 * tp.exit.y;
        return (
          <Group key={tp.id}>
            <Shape
              sceneFunc={(ctx) => {
                const c = nativeCtx(ctx);
                c.save();
                c.strokeStyle = "rgba(167,139,250,0.72)";
                c.lineWidth = 2.4;
                c.setLineDash([9, 7]);
                c.shadowColor = "rgba(139,92,246,0.8)";
                c.shadowBlur = 10;
                c.beginPath();
                c.moveTo(tp.entry.x, tp.entry.y);
                c.quadraticCurveTo(cx, cy, tp.exit.x, tp.exit.y);
                c.stroke();
                c.setLineDash([]);
                // arrowheads near both ends
                const arrow = (x0: number, y0: number, x1: number, y1: number) => {
                  const a = Math.atan2(y1 - y0, x1 - x0);
                  const s = 11;
                  c.beginPath();
                  c.moveTo(x1, y1);
                  c.lineTo(x1 - s * Math.cos(a - 0.45), y1 - s * Math.sin(a - 0.45));
                  c.moveTo(x1, y1);
                  c.lineTo(x1 - s * Math.cos(a + 0.45), y1 - s * Math.sin(a + 0.45));
                  c.stroke();
                };
                arrow(tp.entry.x, tp.entry.y, cx, cy);
                arrow(tp.exit.x, tp.exit.y, cx, cy);
                c.restore();
              }}
            />
            {[tp.entry, tp.exit].map((p, i) => (
              <Group key={i} x={p.x} y={p.y}>
                <Rect x={-11} y={-11} width={22} height={22} rotation={45} fill="#0B1220" stroke="#A78BFA" strokeWidth={2} shadowColor="#8B5CF6" shadowBlur={10} shadowOpacity={0.55} />
                <Rect x={-4} y={-4} width={8} height={8} rotation={45} fill="#C4B5FD" />
              </Group>
            ))}
            <Group x={midX - 52} y={midY - 11}>
              <Rect width={104} height={21} cornerRadius={6} fill="#0A1220" opacity={0.94} stroke="rgba(167,139,250,0.45)" strokeWidth={1} />
              <Text text={`${tp.name.toUpperCase()} · TP`} x={0} y={6} width={104} align="center" fontSize={8.5} fontStyle="bold" fontFamily="JetBrains Mono, monospace" fill="#C4B5FD" letterSpacing={0.9} />
            </Group>
          </Group>
        );
      })}

      {/* Structural walls */}
      {map.walls.map((w, i) => {
        const flat = w.points.flat();
        const isOuter = w.style === "outer";
        return (
          <Group key={i}>
            {isOuter && <Line points={flat} stroke="#0E1B2E" strokeWidth={w.thickness + 5} lineCap="round" lineJoin="round" opacity={0.95} />}
            <Line
              points={flat}
              stroke={isOuter ? "#426596" : "#2C486E"}
              strokeWidth={w.thickness}
              lineCap="round"
              lineJoin="round"
              shadowColor="#00AEEF"
              shadowBlur={isOuter ? 9 : 0}
              shadowOpacity={0.22}
            />
            {isOuter && <Line points={flat} stroke="rgba(160,205,245,0.25)" strokeWidth={Math.max(1, w.thickness * 0.24)} lineCap="round" lineJoin="round" />}
          </Group>
        );
      })}

      {/* Cover props */}
      {map.cover.map((c, i) => (
        <Group key={i}>
          <Rect
            x={c.x}
            y={c.y}
            width={c.w}
            height={c.h}
            cornerRadius={c.kind === "barrier" ? 5 : 3}
            fill={c.kind === "barrier" ? "#152A44" : "#13233A"}
            stroke="#3D5E8B"
            strokeWidth={1.4}
            shadowColor="#000"
            shadowBlur={4}
            shadowOpacity={0.35}
          />
          <Line points={[c.x + 4, c.y + 4, c.x + c.w - 4, c.y + c.h - 4]} stroke="rgba(124,164,214,0.25)" strokeWidth={1} />
          <Line points={[c.x + c.w - 4, c.y + 4, c.x + 4, c.y + c.h - 4]} stroke="rgba(124,164,214,0.16)" strokeWidth={1} />
          {c.label && (
            <Text
              text={c.label.toUpperCase()}
              x={c.x - 14}
              y={c.y + c.h + 3}
              width={c.w + 28}
              align="center"
              fontSize={8.2}
              fontFamily="JetBrains Mono, monospace"
              fill="rgba(130,160,198,0.62)"
              letterSpacing={0.7}
            />
          )}
        </Group>
      ))}

      {/* Spawn markers */}
      {[
        { key: "attack", label: "ATK SPAWN", color: "#F59E0B", p: map.spawns.attack, dy: 26 },
        { key: "defense", label: "DEF SPAWN", color: "#38BDF8", p: map.spawns.defense, dy: -40 },
      ].map((s) => (
        <Group key={s.key}>
          <Rect x={s.p.x - 14} y={s.p.y - 14} width={28} height={28} rotation={45} fill="#081221" stroke={s.color} strokeWidth={1.8} opacity={0.95} shadowColor={s.color} shadowBlur={10} shadowOpacity={0.35} />
          <Shape
            x={s.p.x}
            y={s.p.y}
            sceneFunc={(ctx, shape) => {
              const c = nativeCtx(ctx);
              c.save();
              c.strokeStyle = s.color;
              c.lineWidth = 2;
              c.lineCap = "round";
              c.lineJoin = "round";
              c.beginPath();
              if (s.key === "attack") {
                c.moveTo(-6, 3);
                c.lineTo(0, -4);
                c.lineTo(6, 3);
                c.moveTo(-6, -3);
                c.lineTo(0, -9);
                c.lineTo(6, -3);
              } else {
                c.moveTo(-6, -3);
                c.lineTo(0, 4);
                c.lineTo(6, -3);
                c.moveTo(-6, 3);
                c.lineTo(0, 10);
                c.lineTo(6, 3);
              }
              c.stroke();
              c.restore();
              void shape;
            }}
          />
          <Group x={s.p.x - 42} y={s.p.y + s.dy}>
            <Rect width={84} height={20} cornerRadius={5} fill="#081221" opacity={0.92} stroke={hexToRgba(s.color, 0.45)} strokeWidth={1} />
            <Text text={s.label} x={0} y={5.5} width={84} align="center" fontSize={8.6} fontStyle="bold" fontFamily="JetBrains Mono, monospace" fill={s.color} letterSpacing={1} />
          </Group>
        </Group>
      ))}

      {/* Callout labels */}
      {map.callouts
        .filter((c) => c.kind !== "site" && c.kind !== "elevation" && c.kind !== "spawn" && !siteIds.has(c.id))
        .map((c) => {
          const major = MAJOR_CALLOUTS.has(c.name);
          return (
            <Text
              key={c.id}
              text={c.name.toUpperCase()}
              x={c.x - 70}
              y={c.y - 5}
              width={140}
              align="center"
              fontSize={major ? 14 : 11.2}
              fontStyle={major ? "bold" : "normal"}
              fontFamily="JetBrains Mono, monospace"
              fill={major ? "rgba(166,192,224,0.78)" : "rgba(140,168,202,0.56)"}
              letterSpacing={major ? 1.4 : 0.9}
            />
          );
        })}

      {/* Corner frame brackets */}
      <Shape
        sceneFunc={(ctx) => {
          const c = nativeCtx(ctx);
          c.save();
          c.strokeStyle = "rgba(0,174,239,0.42)";
          c.lineWidth = 2;
          const L = 26;
          const m = 22;
          const corners = [
            [m, m, 1, 1],
            [1000 - m, m, -1, 1],
            [m, 1000 - m, 1, -1],
            [1000 - m, 1000 - m, -1, -1],
          ];
          for (const [x, y, dx, dy] of corners) {
            c.beginPath();
            c.moveTo(x + dx * L, y);
            c.lineTo(x, y);
            c.lineTo(x, y + dy * L);
            c.stroke();
          }
          c.restore();
        }}
      />
    </Group>
  );
}
