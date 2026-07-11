import { NavLink, Outlet } from "react-router-dom";

const NAV_ITEMS = [
  { to: "/", label: "Overview" },
  { to: "/events", label: "Live Events" },
  { to: "/risks", label: "Risks" },
  { to: "/incidents", label: "Incidents" },
  { to: "/decisions", label: "Decisions" },
  { to: "/trust", label: "Trust & Explainability" },
  { to: "/systems", label: "Systems" },
  { to: "/simulator", label: "Simulator" }
];

/**
 * Application shell: left navigation + routed page content. Individual
 * pages are built out in Phase 5; this shell establishes the navigation
 * contract (routes + labels) all of them will render into.
 */
export function Shell() {
  return (
    <div className="flex min-h-screen bg-nexus-bg text-nexus-textPrimary">
      <aside className="w-60 shrink-0 border-r border-nexus-border bg-nexus-surface px-4 py-6">
        <div className="mb-8 px-2">
          <p className="text-sm font-semibold tracking-wide text-nexus-cyan">DENARIXX</p>
          <p className="text-lg font-bold">NEXUS</p>
        </div>
        <nav className="flex flex-col gap-1">
          {NAV_ITEMS.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === "/"}
              className={({ isActive }) =>
                `rounded-md px-3 py-2 text-sm transition-colors ${
                  isActive
                    ? "bg-nexus-surfaceRaised text-nexus-cyan"
                    : "text-nexus-textMuted hover:bg-nexus-surfaceRaised hover:text-nexus-textPrimary"
                }`
              }
            >
              {item.label}
            </NavLink>
          ))}
        </nav>
      </aside>
      <main className="flex-1 overflow-y-auto p-8">
        <Outlet />
      </main>
    </div>
  );
}
