import { SITE } from "@/config/site";

/** The Kitty mark: a jar (orange) with a heart cut into it and a coin (cyan) dropping in. Drawn on a 64 grid. */
export const ORANGE = "#FB923C";
export const CYAN = "#22D3EE";
export const CUT = "#050607";
export const MARK: [string, string][] = [
  ["M8 20h48v6H8z", ORANGE],
  ["M12 28h40v22a8 8 0 0 1-8 8H20a8 8 0 0 1-8-8z", ORANGE],
  ["M32 51C19 42.5 20.5 32 32 37.5C43.5 32 45 42.5 32 51z", CUT],
  ["M25 9a7 7 0 1 0 14 0a7 7 0 1 0-14 0z", CYAN],
  ["M30.5 5.5h3v7h-3z", CUT],
];

export function LogoMark({ size = 32, glow = false }: { size?: number; glow?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true" style={glow ? { filter: "drop-shadow(0 0 10px rgba(251,146,60,0.4))" } : undefined}>
      {MARK.map(([d, fill], i) => (
        <path key={i} d={d} fill={fill} />
      ))}
    </svg>
  );
}

/** The brand name as a logo, in orange. */
export function Wordmark({ className = "" }: { className?: string }) {
  return <span className={`font-semibold tracking-tight text-gold ${className}`}>{SITE.brand.name}</span>;
}
