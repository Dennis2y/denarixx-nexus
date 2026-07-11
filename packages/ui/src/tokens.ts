/**
 * Denarixx NEXUS design tokens - dark operational intelligence theme.
 * Shared by nexus-console's Tailwind config so every page draws from the
 * same restrained palette instead of ad-hoc hex codes per component.
 */
export const nexusTheme = {
  color: {
    background: "#05070a",
    surface: "#0b1016",
    surfaceRaised: "#111823",
    border: "#1c2733",
    textPrimary: "#e6edf3",
    textMuted: "#8b98a5",
    accentCyan: "#22d3ee",
    accentGold: "#d4af37",
    severity: {
      info: "#5b8cff",
      low: "#22d3ee",
      medium: "#d4af37",
      high: "#f59e0b",
      critical: "#ef4444"
    }
  }
} as const;

export type NexusSeverityColor = keyof typeof nexusTheme.color.severity;
