import { api, type CategoryOut } from "@time-manger/contracts";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { onDataChanged } from "./events";

interface CategoriesValue {
  categories: CategoryOut[];
  byId: Map<string, CategoryOut>;
  reload: () => void;
}

const CategoriesContext = createContext<CategoriesValue>({ categories: [], byId: new Map(), reload: () => undefined });

export function CategoriesProvider({ children }: { children: ReactNode }) {
  const [categories, setCategories] = useState<CategoryOut[]>([]);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let live = true;
    api.categories
      .list()
      .then((c) => live && setCategories(c))
      .catch(() => undefined); // the screens show their own errors; categories are optional decoration
    return () => {
      live = false;
    };
  }, [tick]);
  const reload = useCallback(() => setTick((n) => n + 1), []);
  // Refresh after the backend comes back (lib/backendRecovery) or data changed elsewhere.
  useEffect(() => onDataChanged(reload), [reload]);
  const value = useMemo(() => ({ categories, byId: new Map(categories.map((c) => [c.id, c])), reload }), [categories, reload]);
  return <CategoriesContext value={value}>{children}</CategoriesContext>;
}

// eslint-disable-next-line react-refresh/only-export-components -- hook lives next to its provider
export function useCategories(): CategoriesValue {
  return useContext(CategoriesContext);
}
