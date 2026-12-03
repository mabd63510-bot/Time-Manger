import {
  CalendarDays,
  ChartColumn,
  FileText,
  Inbox,
  LayoutDashboard,
  ListChecks,
  Brain,
  Plug,
  Settings,
  StickyNote,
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
  { path: "/", key: "dashboard", icon: LayoutDashboard, main: true },
  { path: "/calendar", key: "calendar", icon: CalendarDays, main: true },
  { path: "/tasks", key: "tasks", icon: ListChecks, main: true },
  { path: "/inbox", key: "inbox", icon: Inbox, main: true },
  { path: "/notes", key: "notes", icon: StickyNote, main: true },
  { path: "/documents", key: "documents", icon: FileText, main: false },
  { path: "/integrations", key: "integrations", icon: Plug, main: false },
  { path: "/analytics", key: "analytics", icon: ChartColumn, main: false },
  { path: "/memory", key: "memory", icon: Brain, main: false },
  { path: "/settings", key: "settings", icon: Settings, main: false },
];
