import {
  CalendarDays,
  ChartColumn,
  House,
  ListChecks,
  NotebookPen,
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
  // Moved off Home (2026-12-13, Home design A): the notes list and the charts have their own pages.
  { path: "/notes", key: "notes", icon: NotebookPen, main: false },
  { path: "/analytics", key: "analytics", icon: ChartColumn, main: false },
  { path: "/settings", key: "settings", icon: Settings, main: false },
];
