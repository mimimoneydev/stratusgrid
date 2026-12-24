import { cn } from "@/lib/analytics";

export function StratusMark({ size = 40, className, glow = true }: { size?: number; className?: string; glow?: boolean }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={cn("shrink-0", className)}
      aria-hidden="true"
      style={glow ? { filter: "drop-shadow(0 0 10px rgba(0,174,239,.35))" } : undefined}
    >
      <defs>
        <linearGradient id="sg-tile" x1="0" y1="0" x2="48" y2="48" gradientUnits="userSpaceOnUse">
          <stop stopColor="#0D2138" />
          <stop offset="1" stopColor="#060A12" />
        </linearGradient>
      </defs>
      <rect x="2" y="2" width="44" height="44" rx="12" fill="url(#sg-tile)" stroke="#1D4E6E" strokeWidth="1.6" />
      <g stroke="#00AEEF" strokeWidth="0.9" opacity="0.38">
        <path d="M12 34h24M12 26h24M12 18h24M18 10v28M24 10v28M30 10v28" />
      </g>
      <path
        d="M13 31h21.5a5.8 5.8 0 0 0 .7-11.55A9.6 9.6 0 0 0 16.4 17.4 7 7 0 0 0 13 31Z"
        fill="rgba(0,174,239,.16)"
        stroke="#38C8FF"
        strokeWidth="2.1"
        strokeLinejoin="round"
      />
      <path d="M18 26h12.5M21 22.2h7" stroke="#E6F7FF" strokeWidth="1.7" strokeLinecap="round" opacity="0.92" />
      <circle cx="18" cy="26" r="1.7" fill="#38C8FF" />
      <circle cx="30" cy="26" r="1.7" fill="#38C8FF" />
      <circle cx="24" cy="15.8" r="1.4" fill="#38C8FF" opacity="0.9" />
    </svg>
  );
}

export function Wordmark({ compact = false, className }: { compact?: boolean; className?: string }) {
  return (
    <div className={cn("flex items-center gap-3", className)}>
      <StratusMark size={compact ? 34 : 40} />
      <div className="leading-none">
        <div className="flex items-baseline gap-1.5">
          <span className="text-[19px] font-extrabold tracking-[0.14em] text-white">STRATUS</span>
          <span className="text-[19px] font-extrabold tracking-[0.14em] text-cyan-soft">GRID</span>
        </div>
        {!compact && (
          <div className="mt-1.5 font-mono text-[8.5px] font-medium uppercase tracking-[0.19em] text-slate-500">
            Tactical Telemetry &amp; Counter-Strat War Room
          </div>
        )}
      </div>
    </div>
  );
}
