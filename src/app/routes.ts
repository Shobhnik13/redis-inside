export const ROUTES = ["dashboard", "keys", "cli"] as const;

export type AppRoute = (typeof ROUTES)[number];

export const ROUTE_LABELS: Record<AppRoute, string> = {
  dashboard: "Dashboard",
  keys: "Keys",
  cli: "CLI",
};
