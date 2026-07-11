interface PlaceholderProps {
  title: string;
  phase: string;
}

/**
 * Temporary page body used until Phase 5 wires real API data into each
 * page. Exists so routing/navigation can be verified end-to-end in Phase 1
 * without faking dashboard content ahead of the backend that will feed it.
 */
export function Placeholder({ title, phase }: PlaceholderProps) {
  return (
    <div className="rounded-lg border border-nexus-border bg-nexus-surface p-8">
      <h1 className="text-xl font-semibold text-nexus-textPrimary">{title}</h1>
      <p className="mt-2 text-sm text-nexus-textMuted">
        This page will be connected to live NEXUS API data in {phase}.
      </p>
    </div>
  );
}
