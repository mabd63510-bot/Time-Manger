import "@fontsource/inter/400.css";
import "@fontsource/inter/500.css";
import "@fontsource/inter/600.css";
import "@fontsource/noto-sans-hebrew/400.css";
import "@fontsource/noto-sans-hebrew/500.css";
import "@fontsource/noto-sans-hebrew/600.css";
import "@fontsource/noto-sans-arabic/400.css";
import "@fontsource/noto-sans-arabic/500.css";
import "@fontsource/noto-sans-arabic/600.css";
import "./styles.css";

import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router";
import { App } from "./App";
import { CategoriesProvider } from "./data/categories";
import { PreferencesProvider } from "./data/prefs";
import { RemindersProvider } from "./data/reminders";
import "./i18n";
import { applyCachedEventTheme } from "./lib/eventTheme";

// Before the first paint: the current event's color from the last visit (no blue flash on reload).
applyCachedEventTheme();

const root = document.getElementById("root");
if (!root) throw new Error("Missing #root");
createRoot(root).render(
  <StrictMode>
    <BrowserRouter>
      <PreferencesProvider>
        <CategoriesProvider>
          <RemindersProvider>
            <App />
          </RemindersProvider>
        </CategoriesProvider>
      </PreferencesProvider>
    </BrowserRouter>
  </StrictMode>,
);
