import type { ReactNode } from "react";
import { Navigate, useLocation } from "react-router";
import { isFirstRun, loadState } from "../lib/onboarding";

/** Sends a browser with no saved onboarding state to the setup wizard; skipped or finished runs are never redirected. */
export function FirstRunGate({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  if (pathname !== "/onboarding" && isFirstRun(loadState())) return <Navigate to="/onboarding" replace />;
  return children;
}
