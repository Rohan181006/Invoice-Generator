import type { Config } from "tailwindcss";

const token = (name: string) =>
  `color-mix(in srgb, var(${name}) calc(<alpha-value> * 100%), transparent)`;

const config: Config = {
  darkMode: ["class"],
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}", "./lib/**/*.{ts,tsx}"],
  theme: {
    container: {
      center: true,
      padding: "1.5rem",
      screens: { "2xl": "1360px" },
    },
    extend: {
      fontFamily: {
        sans: ["var(--font-onest)", "ui-sans-serif", "system-ui", "sans-serif"],
        display: [
          "var(--font-archivo)",
          "var(--font-onest)",
          "ui-sans-serif",
          "system-ui",
          "sans-serif",
        ],
      },
      colors: {
        candle: token("--candle"),
        coral: token("--coral"),
        leaf: token("--leaf"),
        juniper: token("--juniper"),
        "coral-fill": token("--coral-fill"),
        "coral-fill-foreground": token("--coral-fill-foreground"),
        rail: {
          DEFAULT: token("--rail"),
          foreground: token("--rail-text"),
        },
        selected: {
          DEFAULT: token("--selected"),
          foreground: token("--selected-foreground"),
          text: token("--selected-text"),
        },
        brand: {
          mark: token("--brand-mark"),
          "mark-foreground": token("--brand-mark-foreground"),
        },
        receipt: {
          DEFAULT: token("--receipt"),
          foreground: token("--receipt-foreground"),
        },
        border: token("--border"),
        input: token("--input"),
        ring: token("--ring"),
        background: token("--background"),
        panel: token("--panel"),
        canvas: token("--canvas"),
        foreground: token("--foreground"),
        heading: token("--heading"),
        placeholder: token("--placeholder"),
        primary: {
          DEFAULT: token("--primary"),
          hover: token("--primary-hover"),
          foreground: token("--primary-foreground"),
          soft: token("--primary-soft"),
          "soft-foreground": token("--primary-soft-foreground"),
        },
        promo: {
          from: token("--promo-from"),
          to: token("--promo-to"),
          foreground: token("--promo-foreground"),
        },
        secondary: {
          DEFAULT: token("--secondary"),
          foreground: token("--secondary-foreground"),
        },
        destructive: {
          DEFAULT: token("--destructive"),
          foreground: token("--destructive-foreground"),
        },
        muted: {
          DEFAULT: token("--muted"),
          foreground: token("--muted-foreground"),
        },
        accent: {
          DEFAULT: token("--accent"),
          foreground: token("--accent-foreground"),
        },
        card: {
          DEFAULT: token("--card"),
          foreground: token("--card-foreground"),
        },
        sidebar: {
          DEFAULT: token("--sidebar"),
          foreground: token("--sidebar-foreground"),
          muted: token("--sidebar-muted"),
          border: token("--sidebar-border"),
        },
        status: {
          paid: token("--status-paid"),
          "paid-bg": token("--status-paid-bg"),
          partial: token("--status-partial"),
          "partial-bg": token("--status-partial-bg"),
          unpaid: token("--status-unpaid"),
          "unpaid-bg": token("--status-unpaid-bg"),
          draft: token("--status-draft"),
          "draft-bg": token("--status-draft-bg"),
          final: token("--status-final"),
          "final-bg": token("--status-final-bg"),
          cancelled: token("--status-cancelled"),
          "cancelled-bg": token("--status-cancelled-bg"),
        },
      },
      boxShadow: {
        soft: "0 1px 2px 0 color-mix(in srgb, var(--shadow-color) 5%, transparent), 0 2px 8px -2px color-mix(in srgb, var(--shadow-color) 6%, transparent)",
        popover:
          "0 8px 28px -4px color-mix(in srgb, var(--shadow-color) 16%, transparent), 0 2px 6px -1px color-mix(in srgb, var(--shadow-color) 8%, transparent)",
        glow: "0 0 0 3px var(--ring-glow)",
      },
      borderRadius: {
        xl: "calc(var(--radius) + 4px)",
        lg: "var(--radius)",
        md: "8px",
        sm: "6px",
      },
    },
  },
  plugins: [],
};

export default config;
