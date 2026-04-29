/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    "./app/**/*.{js,ts,jsx,tsx}",
    "./components/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        /* =========================
           CORE SYSTEM (shadcn)
        ========================= */
        background: "var(--background)",
        foreground: "var(--foreground)",

        card: {
          DEFAULT: "var(--card)",
          foreground: "var(--card-foreground)",
        },

        popover: {
          DEFAULT: "var(--popover)",
          foreground: "var(--popover-foreground)",
        },

        border: {
          DEFAULT: "var(--color-border)",
          hover: "var(--border-hover)",
        },
        input: "var(--input)",
        ring: "var(--ring)",

        /* =========================
           PRIMARY / SECONDARY
        ========================= */
        primary: {
          DEFAULT: "var(--color-primary)",
          foreground: "var(--primary-foreground)",
        },

        secondary: {
          DEFAULT: "var(--secondary)",
          foreground: "var(--secondary-foreground)",
        },

        /* =========================
           MUTED / ACCENT
        ========================= */
        muted: {
          DEFAULT: "var(--muted)",
          foreground: "var(--muted-foreground)",
          subtle: "var(--subtle-foreground)",
        },

        accent: {
          DEFAULT: "var(--accent)",
          foreground: "var(--accent-foreground)",
        },

        /* =========================
           CHART COLORS
        ========================= */
        chart: {
          1: "var(--chart-1)",
          2: "var(--chart-2)",
          3: "var(--chart-3)",
          4: "var(--chart-4)",
          5: "var(--chart-5)",
        },

        /* =========================
           SIDEBAR
        ========================= */
        sidebar: {
          DEFAULT: "var(--sidebar)",
          foreground: "var(--sidebar-foreground)",

          primary: {
            DEFAULT: "var(--sidebar-primary)",
            foreground: "var(--sidebar-primary-foreground)",
          },

          accent: {
            DEFAULT: "var(--sidebar-accent)",
            foreground: "var(--sidebar-accent-foreground)",
          },

          border: "var(--sidebar-border)",
          ring: "var(--sidebar-ring)",
        },

        /* =========================
           LEGACY (preserved for back-compat)
        ========================= */
        negative: "var(--color-negative)",
        position: "var(--color-position)",
        destructive: "var(--destructive)",

        bg: {
          DEFAULT: "var(--color-bg)",
          secondary: "var(--color-bg-secondary)",
          tertiary: "var(--color-bg-tertiary)",
        },

        text: {
          DEFAULT: "var(--color-text)",
          muted: "var(--color-text-muted)",
          subtle: "var(--color-text-subtle)",
        },

        success: {
          DEFAULT: "var(--success)",
          50: "var(--color-success-50)",
          100: "var(--color-success-100)",
          500: "var(--color-success-500)",
          600: "var(--color-success-600)",
          700: "var(--color-success-700)",
        },

        error: {
          50: "var(--color-error-50)",
          100: "var(--color-error-100)",
          500: "var(--color-error-500)",
          600: "var(--color-error-600)",
          700: "var(--color-error-700)",
        },

        warning: {
          DEFAULT: "var(--warning)",
          50: "var(--color-warning-50)",
          100: "var(--color-warning-100)",
          500: "var(--color-warning-500)",
          600: "var(--color-warning-600)",
          700: "var(--color-warning-700)",
        },

        info: {
          DEFAULT: "var(--info)",
          50: "var(--color-info-50)",
          100: "var(--color-info-100)",
          500: "var(--color-info-500)",
          600: "var(--color-info-600)",
          700: "var(--color-info-700)",
        },
      },
      fontFamily: {
        title: "var(--font-funnel-display)",
        body: "var(--font-funnel-sans)",
        sans: "var(--font-awesome-serif)",
        "instrument-serif": "var(--font-instrument-serif)",
        "space-grotesk": "var(--font-space-grotesk)",
        "jetBrains-mono": "var(--font-jetBrains-mono)",
        "inter": "var(--font-inter)",
      },
    },
  },
  plugins: [],
};
