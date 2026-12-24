"use client";

import { Circle, Group, Line, Rect, Shape, Text } from "react-konva";
import type Konva from "konva";
import type { CounterStratResponse, PlacedUtility } from "@/lib/types";
import { AMBER, hexToRgba } from "@/lib/analytics";

interface Props {
  payload?: unknown;
  utilities: PlacedUtility[];
  result: CounterStratResponse | null;
  tool: string | null;
  onRemoveUtility: (id: string) => void;
}

function nativeCtx(ctx: Konva.Context): CanvasRenderingContext2D {
  return (ctx as unknown as { _context: CanvasRenderingContext2D })._context;
}

function utilColor(type: string): string {
  if (type === "flash") return AMBER;
  if (type === "incendiary") return "#FB923C";
  if (type === "wall") return "#94A3B8";
  return "#38BDF8";
}

export function CounterStratLayer({ utilities, result, tool, onRemoveUtility }: Props) {
  return (
    <Group>
      {utilities.map((u, index) => {
        const color = utilColor(u.type);
        const res = result?.utilities.find((r) => r.id === u.id);
        const totalContribution = res ? res.execute_disruption * 0.58 + res.sightline_denial * 0.42 : null;
        const label = u.label || `${u.type === "smoke" ? "Smoke" : "Flash"} ${index + 1}`;
        const labelW = Math.max(96, label.length * 6.6 + 26);
        const handleX = u.x + u.radius * 0.72;
        const handleY = u.y - u.radius * 0.72;
        return (
          <Group key={u.id}>
            {/* pulse halo */}
            <Circle x={u.x} y={u.y} radius={u.radius + 9} stroke={hexToRgba(color, 0.35)} strokeWidth={1.2} dash={[3, 7]} listening={false} />
            {/* AoE footprint */}
            <Circle
              x={u.x}
              y={u.y}
              radius={u.radius}
              fillRadialGradient={[0, hexToRgba(color, 0.25), 0.65, hexToRgba(color, 0.13), 1, hexToRgba(color, 0.07)]}
              stroke={color}
              strokeWidth={2.2}
              dash={[10, 6]}
              shadowColor={color}
              shadowBlur={14}
              shadowOpacity={0.45}
            />
            <Circle x={u.x} y={u.y} radius={u.radius * 0.62} stroke={hexToRgba(color, 0.28)} strokeWidth={1} listening={false} />

            {/* center icon */}
            {u.type === "smoke" ? (
              <Shape
                x={u.x}
                y={u.y}
                listening={false}
                sceneFunc={(ctx) => {
                  const c = nativeCtx(ctx);
                  c.save();
                  c.fillStyle = "rgba(8,18,33,0.88)";
                  c.strokeStyle = color;
                  c.lineWidth = 1.8;
                  c.beginPath();
                  c.arc(-7, 4, 8, 0, Math.PI * 2);
                  c.arc(4, -3, 10, 0, Math.PI * 2);
                  c.arc(13, 5, 7, 0, Math.PI * 2);
                  c.fill();
                  c.stroke();
                  c.fillStyle = "rgba(8,18,33,0.9)";
                  c.fillRect(-14, 4, 34, 10);
                  c.strokeStyle = "rgba(186,230,253,0.9)";
                  c.lineWidth = 1.6;
                  c.beginPath();
                  c.moveTo(-6, 8);
                  c.lineTo(4, 8);
                  c.moveTo(8, 4);
                  c.lineTo(12, 4);
                  c.stroke();
                  c.restore();
                }}
              />
            ) : (
              <Shape
                x={u.x}
                y={u.y}
                listening={false}
                sceneFunc={(ctx) => {
                  const c = nativeCtx(ctx);
                  c.save();
                  c.fillStyle = "rgba(8,18,33,0.88)";
                  c.strokeStyle = color;
                  c.lineWidth = 1.8;
                  c.beginPath();
                  c.arc(0, 0, 15, 0, Math.PI * 2);
                  c.fill();
                  c.stroke();
                  c.fillStyle = "#FDE68A";
                  c.beginPath();
                  c.moveTo(2, -10);
                  c.lineTo(-6, 1);
                  c.lineTo(-1, 1);
                  c.lineTo(-3, 10);
                  c.lineTo(6, -2);
                  c.lineTo(1, -2);
                  c.closePath();
                  c.fill();
                  c.restore();
                }}
              />
            )}

            {/* label pill */}
            <Group x={u.x - labelW / 2} y={u.y - u.radius - 27} listening={false}>
              <Rect width={labelW} height={21} cornerRadius={6} fill="#08101D" opacity={0.95} stroke={hexToRgba(color, 0.7)} strokeWidth={1} shadowColor={color} shadowBlur={8} shadowOpacity={0.3} />
              <Text text={label.toUpperCase()} x={0} y={5.5} width={labelW} align="center" fontSize={8.6} fontStyle="bold" fontFamily="JetBrains Mono, monospace" fill={color} letterSpacing={0.7} />
            </Group>

            {/* attribution */}
            {totalContribution != null && (
              <Group x={u.x - 38} y={u.y + u.radius - 18} listening={false}>
                <Rect width={76} height={18} cornerRadius={5} fill="#08101D" opacity={0.92} stroke={hexToRgba(color, 0.35)} strokeWidth={1} />
                <Text text={`+${Math.round(totalContribution)} IMPACT`} x={0} y={4.5} width={76} align="center" fontSize={7.6} fontStyle="bold" fontFamily="JetBrains Mono, monospace" fill="#CBD5E1" letterSpacing={0.6} />
              </Group>
            )}

            {/* remove handle */}
            <Group
              x={handleX}
              y={handleY}
              onClick={(e) => {
                e.cancelBubble = true;
                onRemoveUtility(u.id);
              }}
              onTap={(e) => {
                e.cancelBubble = true;
                onRemoveUtility(u.id);
              }}
              onMouseEnter={(e) => {
                const stage = e.target.getStage();
                if (stage) stage.container().style.cursor = "pointer";
              }}
              onMouseLeave={(e) => {
                const stage = e.target.getStage();
                if (stage && !tool) stage.container().style.cursor = "";
              }}
            >
              <Circle radius={11} fill="#0B1220" stroke={color} strokeWidth={1.6} shadowColor="#000" shadowBlur={6} shadowOpacity={0.5} />
              <Line points={[-3.8, -3.8, 3.8, 3.8]} stroke="#F8FBFF" strokeWidth={1.8} lineCap="round" />
              <Line points={[3.8, -3.8, -3.8, 3.8]} stroke="#F8FBFF" strokeWidth={1.8} lineCap="round" />
            </Group>
          </Group>
        );
      })}
    </Group>
  );
}
