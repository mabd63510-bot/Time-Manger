import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  SegmentedControl,
  cn,
  focusRing,
} from "@time-manger/ui";
import { Ellipsis } from "lucide-react";
import { useTranslation } from "react-i18next";
import { NavLink, Outlet, useLocation } from "react-router";
import { locales, localeDir, setLocale, isLocale, type Locale } from "../i18n";
import { useFormat } from "../i18n/useFormat";
import { appRoutes } from "../routes";
import { Asta } from "./asta/Asta";
import { astaShown, isAndroidApp } from "../lib/phoneApp";
import { PhoneRestore } from "./PhoneRestore";
import { ReminderBell } from "./ReminderBell";
import { useEventTheme } from "./useEventTheme";

const linkBase = "flex items-center gap-3 rounded-md text-ink";

function LanguageSwitch() {
  const { t, i18n } = useTranslation();
  const current: Locale = isLocale(i18n.language) ? i18n.language : "en";
  return (
    <SegmentedControl<Locale>
      aria-label={t("common.language")}
      value={current}
      onChange={setLocale}
      options={locales.map((l) => ({
        value: l,
        label: t(`languages.short.${l}`),
        ariaLabel: t(`languages.name.${l}`),
        lang: l,
      }))}
    />
  );
}

export function Shell() {
  const { t, i18n } = useTranslation();
  useEventTheme();
  const fmt = useFormat();
  const { pathname } = useLocation();
  const current = appRoutes.find((r) => r.path === pathname) ?? appRoutes[0]!;
  const dir = localeDir(isLocale(i18n.language) ? i18n.language : "en");
  const mainRoutes = appRoutes.filter((r) => r.main);
  const moreRoutes = appRoutes.filter((r) => !r.main);
  const moreActive = moreRoutes.some((r) => r.path === pathname);

  return (
    <div className="tm-glass flex min-h-screen">
      <a
        href="#main"
        className={cn(
          "sr-only focus:not-sr-only focus:fixed focus:start-2 focus:top-2 focus:z-50",
          "focus:rounded-md focus:bg-accent focus:px-4 focus:py-2 focus:text-on-accent",
          focusRing,
        )}
      >
        {t("app.skip")}
      </a>

      {/* Desktop navigation rail (logical properties: flips in RTL). */}
      <nav
        aria-label={t("nav.main")}
        className="tm-glass-rail sticky top-3 m-3 me-0 hidden h-[calc(100vh-1.5rem)] w-60 shrink-0 flex-col gap-1 rounded-lg border border-subtle bg-surface p-3 shadow-soft md:flex"
      >
        <p className="px-3 py-3 text-lg font-semibold text-ink">{t("app.name")}</p>
        {appRoutes.map((r) => (
          <NavLink
            key={r.path}
            to={r.path}
            end={r.path === "/"}
            className={({ isActive }) =>
              cn(
                linkBase,
                "h-10 rounded-full px-4 text-sm",
                isActive ? "bg-accent font-semibold text-on-accent" : "hover:bg-accent-soft",
                focusRing,
              )
            }
          >
            <r.icon aria-hidden="true" className="size-5 shrink-0" />
            {t(`nav.${r.key}`)}
          </NavLink>
        ))}
      </nav>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="tm-app-header tm-glass-bar sticky top-0 z-20 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b border-subtle bg-canvas px-4 py-3 md:px-8">
          <div className="min-w-0">
            <h1 className="text-xl font-semibold text-ink md:text-2xl">{t(`nav.${current.key}`)}</h1>
            <p className="tm-app-date text-sm text-ink">{fmt.long(new Date())}</p>
          </div>
          <div className="flex items-center gap-3">
            <ReminderBell />
            <span className="tm-app-lang contents">
              <LanguageSwitch />
            </span>
          </div>
        </header>

        <main id="main" tabIndex={-1} className="tm-app-main tm-glass-scope flex-1 px-4 pt-4 pb-40 outline-none md:px-8 md:pb-28">
          <div key={pathname} className="tm-page-enter mx-auto w-full max-w-6xl">
            <Outlet />
          </div>
        </main>
      </div>

      {/* Mobile bottom navigation: 5 main items + More. */}
      <nav
        aria-label={t("nav.mainMobile")}
        className="tm-glass-nav fixed inset-x-0 bottom-0 z-30 flex h-16 border-t border-subtle bg-surface md:hidden"
      >
        {mainRoutes.map((r) => (
          <NavLink
            key={r.path}
            to={r.path}
            end={r.path === "/"}
            className={({ isActive }) =>
              cn(
                "flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 border-t-4 px-0.5 text-[0.7rem] text-ink",
                isActive ? "border-accent bg-accent-soft font-semibold" : "border-transparent",
                focusRing,
              )
            }
          >
            <r.icon aria-hidden="true" className="size-5" />
            <span className="tm-nav-label max-w-full truncate">{t(`nav.${r.key}`)}</span>
          </NavLink>
        ))}
        <DropdownMenu dir={dir}>
          <DropdownMenuTrigger
            className={cn(
              "flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 border-t-4 px-0.5 text-[0.7rem] text-ink",
              moreActive ? "border-accent bg-accent-soft font-semibold" : "border-transparent",
              focusRing,
            )}
          >
            <Ellipsis aria-hidden="true" className="size-5" />
            <span className="tm-nav-label">{t("nav.more")}</span>
          </DropdownMenuTrigger>
          <DropdownMenuContent side="top" align="end" sideOffset={8}>
              {moreRoutes.map((r) => (
                <DropdownMenuItem key={r.path} asChild>
                  <NavLink
                    to={r.path}
                    className={cn(
                      linkBase,
                      "h-11 px-3 text-sm data-[highlighted]:bg-accent-soft",
                      pathname === r.path && "font-semibold",
                      focusRing,
                    )}
                  >
                    <r.icon aria-hidden="true" className="size-5" />
                    {t(`nav.${r.key}`)}
                  </NavLink>
                </DropdownMenuItem>
              ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </nav>

      {/* ASTA is on hold in the Android app (lib/phoneApp). */}
      {astaShown() ? <Asta /> : null}
      {/* Android app: reopen the last screen after Android killed the app in the background (lib/lastScreen). */}
      {isAndroidApp() ? <PhoneRestore /> : null}
    </div>
  );
}
