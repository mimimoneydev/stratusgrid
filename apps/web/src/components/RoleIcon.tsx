import type { Role } from "@/lib/types";

export function RoleIcon({ role, size = 15, className }: { role: Role; size?: number; className?: string }) {
  const common = {
    width: size,
    height: size,
    viewBox: "0 0 16 16",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.5,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    className,
    "aria-hidden": true,
  };
  if (role === "Controller") {
    return (
      <svg {...common}>
        <path d="M3.2 7.2h6.3a2.1 2.1 0 1 0-1.9-3" />
        <path d="M2.5 10h11" />
        <path d="M4.5 12.8h7" />
        <circle cx="10.8" cy="7.2" r="0.6" fill="currentColor" stroke="none" />
      </svg>
    );
  }
  if (role === "Initiator") {
    return (
      <svg {...common}>
        <path d="M9.4 1.8 4.2 8.7h3.6L6.5 14.2l5.5-7.5H8.3l1.1-4.9Z" />
      </svg>
    );
  }
  if (role === "Sentinel") {
    return (
      <svg {...common}>
        <path d="M8 1.8 13 3.8v3.7c0 3-2.1 5.2-5 6.5-2.9-1.3-5-3.5-5-6.5V3.8L8 1.8Z" />
        <path d="M8 5.4v4.2M6 7.4h4" />
      </svg>
    );
  }
  return (
    <svg {...common}>
      <path d="M3 3.2 12.8 12.6M13 3.2 3.2 12.6" />
      <circle cx="8" cy="8" r="1.5" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function SideIcon({ side, size = 14, className }: { side: "attack" | "defense"; size?: number; className?: string }) {
  const common = {
    width: size,
    height: size,
    viewBox: "0 0 16 16",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.6,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    className,
    "aria-hidden": true,
  };
  if (side === "attack") {
    return (
      <svg {...common}>
        <path d="M3 13 13 3M9.5 3H13v3.5" />
        <path d="M3 7.5 8.5 13M5.5 13H3v-2.5" />
      </svg>
    );
  }
  return (
    <svg {...common}>
      <path d="M8 1.8 13 3.8v3.7c0 3-2.1 5.2-5 6.5-2.9-1.3-5-3.5-5-6.5V3.8L8 1.8Z" />
      <path d="m5.8 8 1.6 1.6 3-3.2" />
    </svg>
  );
}
