import {
  CalendarDays,
  House,
  ListChecks,
  Settings,
  type LucideIcon,
} from "lucide-react";

export interface AppRoute {
  path: string;
  /** i18n key suffix under `nav.` */
  key: string;
  icon: LucideIcon;
  /** Shown in the mobile bottom nav (others go under "More"). */
  main: boolean;
}

export const appRoutes: readonly AppRoute[] = [
  { path: "/", key: "dashboard", icon: House, main: true },
  { path: "/calendar", key: "calendar", icon: CalendarDays, main: true },
  { path: "/tasks", key: "tasks", icon: ListChecks, main: true },
  // Notes and Analytics pages were removed (2026-12-15): Quick note and "More numbers" are on Home.
  { path: "/settings", key: "settings", icon: Settings, main: false },
];
