/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        nexus: {
          bg: "#05070a",
          surface: "#0b1016",
          surfaceRaised: "#111823",
          border: "#1c2733",
          textPrimary: "#e6edf3",
          textMuted: "#8b98a5",
          cyan: "#22d3ee",
          gold: "#d4af37"
        },
        severity: {
          info: "#5b8cff",
          low: "#22d3ee",
          medium: "#d4af37",
          high: "#f59e0b",
          critical: "#ef4444"
        }
      }
    }
  },
  plugins: []
};
