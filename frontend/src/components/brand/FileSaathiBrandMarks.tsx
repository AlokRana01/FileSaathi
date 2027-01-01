import React from "react";

export type BrandVariant = "light" | "dark" | "mono-white" | "mono-black";

const TOP_DIAMOND = "M27.0 15.8 L48.5 26.0 L27.0 36.2 L5.5 26.0 Z";
const MID_BAND = "M5.5 31.8 L8.5 29.7 L27.0 39.4 L45.5 29.7 L48.5 31.8 L27.0 45.6 Z";
const BOT_BAND = "M5.5 41.2 L8.5 39.1 L27.0 48.8 L45.5 39.1 L48.5 41.2 L27.0 55.0 Z";
const SPARK_STD =
  "M49.5 5.3 Q50.6 13.4 58.7 14.5 Q50.6 15.6 49.5 23.7 Q48.4 15.6 40.3 14.5 Q48.4 13.4 49.5 5.3 Z";

const FAV_TOP = "M27.5 16.1 L48.0 25.5 L27.5 34.9 L7.0 25.5 Z";
const FAV_MID = "M7.0 32.7 L9.9 30.3 L27.5 39.2 L45.1 30.3 L48.0 32.7 L27.5 46.0 Z";
const FAV_BOT = "M7.0 42.9 L9.9 40.5 L27.5 49.4 L45.1 40.5 L48.0 42.9 L27.5 56.2 Z";
const FAV_SPARK =
  "M49.5 4.2 Q50.8 12.7 59.3 14.0 Q50.8 15.3 49.5 23.8 Q48.2 15.3 39.7 14.0 Q48.2 12.7 49.5 4.2 Z";

function paletteFor(variant: BrandVariant) {
  switch (variant) {
    case "dark":
      return {
        top: "#5EEAD4",
        mid: "#14B8A6",
        bot: "#0F766E",
        spark: "#FBBF24",
        file: "#F8FAFC",
        saathi: "#5EEAD4",
      };
    case "mono-white":
      return {
        top: "#FFFFFF",
        mid: "#FFFFFF",
        bot: "#FFFFFF",
        spark: "#FFFFFF",
        file: "#FFFFFF",
        saathi: "#FFFFFF",
      };
    case "mono-black":
      return {
        top: "#000000",
        mid: "#000000",
        bot: "#000000",
        spark: "#000000",
        file: "#000000",
        saathi: "#000000",
      };
    case "light":
    default:
      return {
        top: "#2DD4BF",
        mid: "#0D9488",
        bot: "#115E59",
        spark: "#D97706",
        file: "#0F172A",
        saathi: "#0D9488",
      };
  }
}

const MarkPaths: React.FC<{
  variant: BrandVariant;
  favicon?: boolean;
  animated?: boolean;
}> = ({ variant, favicon = false, animated = false }) => {
  const p = paletteFor(variant);
  const isMono = variant.startsWith("mono-");
  const top = favicon ? FAV_TOP : TOP_DIAMOND;
  const mid = favicon ? FAV_MID : MID_BAND;
  const bot = favicon ? FAV_BOT : BOT_BAND;
  const spark = favicon ? FAV_SPARK : SPARK_STD;
  return (
    <>
      <path
        d={bot}
        fill={p.bot}
        fillOpacity={isMono ? 0.48 : 1}
        className={animated ? "fs-logo-layer fs-logo-bot" : undefined}
      />
      <path
        d={mid}
        fill={p.mid}
        fillOpacity={isMono ? 0.72 : 1}
        className={animated ? "fs-logo-layer fs-logo-mid" : undefined}
      />
      <path
        d={top}
        fill={p.top}
        className={animated ? "fs-logo-layer fs-logo-top" : undefined}
      />
      <path
        d={spark}
        fill={p.spark}
        className={animated ? "fs-logo-spark" : undefined}
      />
    </>
  );
};

export const FileSaathiMark: React.FC<{
  variant?: BrandVariant;
  size?: number;
  className?: string;
}> = ({ variant = "dark", size = 40, className }) => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    width={size}
    height={size}
    viewBox="0 0 64 64"
    fill="none"
    className={className}
    aria-label="FileSaathi mark"
  >
    <MarkPaths variant={variant} />
  </svg>
);

export const FileSaathiLogoHorizontal: React.FC<{
  variant?: BrandVariant;
  height?: number;
  animated?: boolean;
  className?: string;
}> = ({ variant = "dark", height = 36, animated = false, className }) => {
  const p = paletteFor(variant);
  const width = Math.round((264 / 68) * height);
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={width}
      height={height}
      viewBox="0 0 264 68"
      fill="none"
      className={[animated ? "fs-logo-animated" : "", className ?? ""].filter(Boolean).join(" ")}
      aria-label="FileSaathi logo"
    >
      <g transform="translate(6,2)">
        <MarkPaths variant={variant} animated={animated} />
      </g>
      <text
        x="74"
        y="46"
        fontFamily="'Space Grotesk', 'Inter', system-ui, -apple-system, sans-serif"
        fontSize="40"
        fontWeight="700"
        letterSpacing="-0.8"
        className={animated ? "fs-logo-wordmark" : undefined}
      >
        <tspan fill={p.file}>File</tspan>
        <tspan fill={p.saathi}>Saathi</tspan>
      </text>
    </svg>
  );
};

export const FileSaathiLogoStacked: React.FC<{
  variant?: BrandVariant;
  width?: number;
  className?: string;
}> = ({ variant = "dark", width = 180, className }) => {
  const p = paletteFor(variant);
  const height = Math.round((148 / 240) * width);
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={width}
      height={height}
      viewBox="0 0 240 148"
      fill="none"
      className={className}
      aria-label="FileSaathi stacked logo"
    >
      <g transform="translate(80,10) scale(1.25)">
        <MarkPaths variant={variant} />
      </g>
      <text
        x="120"
        y="130"
        textAnchor="middle"
        fontFamily="'Space Grotesk', 'Inter', system-ui, -apple-system, sans-serif"
        fontSize="38"
        fontWeight="700"
        letterSpacing="-0.8"
      >
        <tspan fill={p.file}>File</tspan>
        <tspan fill={p.saathi}>Saathi</tspan>
      </text>
    </svg>
  );
};

export const FileSaathiAppIcon: React.FC<{
  size?: number;
  rounded?: boolean;
  className?: string;
}> = ({ size = 64, rounded = true, className }) => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    width={size}
    height={size}
    viewBox="0 0 64 64"
    fill="none"
    className={className}
    aria-label="FileSaathi application icon"
  >
    <rect width="64" height="64" rx={rounded ? 14 : 0} fill="#0D131F" />
    <g transform="translate(6,5.5) scale(0.82)">
      <MarkPaths variant="dark" />
    </g>
  </svg>
);

export const FileSaathiFavicon: React.FC<{
  size?: 16 | 32 | 48 | number;
  className?: string;
}> = ({ size = 32, className }) => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    width={size}
    height={size}
    viewBox="0 0 64 64"
    fill="none"
    className={className}
    aria-label={`FileSaathi favicon ${size}px`}
  >
    <rect width="64" height="64" rx="12" fill="#0D131F" />
    <g transform="translate(5,4.5) scale(0.85)">
      <MarkPaths variant="dark" favicon />
    </g>
  </svg>
);
