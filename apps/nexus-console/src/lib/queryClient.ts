import { QueryClient } from "@tanstack/react-query";

/**
 * Single shared TanStack Query client. Page-level hooks (Phase 5) will read
 * from nexus-api through this client; kept centralized so cache defaults
 * (staleness, retry policy) are consistent across every page.
 */
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
      staleTime: 10_000
    }
  }
});
