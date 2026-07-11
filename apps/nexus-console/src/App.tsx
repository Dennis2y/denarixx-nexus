import { QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider, createBrowserRouter } from "react-router-dom";
import { queryClient } from "./lib/queryClient.js";
import { Shell } from "./routes/Shell.js";
import { Placeholder } from "./routes/Placeholder.js";

const router = createBrowserRouter([
  {
    path: "/",
    element: <Shell />,
    children: [
      { index: true, element: <Placeholder title="Overview" phase="Phase 5" /> },
      { path: "events", element: <Placeholder title="Live Events" phase="Phase 5" /> },
      { path: "risks", element: <Placeholder title="Risks" phase="Phase 5" /> },
      { path: "incidents", element: <Placeholder title="Incidents" phase="Phase 5" /> },
      { path: "decisions", element: <Placeholder title="Decisions" phase="Phase 5" /> },
      { path: "trust", element: <Placeholder title="Trust & Explainability" phase="Phase 5" /> },
      { path: "systems", element: <Placeholder title="Systems" phase="Phase 5" /> },
      { path: "simulator", element: <Placeholder title="Simulator" phase="Phase 6" /> }
    ]
  }
]);

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  );
}
