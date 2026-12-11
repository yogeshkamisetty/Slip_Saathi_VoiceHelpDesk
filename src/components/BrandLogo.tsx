export interface BrandLogoProps {
  size?: number;
  tone?: "brand" | "light" | "mono";
  className?: string;
}

/**
 * Precision geometric "S" ribbon + voice spark mark for Slip Saathi.
 * Scales cleanly from 16px favicons up to hero kiosk crests and print headers.
 */
export function BrandLogo({ size = 32, tone = "brand", className }: BrandLogoProps) {
  const strokeColor =
    tone === "light" ? "#FFFFFF" : tone === "mono" ? "currentColor" : "#0A3678";
  const accentColor =
    tone === "light" ? "#F59E0B" : tone === "mono" ? "currentColor" : "#D97706";

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <g transform="rotate(-45 30.8 32.8)">
        <path
          d="M 43.0 20.4 H 24.6 A 6.2 6.2 0 0 0 24.6 32.8 H 37.0 A 6.2 6.2 0 0 1 37.0 45.2 H 18.6"
          stroke={strokeColor}
          strokeWidth={8.4}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="50.0" cy="27.6" r={4.35} fill={accentColor} />
      </g>
    </svg>
  );
}
