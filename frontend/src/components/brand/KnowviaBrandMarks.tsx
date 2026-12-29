import React from "react";

export type BrandVariant = "light" | "dark" | "mono-white" | "mono-black";

const WORDMARK_PATH =
  "M3.7714285714285714 40.0V0.0H11.314285714285713V15.885714285714286H12.342857142857142L25.314285714285713 0.0H34.97142857142857L18.285714285714285 19.714285714285715L35.542857142857144 40.0H25.599999999999998L12.342857142857142 23.771428571428572H11.314285714285713V40.0ZM41.371428571428574 40.0V0.0H55.714285714285715L63.65714285714286 34.85714285714286H64.68571428571428V0.0H72.11428571428571V40.0H57.77142857142857L49.82857142857143 5.142857142857146H48.8V40.0ZM97.88571428571429 40.8Q90.34285714285714 40.8 85.88571428571429 36.65714285714286Q81.42857142857143 32.51428571428571 81.42857142857143 24.8V15.2Q81.42857142857143 7.4857142857142875 85.88571428571429 3.342857142857145Q90.34285714285714 -0.7999999999999972 97.88571428571429 -0.7999999999999972Q105.42857142857143 -0.7999999999999972 109.88571428571429 3.342857142857145Q114.34285714285714 7.4857142857142875 114.34285714285714 15.2V24.8Q114.34285714285714 32.51428571428571 109.88571428571429 36.65714285714286Q105.42857142857143 40.8 97.88571428571429 40.8ZM97.88571428571429 34.05714285714286Q102.11428571428571 34.05714285714286 104.45714285714286 31.6Q106.8 29.142857142857142 106.8 25.02857142857143V14.971428571428572Q106.8 10.857142857142858 104.45714285714286 8.4Q102.11428571428571 5.942857142857143 97.88571428571429 5.942857142857143Q93.71428571428571 5.942857142857143 91.34285714285714 8.4Q88.97142857142858 10.857142857142858 88.97142857142858 14.971428571428572V25.02857142857143Q88.97142857142858 29.142857142857142 91.34285714285714 31.6Q93.71428571428571 34.05714285714286 97.88571428571429 34.05714285714286ZM125.88571428571429 40.0 120.62857142857142 0.0H128.1142857142857L132.0 34.74285714285714H133.0285714285714L138.05714285714285 0.0H151.0857142857143L156.1142857142857 34.74285714285714H157.14285714285714L161.0285714285714 0.0H168.5142857142857L163.25714285714287 40.0H150.22857142857143L145.0857142857143 4.4571428571428555H144.05714285714285L138.9142857142857 40.0ZM181.65714285714284 40.0 171.4857142857143 0.0H179.25714285714287L187.71428571428572 35.142857142857146H188.5142857142857L196.97142857142856 0.0H204.74285714285713L194.57142857142856 40.0ZM211.14285714285714 40.0V0.0H218.68571428571428V40.0ZM224.85714285714286 40.0 235.37142857142857 0.0H248.5142857142857L259.0285714285714 40.0H251.25714285714284L249.0857142857143 31.200000000000003H234.79999999999998L232.62857142857143 40.0ZM236.57142857142856 24.228571428571428H247.31428571428572L242.45714285714286 4.742857142857147H241.42857142857142Z";

function paletteFor(variant: BrandVariant) {
  switch (variant) {
    case "dark":
      return { spine: "#FFFFFF", accent: "#6366F1", word: "#FFFFFF" };
    case "mono-white":
      return { spine: "#FFFFFF", accent: "#FFFFFF", word: "#FFFFFF" };
    case "mono-black":
      return { spine: "#000000", accent: "#000000", word: "#000000" };
    case "light":
    default:
      return { spine: "#101827", accent: "#6366F1", word: "#101827" };
  }
}

export const KnowviaMark: React.FC<{
  variant?: BrandVariant;
  size?: number;
  className?: string;
}> = ({ variant = "dark", size = 40, className }) => {
  const { spine, accent } = paletteFor(variant);
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      className={className}
      aria-label="KNOWVIA K mark"
    >
      <path d="M11 8H22V25.5L16.5 32L22 38.5V56H11V8Z" fill={spine} />
      <path d="M41 8H53.5L37.5 30H25L41 8Z" fill={accent} />
      <path d="M25 34H37.5L53.5 56H41L25 34Z" fill={spine} />
    </svg>
  );
};

export const KnowviaLogoHorizontal: React.FC<{
  variant?: BrandVariant;
  height?: number;
  className?: string;
}> = ({ variant = "dark", height = 40, className }) => {
  const { spine, accent, word } = paletteFor(variant);
  const width = Math.round((346 / 72) * height);
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={width}
      height={height}
      viewBox="0 0 346 72"
      fill="none"
      className={className}
      aria-label="KNOWVIA logo"
    >
      <g transform="translate(8,9) scale(0.875)">
        <path d="M11 8H22V25.5L16.5 32L22 38.5V56H11V8Z" fill={spine} />
        <path d="M41 8H53.5L37.5 30H25L41 8Z" fill={accent} />
        <path d="M25 34H37.5L53.5 56H41L25 34Z" fill={spine} />
      </g>
      <g transform="translate(78,17)">
        <path d={WORDMARK_PATH} fill={word} />
      </g>
    </svg>
  );
};

export const KnowviaLogoStacked: React.FC<{
  variant?: BrandVariant;
  width?: number;
  className?: string;
}> = ({ variant = "dark", width = 180, className }) => {
  const { spine, accent, word } = paletteFor(variant);
  const height = Math.round((139 / 211) * width);
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={width}
      height={height}
      viewBox="0 0 211 139"
      fill="none"
      className={className}
      aria-label="KNOWVIA stacked logo"
    >
      <g transform="translate(67.5,10) scale(1.1875)">
        <path d="M11 8H22V25.5L16.5 32L22 38.5V56H11V8Z" fill={spine} />
        <path d="M41 8H53.5L37.5 30H25L41 8Z" fill={accent} />
        <path d="M25 34H37.5L53.5 56H41L25 34Z" fill={spine} />
      </g>
      <g transform="translate(12,100) scale(0.72)">
        <path d={WORDMARK_PATH} fill={word} />
      </g>
    </svg>
  );
};

export const KnowviaAppIcon: React.FC<{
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
    aria-label="KNOWVIA application icon"
  >
    <rect width="64" height="64" rx={rounded ? 14 : 0} fill="#101827" />
    <g transform="translate(8,8) scale(0.75)">
      <path d="M11 8H22V25.5L16.5 32L22 38.5V56H11V8Z" fill="#FFFFFF" />
      <path d="M41 8H53.5L37.5 30H25L41 8Z" fill="#6366F1" />
      <path d="M25 34H37.5L53.5 56H41L25 34Z" fill="#FFFFFF" />
    </g>
  </svg>
);

export const KnowviaFavicon: React.FC<{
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
    aria-label={`KNOWVIA favicon ${size}px`}
  >
    <rect width="64" height="64" rx="12" fill="#101827" />
    <path d="M12 8H24V24L18 32L24 40V56H12V8Z" fill="#FFFFFF" />
    <path d="M40 8H52L36 28H24L40 8Z" fill="#6366F1" />
    <path d="M24 36H36L52 56H40L24 36Z" fill="#FFFFFF" />
  </svg>
);
