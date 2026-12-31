/** @type {import('tailwindcss').Config} */
export default {
  darkMode: ["class"],
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        canvas: "rgb(var(--fs-canvas-rgb) / <alpha-value>)",
        surface: "rgb(var(--fs-surface-rgb) / <alpha-value>)",
        "surface-elevated": "rgb(var(--fs-surface-elevated-rgb) / <alpha-value>)",
        "surface-subtle": "rgb(var(--fs-surface-subtle-rgb) / <alpha-value>)",
        "surface-hover": "rgb(var(--fs-surface-hover-rgb) / <alpha-value>)",
        "text-primary": "rgb(var(--fs-text-primary-rgb) / <alpha-value>)",
        "text-secondary": "rgb(var(--fs-text-secondary-rgb) / <alpha-value>)",
        "text-muted": "rgb(var(--fs-text-muted-rgb) / <alpha-value>)",
        brand: {
          DEFAULT: "rgb(var(--fs-brand-rgb) / <alpha-value>)",
          bright: "rgb(var(--fs-brand-bright-rgb) / <alpha-value>)",
          deep: "rgb(var(--fs-brand-deep-rgb) / <alpha-value>)",
          "deep-hover": "rgb(var(--fs-brand-deep-hover-rgb) / <alpha-value>)",
          ink: "rgb(var(--fs-brand-ink-rgb) / <alpha-value>)",
        },
        insight: "rgb(var(--fs-insight-rgb) / <alpha-value>)",
        success: {
          DEFAULT: "rgb(var(--fs-success-rgb) / <alpha-value>)",
          text: "rgb(var(--fs-success-text-rgb) / <alpha-value>)",
        },
        warning: {
          DEFAULT: "rgb(var(--fs-warning-rgb) / <alpha-value>)",
          text: "rgb(var(--fs-warning-text-rgb) / <alpha-value>)",
        },
        danger: {
          DEFAULT: "rgb(var(--fs-danger-rgb) / <alpha-value>)",
          text: "rgb(var(--fs-danger-text-rgb) / <alpha-value>)",
        },
        info: {
          DEFAULT: "rgb(var(--fs-info-rgb) / <alpha-value>)",
          text: "rgb(var(--fs-info-text-rgb) / <alpha-value>)",
        },
      },
      borderColor: {
        DEFAULT: "var(--fs-border)",
        subtle: "var(--fs-border)",
        strong: "var(--fs-border-strong)",
        brand: "var(--fs-border-brand)",
      },
      fontFamily: {
        display: ["Space Grotesk", "Inter", "system-ui", "-apple-system", "sans-serif"],
        sans: ["Inter", "system-ui", "-apple-system", "sans-serif"],
      },
      borderRadius: {
        sm: "var(--fs-radius-sm)",
        md: "var(--fs-radius-md)",
        lg: "var(--fs-radius-lg)",
        xl: "var(--fs-radius-xl)",
      },
      boxShadow: {
        card: "var(--fs-shadow-card)",
        elevated: "var(--fs-shadow-elevated)",
      },
      maxWidth: {
        grid: "var(--fs-grid-max-width)",
      },
    },
  },
  plugins: [],
};
