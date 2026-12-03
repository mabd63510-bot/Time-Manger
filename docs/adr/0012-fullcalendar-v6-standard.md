# ADR-0012: Use FullCalendar v6 Standard packages for the calendar

- **Status:** Proposed
- **Date:** 2026-12-03
- **Deciders:** Project owner, ASTA Studio

## Context
R-030 to R-033 need day, week and month views, hourly slots and drag-and-drop, with RTL support
(R-067). The 2026-12 tooling review found FullCalendar v7 (7.1.5, MIT) moves views inside
`@fullcalendar/react` and needs `temporal-polyfill`; its RTL behavior and subpath imports are
unverified. v6 (6.1.22, 2026-10-16) is still patched, MIT for the Standard packages, and has
documented RTL support. Premium packages are commercial or AGPLv3.

## Decision
Use FullCalendar **6.1.22** Standard packages only: `@fullcalendar/core`, `react`, `daygrid`,
`timegrid`, `interaction`, `list`. Never install premium packages (`*scheduler*`, `resource*`,
`timeline`, `scrollgrid`, `adaptive`, `premium-common`).

## Consequences
Stable, RTL-capable calendar now. A migration to v7 is a later, isolated task once v7 RTL is
verified; keep FullCalendar usage wrapped in our own calendar component to limit the change.
