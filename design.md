# Unicis Platform — Architecture & Design Document

## Overview

Unicis Platform is an open-core, enterprise-ready **trust management and compliance platform** designed for startups and SMEs. It provides tools for managing compliance frameworks, security controls, privacy assessments, and risk management across multiple compliance standards (GDPR, ISO 27001, NIST, SOC 2, PCI DSS, etc.).

**Current Version:** 0.2.3
**Build Tool:** Next.js 16
**Database:** PostgreSQL
**ORM:** Prisma
**Authentication:** NextAuth.js
**License:** Apache 2.0

---

## UX/UI Design System — Direction B

This section documents the **Direction B** design language. All new and refactored components **must** follow these tokens, patterns, and responsiveness rules. Non-compliance is a blocking review issue.

### Design Philosophy

Direction B is a calm, professional visual language built for compliance and security professionals (CISO, DPO, Engineers, DevSecOps, HR, C-level). The core principles are:

- **Information density over decoration** — data is primary, chrome is secondary
- **Consistent spatial rhythm** — uniform padding, border radius, and type scale across every module
- **Dark mode as first-class** — every token has an explicit `dark:` counterpart
- **Legibility at small scale** — table headers at `text-[11px]` uppercase; body text at `text-[12px]`–`text-[13px]`
- **Mobile-first, always** — every new component must work on a 375 px viewport before it is considered complete
- **Accessibility as a requirement** — WCAG 2.1 AA compliance is mandatory, not optional

---

## Accessibility — WCAG 2.1 AA (Mandatory)

> All components must meet WCAG 2.1 AA. Accessibility failures are treated as bugs, not enhancements.

### Implemented Standards

#### Language declaration

`pages/_document.tsx` sets `<Html lang={locale ?? 'en'}>` using the locale from `getServerSideProps`. This satisfies WCAG 3.1.1 Language of Page.

#### Icon-only buttons

Every `<Button size="icon">` **must** have an `aria-label`. The icon SVG must have `aria-hidden="true"`. Use translated strings:

```tsx
<Button variant="outline" size="icon" aria-label={t('edit-task')}>
  <Pencil className="h-4 w-4" aria-hidden="true" />
</Button>
<Button variant="destructive" size="icon" aria-label={t('delete')}>
  <Trash2 className="h-4 w-4" aria-hidden="true" />
</Button>
```

For buttons that operate on a named item (courses, webhooks), include the item name for context:

```tsx
aria-label={`${t('edit')} ${item.name}`}
```

#### Form label associations

Every `<Label>` must be paired with a matching `htmlFor`/`id`:

```tsx
<Label htmlFor="field-id">{t('label')}</Label>
<Input id="field-id" ... />
```

For grouped checkboxes (e.g. event type selectors), use `<fieldset>` / `<legend>` — never a plain `<div>` / `<Label>`:

```tsx
<fieldset>
  <legend className="text-sm font-medium ...">
    {t('events-to-send')}
  </legend>
  <EventTypes ... />
</fieldset>
```

#### Form validation errors

When Formik (or any form library) renders an error, link it to the input with `aria-invalid` and `aria-describedby`:

```tsx
<Input
  id="name"
  aria-invalid={!!formik.errors.name}
  aria-describedby={formik.errors.name ? 'name-error' : undefined}
/>;
{
  formik.errors.name && (
    <p id="name-error" role="alert" className="text-xs text-destructive mt-1">
      {formik.errors.name}
    </p>
  );
}
```

#### Tab panels

Dashboard and module tab bars must use full ARIA tab pattern:

```tsx
<div role="tablist" aria-label={t('tab-group-label')}>
  <button
    role="tab"
    aria-selected={activeTab === 0}
    aria-controls="tabpanel-0"
    id="tab-0"
  >
    Tab Label
  </button>
</div>
<div
  id="tabpanel-0"
  role="tabpanel"
  aria-labelledby="tab-0"
  hidden={activeTab !== 0}
>
  ...
</div>
```

#### Charts

Every chart must be wrapped in a container with `role="img"` and a meaningful `aria-label`. The label must describe the chart content, not just its type. Always include `className="w-full h-full"` on the wrapper to preserve responsive sizing:

```tsx
<div
  role="img"
  aria-label={t('chart.risk-matrix-aria-label', {
    defaultValue: 'Risk matrix showing distribution of risks by likelihood and impact level'
  })}
  className="w-full h-full"
>
  <Bubble ... />
</div>
```

Applied to: `DashboardMatrixChart`, `DashboardPieChart`, `PieChart` (CSC), `RadarChart` (CSC), `TasksPieChart`, `RiskMatrixDashboardChart` (PIA).

> **Critical**: Do not add a wrapper `<div>` to charts without `className="w-full h-full"`. Chart.js uses responsive sizing from the parent container — a zero-height wrapper collapses the chart.

#### Mobile sidebar (Drawer)

The mobile drawer (`components/shared/shell/Drawer.tsx`) implements a full accessible dialog pattern:

```tsx
// Backdrop — clicks dismiss the drawer
<div
  className="fixed inset-0 bg-gray-600/80"
  aria-hidden="true"
  onClick={() => setSidebarOpen(false)}
/>

// Panel — ARIA dialog
<div
  ref={drawerPanelRef}
  role="dialog"
  aria-modal="true"
  aria-label={t('navigation')}
  onKeyDown={handleTabKey}  // focus trap
>
```

`useEffect` moves focus to the close button on open. `useEffect` listens for `Escape` to close. `onKeyDown` cycles Tab/Shift+Tab within the panel.

#### External links

External links (navigation items with `target="_blank"`) must announce this to screen reader users via a visually hidden span:

```tsx
{
  newTab && (
    <>
      <ArrowTopRightOnSquareIcon aria-hidden="true" />
      <span className="sr-only">(opens in new tab)</span>
    </>
  );
}
```

#### Interactive cards (domain health, KPI)

Clickable card components (`<button>`) that switch context must carry an explicit `aria-label` describing the action, plus `aria-pressed` to communicate current state:

```tsx
<button
  aria-label={t('domain-health.switch-tab-cybersecurity', { defaultValue: 'Switch to Cybersecurity tab' })}
  aria-pressed={active}
  onClick={onClick}
>
```

#### Color contrast

Use `text-slate-500 dark:text-slate-400` for **all content text** (labels, sub-lines, data values). `text-slate-400` alone (#94a3b8) fails the 4.5:1 minimum on white backgrounds and must not be used for text that carries meaning.

| Token            | Ratio on white | Use                                        |
| ---------------- | -------------- | ------------------------------------------ |
| `text-slate-900` | ~19:1          | Primary body text                          |
| `text-slate-700` | ~8:1           | Secondary body text                        |
| `text-slate-500` | ~4.6:1         | Labels, sub-text, meta ✅                  |
| `text-slate-400` | ~2.85:1        | Decorative/placeholder only ❌ for content |

#### Minimum text size

Do not use `text-[10px]` for text that conveys information. Minimum is `text-[11px]`. The 10px size is reserved for badge numerals inside fixed-size pills only.

#### Notification bell

`NotificationBell` uses a dynamic `aria-label` that includes the unread count:

```tsx
aria-label={unreadCount > 0
  ? t('notifications.title-unread', { count: unreadCount })
  : t('notifications.title')}
```

The numeric badge span carries `aria-hidden="true"` since the count is already in the button label.

---

## Responsive Design — MANDATORY

> **Responsiveness is not optional.** Every component, page, and modal must be tested at 375 px (mobile), 768 px (tablet), and 1280 px (desktop) before being merged. Layouts that break, overflow, or wrap uncontrollably at any of these widths are bugs.

### Breakpoints

Tailwind CSS breakpoints used across the platform:

| Breakpoint  | Token       | Min-width | Typical device                |
| ----------- | ----------- | --------- | ----------------------------- |
| Mobile      | _(default)_ | 0 px      | iPhone SE, Android compact    |
| Small       | `sm:`       | 640 px    | Landscape phone, small tablet |
| Medium      | `md:`       | 768 px    | iPad portrait                 |
| Large       | `lg:`       | 1024 px   | iPad landscape, small laptop  |
| Extra Large | `xl:`       | 1280 px   | Desktop                       |

**Design at mobile first, add breakpoints upward. Never design desktop-first and bolt on mobile later.**

---

### Shell & Navigation

#### AppShell

- Sidebar is **always hidden on mobile / tablet** and revealed as a drawer via `lg:hidden` hamburger
- Main content area has `lg:pl-64` offset (sidebar width) and falls to full width below `lg:`
- Content padding: `px-4 sm:px-6 lg:px-6`

#### Header

The header is a fixed-height `h-12` sticky bar. It is split into two zones:

```tsx
<div className="sticky top-0 z-40 flex h-12 shrink-0 items-center ... gap-x-3">
  {/* LEFT ZONE — flex-1 min-w-0: fills available space, title truncates */}
  <div className="flex items-center gap-x-2.5 flex-1 min-w-0">
    <button className="... lg:hidden flex-shrink-0">  {/* hamburger */}
    <span className="truncate text-[14px] font-medium ...">  {/* module title */}
  </div>

  {/* RIGHT ZONE — flex-shrink-0: always fully visible */}
  <div className="flex items-center gap-x-3 flex-shrink-0">
    <GlobalSearch />
    <NotificationBell />
    <AccountDropdown />   {/* mobile: icon only; sm+: name + chevron */}
  </div>
</div>
```

**Rules:**

- The title MUST use `truncate` — never allow it to wrap to a second line
- The right zone MUST use `flex-shrink-0` so controls are always reachable
- `AccountDropdown` shows only a `UserCircleIcon` on mobile (`< sm`), full name on `sm+`
- Module title strings are mapped per-route in `useModuleTitle()`. Long names (e.g. "Cybersecurity Management System") truncate gracefully

#### Team Sidebar Order (`TeamNavigation.tsx`)

Top-to-bottom, each module item is conditionally rendered behind its own `canAccess(...)` check (so the sidebar naturally shrinks for teams without a given module/plan):

1. Dashboard
2. All Tasks (overdue badge)
3. Asset Management (Ultimate plan + `asset_dashboard` permission — see Asset Management module notes; **note:** this sidebar item only checks plan/permission, not live Fleet connection — the connection prompt lives on the Asset Management page itself)
4. RPA → TIA → PIA → CSC (open-controls badge) → IAP → Risk Management (open-risks badge) → Incident Management (open-incidents badge; Premium and Ultimate plan + `incident` permission)
5. _divider_
6. REST API Docs (`/api-docs`, internal route, opens in a new tab) → Documentation → Knowledge Base → Feedback → Support (all external links)
7. Settings (pinned to the sidebar footer, outside this list)

Keep new module nav items inside the numbered groups above (modules before the divider, links after) rather than appending to the end — placement communicates whether something is a first-party module or an external resource.

---

### Grids & Layouts

#### Module dashboard main layout

```tsx
<div className="flex flex-col lg:flex-row gap-3">
  <PrimaryPanel /> {/* flex-1 */}
  <SidePanel /> {/* lg:w-[280px] flex-shrink-0 */}
</div>
```

#### KPI row

```tsx
<div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
```

#### IAP course grid

```tsx
<div className="grid gap-4 grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
```

#### Task detail panels

```tsx
<div className="grid grid-cols-1 lg:grid-cols-[1fr_280px] gap-4">
```

**Rule:** Never use a fixed column count without responsive fallback. Always start with `grid-cols-1` and add larger breakpoints.

---

### Module Toolbars

Every module toolbar (heading + filter controls + Create button) must use:

```tsx
<div className="flex items-center justify-between gap-2 mb-4 flex-wrap">
  <div className="flex items-center gap-2">
    <h1 className="text-[15px] font-semibold ...">{t('module-name')}</h1>
    <span className="... rounded-full">{count}</span>
  </div>
  <div className="flex items-center gap-2 flex-wrap">
    {/* filters, create button */}
  </div>
</div>
```

**Rule:** `flex-wrap` is **mandatory** on both the outer container and the controls group. Without it, buttons overflow off-screen on narrow viewports.

Applied to: RPA, TIA, PIA, RM, IAP, All Tasks, IAP Admin.

---

### Tables

All module tables require a horizontal scroll wrapper. Narrow screens must scroll the table, not reflow it:

```tsx
{
  /* Card wrapper */
}
<div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl overflow-hidden">
  {/* Scroll container */}
  <div className="overflow-x-auto">
    <table className="w-full min-w-full ...">...</table>
  </div>
</div>;
```

**Rule:** `overflow-x-auto` is **mandatory** on every table wrapper. Tables must never force the page to scroll horizontally.

Applied to: All Tasks (`TaskListView`), RPA (`RpaTable`), TIA (`TiaTable`), PIA (`RisksTable`), RM (`RisksTable`), CSC (`StatusesTable`), dashboard Task Matrix.

**Exception: public Compliance Portal controls table** (`components/compliance-portal/PortalPage.tsx`). It has only three short columns (Code | Control | Status), so it reflows instead of scrolling: `table-fixed` with a `<colgroup>` (widths on `<col>`, not on `th`, because the header is `sr-only` on phones): Code `w-20 sm:w-28`, Status `w-9 sm:w-24`, code text `text-[11px] sm:text-[12px]`, long values `break-words`. The header row is `sr-only` below `sm`.

---

### Dialogs & Modals

#### Base `DialogContent` — global defaults in `components/shadcn/ui/dialog.tsx`

```tsx
// Base class (all dialogs inherit this)
className =
  '... w-full max-w-[calc(100vw-2rem)] sm:max-w-lg ... p-4 sm:p-6 rounded-lg overflow-x-hidden';
```

Key properties:

- `max-w-[calc(100vw-2rem)]` — leaves 1 rem margin on each side on mobile; no edge-to-edge dialogs
- `p-4 sm:p-6` — compact padding on mobile, full padding on desktop
- `rounded-lg` — always visible corners (no `sm:rounded-lg`)
- `overflow-x-hidden` — internal content (e.g. stepper) cannot break dialog bounds

#### Per-dialog overrides — Sticky-footer pattern (mandatory)

Multi-step dialogs (RPA, TIA, PIA, RM) must use a **flex sticky-footer layout**:

```tsx
{
  /* DialogContent — flex column, content scrolls, footer always pinned */
}
<DialogContent className="max-w-[95vw] sm:max-w-2xl max-h-[90vh] flex flex-col overflow-hidden p-4 sm:p-6">
  <DialogHeader>...</DialogHeader>

  {/* Scrollable body — expands to fill space, overflows internally */}
  <div className="w-full flex-1 min-h-0 overflow-y-auto">
    {/* step content */}
  </div>

  {/* Footer — always pinned at the bottom */}
  <DialogFooter className="flex flex-wrap justify-end gap-2">
    <DialogClose asChild>
      <Button variant="outline">{t('close')}</Button>
    </DialogClose>
    {currentStep > 0 && (
      <Button variant="outline" onClick={back}>
        {t('back')}
      </Button>
    )}
    <Button onClick={next}>
      {currentStep < maxStep ? t('next') : t('save')}
    </Button>
  </DialogFooter>
</DialogContent>;
```

> **Critical:** Do NOT put `overflow-y-auto` directly on the `DialogContent` grid/flex container. Doing so places the `DialogFooter` inside the scroll area — it scrolls out of view as soon as the content grows. The correct pattern is `overflow-hidden` on the container and `flex-1 min-h-0 overflow-y-auto` on the inner content div only.

Key properties:

- `flex flex-col` — overrides the shadcn base `grid` with a vertical flex column
- `overflow-hidden` — the container clips; children manage their own overflow
- `flex-1 min-h-0` on the body div — expands to fill remaining space; `min-h-0` is required to allow a flex child to shrink below its natural content height
- `overflow-y-auto` on the body div — only the step content scrolls, never the footer

#### `DialogFooter`

```tsx
<DialogFooter className="flex flex-wrap justify-end gap-2">
```

Shadcn's base `DialogFooter` stacks buttons vertically on mobile (`flex-col-reverse`) and lays them out horizontally on `sm+`. The `gap-2` replaces the legacy `space-x-2`.

**Rules:**

- Never use fixed-width dialogs without `max-w-[95vw]` or the base class
- Never pass `p-6` without the `sm:` prefix — use `p-4 sm:p-6`
- Never use `space-x-2` in a `DialogFooter` — use `gap-2`
- Never put `overflow-y-auto` on `DialogContent` directly — use the sticky-footer flex pattern above

---

### Stepper (Multi-Step Forms)

The `Stepper` component (`components/shadcn/ui/stepper.tsx`) renders a two-tier responsive layout:

#### Mobile `(< sm)` — compact progress bar

```
┌─────────────────────────────────────────┐
│ Data processing                   2 / 5 │
│ ████████████░░░░░░░░░░░░░░░░░░░░░░░░░░ │
└─────────────────────────────────────────┘
```

- Current step name (left) + "N / M" counter (right)
- Blue progress bar fills proportionally
- Fits in **any** dialog width, even 300 px

#### Desktop `(sm+)` — full dot stepper

```
● ──── ○ ──── ○ ──── ○ ──── ○
Data  Conf. Avail. Trans. Result
proc.  & Int.
```

- Dots + connector lines + labels below each dot
- Labels use `break-words whitespace-normal [overflow-wrap:anywhere]`

**Rule:** Never add a fixed-width stepper that forces a multi-column horizontal layout without the `hidden sm:flex` guard. The mobile tier is mandatory.

---

### CSC Section Rail

`SectionRail` (`components/interfaces/csc/SectionRail.tsx`) is a 210 px sidebar showing per-section compliance progress within the CSC controls panel.

**Rule:** It MUST be hidden on mobile/tablet and visible only on `lg+`:

```tsx
<aside className="hidden lg:flex lg:w-[210px] flex-shrink-0 border-l ... flex-col overflow-hidden">
```

On mobile the user accesses section filtering via the `SectionFilter` dropdown in the CSC toolbar instead.

---

### Filter Toolbars (CSC)

The CSC filter toolbar contains 4 controls: `SectionFilter`, `StatusFilter`, `PerPageSelector`, SoA export button.

**Rule:** Must use `flex-wrap` so controls drop to a second row on narrow screens:

```tsx
<div className="flex flex-wrap justify-end gap-1">
  <SectionFilter ... />
  <StatusFilter ... />
  <PerPageSelector ... />
  <button>SoA Export</button>
</div>
```

---

### Framework Filter Chips

Any row of filter chips (CSC framework tabs on the dashboard, CscTabs) must use `flex-wrap`:

```tsx
<div className="flex items-center gap-2 mb-3 flex-wrap">
  {frameworks.map((iso) => (
    <button key={iso}>...</button>
  ))}
</div>
```

**Rule:** `flex-wrap` is mandatory on any chip/badge row that can contain a variable number of items.

---

### Tab Bars

```tsx
// Module tab containers
className =
  'flex gap-0.5 bg-slate-100 dark:bg-slate-800 rounded-lg p-[3px] mb-4 flex-wrap';
// Tab buttons
className =
  'px-3 py-[6px] text-[12px] font-medium rounded-md ... whitespace-nowrap';
```

**Rule:** The container uses `flex-wrap` so tabs fall to a second row on mobile. Tab text uses `whitespace-nowrap` so individual tab labels don't break mid-word.

For settings navigation tabs (many items), use `overflow-x-auto no-scrollbar` scroll pattern instead of wrapping.

---

### Action Banner + Utility Button Rows

Any row containing a status banner alongside a utility button (e.g. dashboard top bar):

```tsx
<div className="flex flex-wrap items-center gap-3 mb-3">
  <ActionRequiredBanner ... />
  <Button className="flex-shrink-0 ml-auto" ...>Export CSV</Button>
</div>
```

**Rule:** Use `flex-wrap` so the button falls below the banner on narrow screens rather than getting pushed off-screen.

---

### Responsive Checklist for New Components

Before submitting any new component or page, verify:

- [ ] **375 px mobile** — no horizontal overflow, no text wrapping in fixed-height containers
- [ ] **768 px tablet** — two-column layouts stack correctly, no truncated buttons
- [ ] **1280 px desktop** — full layout renders as designed
- [ ] Tables have `overflow-x-auto` wrapper
- [ ] Toolbars have `flex-wrap`
- [ ] Dialogs use `max-w-[95vw]` or the base dialog class (never fixed width without mobile fallback)
- [ ] Multi-step dialogs use `flex flex-col overflow-hidden` on `DialogContent` + `flex-1 min-h-0 overflow-y-auto` on body div — **`DialogFooter` must always be visible without scrolling**
- [ ] Task selection in dialogs uses `<TaskPicker>` (Combobox), not `<Select>`
- [ ] Tab rows use `flex-wrap` or `overflow-x-auto`
- [ ] No `h-*` (fixed height) on text containers that could receive translated strings of variable length
- [ ] Header title uses `truncate` (enforced globally — do not override)
- [ ] `SectionRail` or any always-on sidebar uses `hidden lg:flex` pattern
- [ ] All icon-only buttons have `aria-label`
- [ ] Chart wrappers have `role="img"` + `aria-label` + `className="w-full h-full"`
- [ ] Content text uses `text-slate-500 dark:text-slate-400` minimum (never `text-slate-400` alone for meaningful text)

### Translation Checklist for New Components

- [ ] Every `useTranslation` hook includes all namespaces the component's `t()` calls reference
- [ ] Every page's `serverSideTranslations` includes namespaces for all dialogs it can open (including dialogs from other modules)
- [ ] No `t('namespace:key')` call in a component that only has `useTranslation('common')`
- [ ] All new i18n keys are added to **all 7 locale files** (`en`, `fr`, `de`, `es`, `it`, `ja`, `pt`), not just `en`
- [ ] New keys that use `defaultValue` are still added to locale files (defaultValue is a fallback for development, not a substitute for proper translation)

---

## Analytics & Monitoring (Matomo and GlitchTip) — MANDATORY for every new feature

Every new module or feature must decide, before it is merged, what it measures (Matomo) and how its failures are seen (GlitchTip). Treat both like accessibility and translations: part of "done", not a follow-up.

### New-feature checklist

- [ ] **Matomo:** the milestones of the feature have events in `lib/matomo/events.ts` and are fired (see rules below). Page views of authenticated pages are tracked automatically by URL and need no code.
- [ ] **GlitchTip:** unexpected errors reach GlitchTip with a `module` tag (see below). New API wrappers and public routes do not swallow errors with only `console.error`.
- [ ] **Privacy:** public or token pages that carry secrets in the URL are not tracked by Matomo and their URLs are scrubbed before reaching GlitchTip (`lib/documentation/scrub.ts`).
- [ ] **Tests:** the taxonomy test (`__tests__/lib/matomo-events.spec.ts`) and the error-tracking test (`__tests__/lib/error-tracking.spec.ts`) still pass; add cases for new categories, modules or scrub rules.
- [ ] **Docs:** the module doc under `docs/` lists its events and its error-tracking tag (see `docs/policy-hub.md` and `docs/compliance-portal.md`).

### Matomo (analytics)

Files: `lib/matomo/events.ts` (taxonomy), `lib/matomo/server.ts` (`trackServerEvent`, for API routes), `lib/matomo/client.ts` (`trackEvent`, for browser code).

- **One Action per milestone, unique across the whole taxonomy.** Matomo Goals can match only one dimension, so every Action must be usable as "Action equals X". Category is for grouping only.
- **Add a Category per module** (`MatomoCategory`), then its events under a comment naming the module. Current modules include `Policy-Hub` and `Compliance-Portal`.
- **Name and value are enums, counts or buckets only.** Never titles, organisation names, comments, emails or any user-entered text.
- **Prefer server-side events** in the API route, right after the operation succeeded, so one event equals one real change. Call `trackServerEvent(...)` after the write, never before and never awaited.
- **Never let tracking fail a request.** Both helpers are fire-and-forget and swallow their own errors.
- **Do not track** anonymous third-party visitors (public Compliance Portal `/compliance/*`) or token pages (`/d/*`, `/api/public/documentation/*`). Matomo is for authenticated product usage.
- **What to track:** create, submit, approve, publish, export, share, enable/disable, configuration saved. Not every click.

### GlitchTip (error monitoring)

Files: `sentry.client.config.ts`, `sentry.server.config.ts`, `sentry.edge.config.ts`, `instrumentation.ts`, `lib/error-tracking.ts`, `lib/documentation/scrub.ts`. GlitchTip is reached through `@sentry/nextjs`; the environment tag is `NEXT_PUBLIC_APP_ENV`.

- **Tag errors with the module:** call `captureModuleError('<module>', error)` or wrap an async function with `withErrorTracking('<module>', fn)` from `lib/error-tracking.ts`. Add the new module name to the `TrackedModule` type.
- **Report unexpected errors only.** Expected outcomes (400 validation, 401, 403, 404, 429) are not reported. The shared `sendDocError` already follows this: it reports only the final 500 path.
- **Never swallow.** A `catch` that only calls `console.error` hides the failure from GlitchTip. Report it, or rethrow it.
- **No user content in events.** Pass ids or enums in `extra`, never document text, names or emails.
- **Scrub secrets from URLs.** Anything that carries a bearer token or an unguessable link in the path must be added to `TOKEN_PATHS` in `lib/documentation/scrub.ts` (today: `/d/*`, share-file links and the public portal slug `/compliance/[slug]`). `beforeSend`, `beforeSendTransaction` and breadcrumbs all use it.
- **Structured logs:** all three Sentry configs set `enableLogs` from the `GLITCHTIP_ENABLE_LOGS` environment variable (`lib/glitchtip-logs.ts`), and GlitchTip shows them under _Logs_. Logs are on unless it is `false`, `0`, `off` or `no`. Set it in `.env` or in the CapRover app environment variables. Server and edge read it at runtime; the browser bundle gets it at build time through `next.config.js`, so set it before a build (the `Dockerfile` passes it as a build argument). The GlitchTip server has its own switch, `GLITCHTIP_ENABLE_LOGS=False`, which drops logs on ingest. Server `console.warn` and `console.error` are forwarded as logs. For a milestone call `logModuleEvent('<module>', 'Message', { ...ids and enums })` from `lib/error-tracking.ts`; `captureModuleError` writes a log as well. Log messages and attributes pass through `scrubSentryLog`, so the same no-user-content and URL-scrubbing rules apply. Logs are not a substitute for events: use `captureModuleError` for failures.
- **Known gap:** `instrumentation.ts` has no `onRequestError` hook, so errors thrown while rendering a page or in a route that does not use the helpers are not reported automatically. Wrap new server-side data loaders with `withErrorTracking`.

---

## Module Integration (filters, tabs, lists) — MANDATORY for every new module

A module is not done until it appears everywhere the other modules appear. PLM shipped with task badges but was missing from the "Filter by module" option, task exports and global search badges. Go through every row below and either add the module or note in the module doc under `docs/` why it does not apply.

Two kinds of module membership exist, and both must be handled:

- **Property modules** store data on the task (`taskModuleKeys` in `lib/properties/module-keys.ts`).
- **Relation modules** store it elsewhere. PLM (`plm`) means "at least one document is linked to the task"; it is **not** in `taskModuleKeys`, so anything that only iterates that list skips it. Use `lib/tasks/moduleFilter.ts` and `useDocumentationCounts()`.

| Surface                               | Where                                                                                                                                                        |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Module key and selectors              | `lib/properties/module-keys.ts`, `lib/properties/selectors.ts`                                                                                               |
| RBAC resource and plan gating         | `lib/permissions.ts`                                                                                                                                         |
| Sidebar entry                         | `components/shared/shell/TeamNavigation.tsx`                                                                                                                 |
| Header title and record count         | `useModuleTitle()` in `components/shared/shell/Header.tsx`                                                                                                   |
| Tasks "Filter by module"              | `components/interfaces/Task/TaskFilters.tsx`, `lib/tasks/moduleFilter.ts`                                                                                    |
| Task list and Kanban badges           | `components/shared/ModuleBadge.tsx`, `TaskListView.tsx`, `TaskKanbanBoard.tsx`                                                                               |
| Task exports ("Modules" column)       | `lib/tasks/exportTasks.ts` (`MODULE_LABELS`, `getModulesLabel`)                                                                                              |
| Task detail tabs, panel and audit log | `taskNavigations` in `lib/tasks.ts`, `TaskTab.tsx`, `pages/teams/[slug]/tasks/[taskNumber]/index.tsx`. PLM instead uses "Linked Documents" under Attachments |
| Global search                         | `components/shared/shell/GlobalSearch.tsx`: module entry, access rule, task badge, colour, icon, search index                                                |
| Dashboard                             | `MODULE_ROWS` in `pages/teams/[slug]/dashboard.tsx`, `DomainHealthRow.tsx`, `KpiRow.tsx` where it has a headline figure                                      |
| Translations                          | All 7 locales, and the namespace in `serverSideTranslations` of every page that shows the module                                                             |
| REST API and MCP                      | `openapi/openapi.yaml`, `src/mcp-server/src/tools/`                                                                                                          |
| Analytics and monitoring              | See "Analytics & Monitoring" above                                                                                                                           |
| Docs                                  | Module doc under `docs/`, the Module Badge table and "Module-by-Module Design Notes" below                                                                   |

Rules:

- Hide the module's filter option, badge, tab and search entry from users without `canAccess(<resource>, ['read'])`.
- A new filter, tab, export or list that is grouped by module must include **every** module in the table of "Module Badge", including relation modules.
- Add a test case for the new module to each helper it extends (for example `__tests__/lib/tasks/module-filter.spec.ts`, `__tests__/components/shared/GlobalSearch.spec.tsx`).

---

## Core Design Tokens

### Card / Panel Container

All module surfaces (tables, charts, stat panels) use the same card shell:

```tsx
className =
  'bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl overflow-hidden';
```

For tables that also need `overflow-x-auto`, compose them:

```tsx
<div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl overflow-hidden">
  <div className="overflow-x-auto">
    <table ...>
```

### Panel Header (section titles inside a card)

```tsx
className =
  'px-4 py-2.5 border-b border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900';
// Label inside:
className =
  'text-[12px] font-semibold text-slate-700 dark:text-slate-200 uppercase tracking-wide';
```

### Table Header Cells (`<th>`)

All module table header cells use a unified Direction B style:

```tsx
className =
  'px-1.5 py-1.5 text-left text-[11px] font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wide';
```

For tables with wider padding (e.g. All Tasks):

```tsx
className =
  'px-4 py-2 text-left text-[11px] font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wide';
```

### Table Body Rows

```tsx
// tbody divider
className = 'divide-y divide-slate-100 dark:divide-slate-700';
// hover state
className = 'hover:bg-slate-50 dark:hover:bg-slate-700/40 transition-colors';
```

### Tab Bar (pill switcher)

```tsx
// Container — flex-wrap mandatory
className =
  'flex gap-0.5 bg-slate-100 dark:bg-slate-800 rounded-lg p-[3px] flex-wrap';
// Active tab
className =
  'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 shadow-xs';
// Inactive tab
className =
  'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 bg-transparent border border-transparent';
```

### Module Badge (per-module color coding)

Self-contained, no DaisyUI dependency. Used in the All Tasks table and the dashboard Task Overview matrix.

| Module | Background      | Text              | Key                                |
| ------ | --------------- | ----------------- | ---------------------------------- |
| RPA    | `bg-red-600`    | `text-red-100`    | `rpa_procedure`                    |
| TIA    | `bg-blue-600`   | `text-blue-100`   | `tia_procedure`                    |
| PIA    | `bg-yellow-500` | `text-yellow-950` | `pia_risk`                         |
| RM     | `bg-green-600`  | `text-green-100`  | `rm_risk`                          |
| CSC    | `bg-slate-500`  | `text-slate-100`  | `csc_controls`                     |
| PLM    | `bg-sky-600`    | `text-sky-100`    | `plm` (tasks linked to a document) |
| INC    | `bg-orange-700` | `text-orange-100` | `incident_report`                  |

Base badge class:

```tsx
className =
  'inline-block whitespace-nowrap rounded px-2 py-[2px] text-[11px] font-medium leading-tight align-middle';
```

Component: `components/shared/ModuleBadge.tsx`

### Module Title + Record Count (sticky shell Header)

The module title and its record-count badge live in **one place only**: the sticky shell `Header` (`components/shared/shell/Header.tsx`), immediately left of the search button. Module dashboards do **not** render their own `<h1>` — this used to duplicate the title and cost a row of vertical space on every page; that heading bar was removed from RPA/TIA/PIA/RM/IAP/CSC so each module's content starts directly with its toolbar.

`Header`'s `useModuleTitle()` hook maps the current route to a `{ title, count }` pair and fetches whatever data each module needs to size its count (team tasks, IAP courses, enabled CSC frameworks):

```tsx
{
  title && (
    <span className="flex items-center gap-2 min-w-0">
      <span className="truncate text-[14px] font-medium text-slate-900 dark:text-slate-100 tracking-tight">
        {title}
      </span>
      {count > 0 && (
        <span className="flex-shrink-0 text-[11px] text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-slate-700 px-2 py-0.5 rounded-full">
          {count}
        </span>
      )}
    </span>
  );
}
```

Counts by route:

| Route               | Count meaning                                                                                                                                |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `/tasks`            | Total tasks in the team                                                                                                                      |
| `/rpa`              | Tasks with an `rpa_procedure`                                                                                                                |
| `/tia`              | Tasks with a `tia_procedure`                                                                                                                 |
| `/pia`              | Tasks with a `pia_risk`                                                                                                                      |
| `/risk-management`  | Tasks with an `rm_risk`                                                                                                                      |
| `/iap`              | Total courses (`useIap`)                                                                                                                     |
| `/csc`              | Controls in the currently selected framework tab only (`useCscIso` + `lib/csc/frameworks`), hidden on the cross-framework Mapping Matrix tab |
| Dashboard, Settings | No count                                                                                                                                     |

Sidebar nav badges (`NavigationItems.tsx`) use a third `neutral` variant (grey, `bg-slate-100 text-slate-500 dark:bg-slate-700 dark:text-slate-400`) for this same "total items" meaning on RPA/TIA/PIA/IAP nav items, distinct from the existing `red`/`amber` "needs attention" badges (overdue tasks, open risks, unmapped CSC controls) on Tasks/RM/CSC.

The active CSC framework tab is local UI state owned by `Dashboards.tsx`, which the Header can't otherwise see, so it's synced to the URL as `?framework=<iso>` (or `MATRIX_QUERY_VALUE` for the Mapping Matrix tab) via `router.replace(..., { shallow: true })` — the same pattern `CscPanel.tsx` already uses for its section/status/perPage filters. This also makes a specific framework tab deep-linkable/bookmarkable, and the Header's count updates live as the user switches tabs.

### Icon-Only Action Buttons (Table Actions)

All table action columns use icon-only buttons. Text buttons ("Edit", "Delete") are not used — they waste column space and are inconsistent.

```tsx
// Standard pair: edit + delete
<div className="flex items-center gap-2">
  <Button
    variant="outline"
    size="icon"
    onClick={() => editHandler(task)}
    aria-label={t('edit-task')}
  >
    <Pencil className="h-4 w-4" aria-hidden="true" />
  </Button>
  <Button
    variant="destructive"
    size="icon"
    onClick={() => deleteHandler(task)}
    aria-label={t('delete')}
  >
    <Trash2 className="h-4 w-4" aria-hidden="true" />
  </Button>
</div>
```

Applied to: `TaskListView`, `RpaTable`, `TiaTable`, `RisksTable` (PIA + RM), `Members`, `PendingInvitations`, `CoursesTable`, `Webhooks`.

---

## Public Compliance Portal

`/compliance/{slug}` follows Direction B on a public, unauthenticated shell (`PublicShell` with `wide`):

- **Header:** blue gradient hero card with the team name as `h1` and a small uppercase "Compliance Portal" label. No logo, because teams have none.
- **Navigation:** sticky pill row under the header (`min-h-[40px]` touch targets).
- **Framework tiles:** Unicis framework icons from `/images/frameworks/unicis-<name>.svg`, each with an assurance badge (Certified, Independently audited, Self-assessed, In progress, Expired).
- **Stat cards:** Controls, Policies, Sub-processors in the StatCard style.
- **Controls:** grouped by section, with search and a status filter, a legend explaining the three status icons, and a self-assessed scope note.
- **Language and theme:** language switcher (7 locales, `?lang=` wins over the browser language) and a System/Light/Dark theme switcher.
- **Footer:** "Powered by Unicis.Tech" linking to https://www.unicis.tech/.
- **Plan gating:** the portal and Policy Lifecycle Management are Premium and Ultimate features; see `docs/compliance-portal.md` and `docs/policy-hub.md`.

---

## Dashboard Architecture

**File:** `pages/teams/[slug]/dashboard.tsx`

### Layout (top → bottom)

1. **Top bar** — `ActionRequiredBanner` + Export CSV button (`flex flex-wrap items-center gap-3`)
2. **KPI strip** — `KpiRow` — 6-card grid (`grid-cols-2 sm:grid-cols-3 lg:grid-cols-6`)
3. **Task matrix + Needs Attention** — `flex flex-col lg:flex-row gap-3`
4. **Domain Health Row** — `DomainHealthRow` — 3 clickable cards above the tab switcher (+ a conditional 4th Asset Management card, see below)
5. **Tab switcher** — segmented pill control (`role="tablist"`, full ARIA)
6. **Tab panels** — Data Protection / Cybersecurity / Risk / Asset Management (`role="tabpanel"`, `aria-labelledby`) — the 4th tab only exists in the DOM at all when `useAssetModuleAccess(slug).isReady` is true

### KPI Row (`KpiRow.tsx`)

Six cards: Compliance score hero (col-span-2) + CSC gaps + Open tasks + Open risks + IAP completion.

**IAP card behaviour:**

- Shows `nonCompliantCount` ("X yet to complete") as sub-text
- Variant: `amber` if 1–49% complete with non-compliant members, `red` if below 50%, `green` if 100%
- Clicking navigates to `/teams/${slug}/iap/admin`

**CSC cards** are rendered by `CscKpiCards` → `CscKpiPair` sub-components that call `useISO` + `useCscStatuses` internally (safe — hooks only called when ISO is known).

### Domain Health Row (`DomainHealthRow.tsx`)

**Location:** `components/interfaces/TeamDashboard/DomainHealthRow.tsx`

Three equal-width side-by-side cards. Each is a `<button>` that switches the active dashboard tab. Each card shows:

- Status dot (red / amber / green / slate)
- Domain name (uppercase label)
- Primary metric (e.g. "67%" / "Transfers OK" / "3 high risks")
- Sub-line with detail (e.g. "2 gaps · ISO 27001")
- `ChevronRight` arrow on hover

```
┌──────────────────┐ ┌──────────────────┐ ┌──────────────────┐
│ ● DATA PROTECTION│ │ ● CYBERSECURITY  │ │ ● RISK MANAGEMENT│
│ Transfers OK     │ │ 67%              │ │ 2 high risks     │
│ 🔒 4 TIA · 12 RPA│ │ 🛡 2 gaps·ISO 27k│ │ ⚠ 1 Extreme · 1 M│
└──────────────────┘ └──────────────────┘ └──────────────────┘
```

**Status thresholds:**

| Domain          | Healthy                      | Warning           | Critical                          |
| --------------- | ---------------------------- | ----------------- | --------------------------------- |
| Data Protection | All TIA transfers authorized | —                 | Any `TransferMechanism !== 'yes'` |
| Cybersecurity   | Score ≥ 75%                  | 50–74%            | < 50%                             |
| Risk Management | No extreme/major risks       | Any major (60–79) | Any extreme (≥80)                 |

**ARIA:** Each card has `aria-label="Switch to [Domain] tab"` and `aria-pressed={active}`.

**Asset Management card (conditional 4th card).** Unlike the three cards above, this card has **no empty-state fallback** — it does not render at all unless every one of the following resolves true:

The read-readiness checks live in `hooks/fleets/useAssetModuleAccess.ts`, shared by this card, the dashboard's 4th tab and team navigation:

1. `canAccess('asset_dashboard', ['read'])` — permission gate
2. `useVerifyFleetAsses()` → `access.is_active && !access.is_expired` — an active, non-expired Fleet connection

If readiness fails (including "still loading"), the component returns `null`; connection prompts belong on the full Asset page. Authorized existing reads remain available after license loss. Paid writes, execution and credential issuance require verified Ultimate and the relevant server-side permission; neither billing state nor a plan environment flag authorizes them. See [LicenseGate documentation](docs/licensegate/README.md).

Once rendered, it behaves exactly like its siblings: clicking it switches the dashboard to tab 3 (Asset Management), via the same `onTabChange` callback. Metric is the total enrolled asset count (`useNodes(team.id, 'all')`); status/sub-line is driven by the **inactive asset count**, not the raw total — an endpoint that stopped reporting is a visibility gap, which is the actual compliance signal for this audience (ISO 27001 / NIS2 asset inventory completeness), not the headline number.

| Status            | Condition                                      |
| ----------------- | ---------------------------------------------- |
| `empty` (slate)   | 0 assets enrolled                              |
| `critical` (red)  | ≥1 asset not reporting (`is_active === false`) |
| `healthy` (green) | All enrolled assets active                     |

**Container:** `DomainHealthRow`'s wrapper is `flex flex-wrap` (not a fixed 3-up row) specifically to accommodate this optional 4th card without squeezing the other three when present.

### Needs Attention Panel

Shows up to 5 overdue tasks. Each row is a `<button>` with `aria-label="{title}, overdue {dueDate}"` that deep-links directly to `/teams/${slug}/tasks/${task.taskNumber}` (not the task list).

### Tab panels (full ARIA)

```tsx
// tablist
<div role="tablist" aria-label={t('dashboard.tab.aria-label')}>
  <button
    id="dashboard-tab-0"
    role="tab"
    aria-selected={activeTab === 0}
    aria-controls="dashboard-tabpanel-0"
  >

// tabpanel
<div
  id="dashboard-tabpanel-0"
  role="tabpanel"
  aria-labelledby="dashboard-tab-0"
  hidden={activeTab !== 0}
>
```

**Tab 3 (Asset Management) is conditional end-to-end**, not just hidden: both the tab _button_ and its `visibleTabs` array entry are omitted unless `useAssetModuleAccess(slug).isReady` is true — the same hook used by the Domain Health Row's Asset card. Content is `AssetManagementAnalysis` (`components/interfaces/TeamDashboard/AssetManagementAnalysis.tsx`): a Total Assets card + one card per platform (Windows/Linux/macOS), reusing `AssetCard` and the shared `lib/fleet/platformCounts.ts` helpers also used by the full Asset Management dashboard page, so the two surfaces can't disagree on counts.

---

## Translation Patterns

### Namespace Registration in Component Hooks

`useTranslation('common')` only resolves keys from `common.json`. Keys from module-specific namespaces (e.g. `tia:fields.DataExporter`) require that namespace to be registered in the hook. When a component uses the `namespace:key` prefix syntax but the hook only loads `'common'`, next-i18next silently strips the prefix and returns the bare key path as fallback text.

```tsx
// ❌ Wrong — hook only knows 'common'; prefix is stripped, raw key rendered
const { t } = useTranslation('common');
t('tia:fields.DataExporter'); // renders "fields.DataExporter"

// ✅ Correct
const { t } = useTranslation(['common', 'tia']);
t('tia:fields.DataExporter'); // renders "a) Data exporter"
```

**Rule:** Any component that calls `t('namespace:key')` **must** include that namespace in its `useTranslation` call.

| Component group               | Required hook                       |
| ----------------------------- | ----------------------------------- |
| TIA dialog + all 5 step files | `useTranslation(['common', 'tia'])` |
| PIA dialog + all 6 step files | `useTranslation(['common', 'pia'])` |
| RM dialog + step files        | `useTranslation(['common', 'rm'])`  |
| RPA dialog + step files       | `useTranslation(['common', 'rpa'])` |

### Page-Level Namespace Loading (`serverSideTranslations`)

When a page can open dialogs from a different module (e.g. the RPA creation flow triggers TIA and PIA dialogs), **all required namespaces must be listed** in `serverSideTranslations` — even if the page's own components don't use those namespaces directly.

```tsx
// pages/teams/[slug]/rpa.tsx — also loads tia + pia because RPA flow can launch both dialogs
await serverSideTranslations(locale, ['common', 'rpa', 'tia', 'pia']);
```

| Page                  | Required namespaces           |
| --------------------- | ----------------------------- |
| `rpa.tsx`             | `common`, `rpa`, `tia`, `pia` |
| `tia.tsx`             | `common`, `tia`               |
| `pia.tsx`             | `common`, `pia`               |
| `risk-management.tsx` | `common`, `rm`                |
| `dashboard.tsx`       | `common`                      |
| `tasks.tsx`           | `common`                      |

**Rule:** If a page renders a component tree that contains `t('namespace:key')` calls (even inside lazy-opened dialogs), that namespace must appear in `serverSideTranslations`. Missing it produces the same raw-key fallback as a missing hook namespace.

### Country Names

Country fields stored in the database use lowercase keys (e.g. `"united states"`, `"germany"`). **Always** pass through the translation function before displaying:

```tsx
// In tables and panels:
{
  value ? t(`country.${value}`) : '—';
}

// Examples in TiaTable.tsx and TiaPanel.tsx:
<span>
  {step.LawImporterCountry ? t(`country.${step.LawImporterCountry}`) : '—'}
</span>;
```

Applies to: `CountryDataExporter`, `CountryDataImporter`, `LawImporterCountry` in TIA procedures.

**Never** display raw stored keys. They are lowercase strings like `"united states"` — they will render uncapitalized without the translation layer.

---

## Webhooks — Last Delivery Status

**Files:** `lib/svix.ts`, `pages/api/teams/[slug]/webhooks/index.ts`, `components/webhook/Webhooks.tsx`

The webhook table includes a "Last delivery" column showing the most recent Svix delivery attempt.

**Architecture:**

- `getLastWebhookAttempt(appId, endpointId)` in `lib/svix.ts` calls `svix.messageAttempt.listByEndpoint(..., { limit: 1 })`
- `handleGET` in the webhooks API enriches each endpoint in parallel via `Promise.all`
- `Webhooks.tsx` renders `LastDeliveryCell` with `CheckCircle2` (success) / `Clock` (pending) / `XCircle` (failed + HTTP status code)

**Status codes (Svix `MessageStatus`):** 0 = Success, 1 = Pending, 2 = Fail, 3 = Sending

---

## TIA Risk Badge in Dashboard

`TeamAssessmentAnalysis` (`TeamAssessment.tsx`) shows a risk badge in the card header when transfers are at risk:

```tsx
{
  notPermitAuthorization > 0 ? (
    <span className="inline-flex items-center gap-1 text-[11px] font-semibold bg-red-100 dark:bg-red-950/40 text-red-700 dark:text-red-400 border border-red-200 dark:border-red-800/50 px-2 py-0.5 rounded-full">
      <AlertCircle size={10} aria-hidden />
      {notPermitAuthorization} {t('tia-at-risk', { defaultValue: 'at risk' })}
    </span>
  ) : totalNumberOfAssessment > 0 ? (
    <span className="text-[11px] font-medium text-green-600 dark:text-green-400">
      ✓ {t('tia-all-permitted', { defaultValue: 'All permitted' })}
    </span>
  ) : null;
}
```

---

## Shared Components

### `HeroStatCard` + `StatCard` (chart-adjacent total/breakdown pattern)

The canonical "donut/pie chart + total card + per-category mini-stat grid" layout (first built for the Tasks status chart, now also used by Asset Management). When adding a new chart-backed summary, reuse these — don't rebuild the hero card or stat tiles inline in the module:

- `HeroStatCard` (`components/shared/HeroStatCard.tsx`) — blue gradient "total" card: uppercase label, large bold number, icon badge on the right.
- `StatCard` (`components/shared/StatCard.tsx`) — small card: colored dot + label, value, and value as a % of the total you pass in.
- Pair with a chart card styled like `TasksPieChart.tsx`/`AssetPieChart.tsx`: fixed `xl:w-[420px]`, inner chart wrapper `h-[220px]`, plain uppercase label above the chart (not a Chart.js title plugin), legend `position: 'right'` with `boxWidth/boxHeight: 12` and `font.size: 11`.
- Reference implementations: `TeamTasksAnalysis.tsx`, `AssetAnalysis.tsx`, `AssetManagementAnalysis.tsx`.

### `ModuleEmptyState`

**Location:** `components/shared/ModuleEmptyState.tsx`

Displayed when a module has no records. Uses Shadcn `Button` (not DaisyUI):

```tsx
<ModuleEmptyState
  icon={ShieldIcon}
  title={t('empty-state.rpa.title')}
  description={t('empty-state.rpa.description')}
  regulatoryContext="GDPR Art. 30"
  ctaLabel={t('create')}
  onCta={() => setIsCreateOpen(true)}
  docsHref="https://www.unicis.tech/docs/..."
/>
```

### `ModuleBadge`

**Location:** `components/shared/ModuleBadge.tsx`

Renders a colored badge for a given module property key. No external dependencies:

```tsx
<ModuleBadge propName="rpa_procedure" />  // → red "RPA"
<ModuleBadge propName="csc_controls" />   // → slate "CSC"
```

### `AuditTimeline`

**Location:** `components/interfaces/Task/AuditTimeline.tsx`

Reusable audit log timeline used across all modules (RPA, TIA, PIA, CSC, RM). Accepts a generic `AuditLog[]` array.

### `TaskPicker`

**Location:** `components/shared/shadcn/TaskPicker.tsx`

Searchable task selector used as **step 0** in all multi-module create dialogs (RPA, TIA, PIA, RM). Built on the `Combobox` component (not `<Select>`).

```tsx
<TaskPicker
  control={taskForm.control}
  name="task"
  tasks={availableTasks} // pre-filtered by the caller (e.g. excludes tasks that already have an RPA)
/>
```

**Behaviour:**

- Options rendered as `#taskNumber taskTitle` so users can search by number or by name
- Selected label uses `truncate` — long task names never overflow the dialog width
- `PopoverContent` is a Radix portal overlay; it floats above the dialog and does **not** push the `DialogFooter` down

**Rules:**

- Never replace `TaskPicker` with a plain `<Select>` — task titles can be very long and lists can be hundreds of items deep; a non-searchable select is unusable
- The caller must filter out tasks that already have the relevant module data (e.g. `tasks.filter(t => !t.properties?.tia_procedure)`) before passing them in

### `StageTracker` / `Stepper`

**Location:** `components/shared/atlaskit/StageTracker.tsx` → `components/shadcn/ui/stepper.tsx`

Used in all multi-step dialogs. Responsive: compact bar on mobile, full dot stepper on `sm+`. See [Stepper section](#stepper-multi-step-forms) above.

### `DomainHealthRow`

**Location:** `components/interfaces/TeamDashboard/DomainHealthRow.tsx`

Three clickable domain health cards above the dashboard tab switcher. See [Domain Health Row](#domain-health-row-domainhealthrowtsx) above.

### `KpiRow`

**Location:** `components/interfaces/TeamDashboard/KpiRow.tsx`

Six KPI cards. Includes internal `CscKpiCards` and `IapKpiCard` sub-components that manage their own data fetching. See [KPI Row](#kpi-row-kpirowtsx) above.

---

## Module-by-Module Design Notes

### All Tasks (`TaskListView`)

**File:** `components/interfaces/Task/TaskListView.tsx`

- Card wrapper: Direction B standard with `overflow-hidden` + inner `overflow-x-auto`
- Header typography: `text-[11px] font-medium uppercase tracking-wide`
- Module badges (`ModuleBadge`) inline with task title in a `flex flex-wrap` container
- Toolbar: `flex-col lg:flex-row` outer + `flex flex-wrap` controls group
- Hover state on rows
- Action column: icon-only Edit + Delete buttons (`Pencil`, `Trash2`) with `aria-label`

### RPA (Record of Processing Activities)

**File:** `components/interfaces/rpa/`

- Card wrapper with `rounded-xl`
- `<th>` uniform Direction B typography
- Empty state via `ModuleEmptyState`
- Create button: Shadcn `<Button variant="default">`
- Dialog: `RpaProcedureDialog` — 6-step form, responsive Stepper, sticky-footer flex layout (`flex flex-col overflow-hidden` / `flex-1 min-h-0 overflow-y-auto`)
- Task selection: `<TaskPicker>` (Combobox with search) at step 0
- Table: `overflow-x-auto` wrapper
- Action column: icon-only Edit + Delete (`Pencil`, `Trash2`) with `aria-label`

### TIA (Transfer Impact Assessment)

**File:** `components/interfaces/tia/`

- Same card + table pattern as RPA
- **Data note:** Legal Analysis column shows `procedure[0].LawImporterCountry` wrapped in `t('country.${value}')` — raw stored keys are lowercase and must always go through translation
- Transfer permitted/not-permitted badge: still uses `DaisyBadge` (planned migration)
- Dialog: `TiaProcedureDialog` — 5-step, responsive Stepper, sticky-footer flex layout
- Task selection: `<TaskPicker>` at step 0
- **Namespace:** All step components use `useTranslation(['common', 'tia'])` — keys live in `tia.json`, not `common.json`
- Action column: icon-only Edit + Delete with `aria-label`

### PIA (Privacy Impact Assessment)

**File:** `components/interfaces/pia/`

- Three risk axes: confidentiality & integrity, availability, transparency & data minimization
- **Data note:** First column header uses `t('title')` (not `t('rpa')`)
- Dialog: `RiskAssessmentDialog` — up to 6 steps (incl. optional Corrective Measures), responsive Stepper, sticky-footer flex layout
- Task selection: `<TaskPicker>` at step 0
- **Namespace:** All step components use `useTranslation(['common', 'pia'])` — keys live in `pia.json`
- Action column: icon-only Edit + Delete with `aria-label`

### Cybersecurity Controls (CSC)

**File:** `components/interfaces/csc/`

- `CscPanel` renders: `CscChartsLayout` → filter toolbar → `[StatusesTable + SectionRail]`
- Card wrapper in `CscPanel` wraps both `StatusesTable` and `SectionRail` as a unified card
- `SectionRail`: **`hidden lg:flex`** — only shown on `lg+`; hidden on mobile/tablet
- Filter toolbar: **`flex flex-wrap justify-end gap-1`** — wraps on narrow screens
- `CscTabs`: **`flex-wrap`** on the tab container
- Framework chip row on dashboard: **`flex flex-wrap`**
- Dark mode tab fix: inactive tabs use `dark:hover:text-slate-200` (not `dark:text-slate-200`)
- Charts: `PieChart` and `RadarChart` each wrapped in `<div role="img" aria-label="..." className="w-full h-full">` — the `w-full h-full` is mandatory to preserve responsive sizing
- Table header cells: `px-3 py-2` with Direction B typography
- `StatusesTable` column: `flex-1 min-w-0 [&_th]:whitespace-normal! [&_td]:whitespace-normal!`
- Dialog: `StatusPromptDialog` (single-step, no stepper) — protected by base dialog class

### Risk Management (RM)

**File:** `components/interfaces/risk-management/`

- Full table rewrite: 14 columns in two-row grouped header
- Column groups: Task info | Raw Risk | Treatment | Target Risk | Current Risk
- Risk color cells use a static lookup table (not dynamic Tailwind class names which break JIT)
- Asset Owner resolved via `membersById.get(userId)` — Map lookup, **not** bracket access `[userId]`
- Dialog: `RmRiskDialog` — 2-step, responsive Stepper, sticky-footer flex layout
- Task selection: `<TaskPicker>` at step 0
- Action column: icon-only Edit + Delete with `aria-label`

### Interactive Awareness Training (IAP)

**File:** `components/interfaces/iap/`

- Completion summary banner: `flex flex-wrap` outer, `flex-1 min-w-[160px]` progress bar
- Stats row: `flex items-center gap-5 flex-shrink-0` (fits on 375 px with wrap fallback from outer)
- Course grid: `grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4`
- Admin: `CoursesTable` — 4 icon-only buttons per row (edit, delete, completion-results, status-results) each with `aria-label` including course name for context

### Asset Management (Fleet)

**Files:** `components/interfaces/AssetManagement/`, `pages/teams/[slug]/asset.tsx`, `pages/teams/[slug]/asset-management/`

Inventory of enrolled endpoints (laptops/servers/workstations), backed by the team's Fleet account/connection. New paid mutations, execution and credential issuance require **verified Ultimate** plus existing resource permissions. Authorized reads of existing inventory survive license loss and still require an authenticated Fleet connection.

**Readiness and mutation policy:**

1. Current session/team membership and the relevant resource/action RBAC apply independently of licensing.
2. `useAssetModuleAccess(slug)` combines `asset_dashboard.read` and the active/non-expired Fleet connection for dashboard/navigation visibility. The full page prompts for connection when needed.
3. Safe Asset metadata controls paid UI actions; server guards resolve the current verified local entitlement immediately before paid work. Billing objects and `ASSET_REQUIRED_PLAN` / `NEXT_PUBLIC_ASSET_REQUIRED_PLAN` cannot grant access. Existing reads and explicit security revocation remain available after loss.

Fleet session credentials use HttpOnly server cookies; browser helpers call the platform's allowlisted proxy. The proxy authenticates the team and classifies data reads, paid writes and execution before mock or upstream handling. Independent Fleet schedules/previously issued credentials and live deployment acceptance remain a separate operational boundary. See [current implementation scope](docs/licensegate/README.md).

**Page heading:** the Asset Management dashboard page (`asset.tsx`) and the Asset Details page (`assets/[nodeId]`) have **no in-page `<h1>`** — the module title comes entirely from the sticky header (`useModuleTitle()` in `Header.tsx`), which maps `/assets/{id}` → "Asset Details" and every other `/asset*` route → "Asset Management". Don't re-add a page-level heading; it would just duplicate the header.

**Sub-pages** (tabs via `AssetTab.tsx`, labels translated through the `fleet` namespace):

| Tab          | Route                                         | Purpose                                |
| ------------ | --------------------------------------------- | -------------------------------------- |
| Asset        | `/teams/{slug}/asset-management`              | Fleet node (device) list — `Nodes.tsx` |
| Tags         | `/teams/{slug}/asset-management/tags`         | Tag-based asset grouping               |
| Queries      | `/teams/{slug}/asset-management/queries`      | Saved osquery queries                  |
| Packs        | `/teams/{slug}/asset-management/packs`        | Query packs                            |
| Distributors | `/teams/{slug}/asset-management/distributors` | Distributed query tasks                |

**Asset list (`Nodes.tsx`) — Direction B conventions:**

- Status badge: `AssetStatusBadge` (`components/shared/AssetStatusBadge.tsx`) — `ub-green`/`ub-red` dot + pill, `role="status"`, mirrors `CscStatusBadge`. **Not** raw emoji — emoji status indicators don't carry a reliable accessible name and don't adapt to dark mode.
- Table header: `text-[11px] uppercase tracking-wide text-slate-500 dark:text-slate-400`, wrapped in a `rounded-xl border` container — same as every other module table.
- **Mobile (`< md`):** stacked cards, not a horizontally-scrolled 6-column table — a wide table is unreadable at the mandatory 375 px baseline.
- **Pagination:** client-side, 20 rows/page (`PAGE_SIZE` const) — the Fleet API has no native paging for this list endpoint yet.
- Owner is shown as full first + last name (not truncated to a last initial) — compliance/audit users need unambiguous ownership.

**REST API surface.** The platform owns `/api/fleet/*` account bootstrap/login, secret management, enrollment and membership sync, plus the allowlisted `/api/fleet/[...path]` manager proxy for node/query/pack/tag/distributed operations. `lib/fleet/fleetFetcher.ts` / `lib/fleet/apiBase.ts` target relative platform routes rather than exposing upstream credentials. Published endpoint documentation lives in `openapi/openapi.yaml` and `/api-docs`; consult the current handlers for the proxy allowlist and authorization rules.

**Asset host summary — reuses the Tasks analysis pattern verbatim**, not a bespoke layout. `AssetAnalysis.tsx` and the dashboard's `AssetManagementAnalysis.tsx` (tab 3) are both structured exactly like `TeamTasksAnalysis.tsx`: a fixed-width `xl:w-[420px]`, `h-[220px]` chart card with a plain uppercase label above it (no in-chart title, legend on the `right` with `boxWidth/boxHeight: 12`, `font.size: 11` — see `AssetPieChart.tsx` vs `TasksPieChart.tsx`), next to a right column with one `HeroStatCard` ("Total Assets", blue gradient, big number, icon) followed by a `StatCard` grid (color dot + label + value + % of total) — one card per platform (Windows/Linux/macOS, always shown even at 0). `HeroStatCard` and `StatCard` live in `components/shared/` specifically so this "chart + hero total + dot-stat grid" pattern is shared, not reinvented per module — `TeamTasksAnalysis.tsx` was refactored to consume the same two components. Platform counts come from `lib/fleet/platformCounts.ts` (`computePlatformCounts`, `buildPlatformsData`, `platformDotClasses`), used identically by both Asset Management surfaces so the numbers can't drift between them. There is no more standalone `AssetCard.tsx` — it was deleted once both call sites moved to `StatCard`/`HeroStatCard`.

**Dashboard summary card + tab:** see "Asset Management card" under Domain Health Row, above, and "Tab 3" under Tab panels.

### Policy Lifecycle Management (PLM)

**Files:** `components/documentation/`, `pages/teams/[slug]/documentation/`, `pages/d/`, `pages/policies/`
**Module key:** `documentation` (routes, RBAC, API). **Label:** "Policy Lifecycle Management" (`documentation:module-name`); tasks linked to a document carry the **PLM** module badge (task rows, Kanban, dashboard matrix).

- Sidebar entry sits above the divider, before RPA, behind `canAccess('documentation', ['read'])`. The icon is the module mark (`public/unicis-policy-hub-logo.svg`, the same blue mark in both themes because sidebar items stay light in dark mode). Neutral badge = document total, amber = documents overdue for review.
- Title and count come from `Header` (`useModuleTitle()`); on a document the breadcrumb is `Policy Hub › v2 - Title`. **No in-page `<h1>`** (the public signer page is standalone and has one).
- List: toolbar `flex items-center justify-between gap-2 mb-4 flex-wrap` (and `flex-wrap` on the controls group); card shell with an inner `overflow-x-auto`; 15 per page.
- Detail: `grid grid-cols-1 lg:grid-cols-[1fr_280px] gap-4`. Content comes first on mobile; details follow. Tabs use the pill switcher with the full ARIA tab pattern (arrow, Home, End). Acknowledgements and Sharing tabs are hidden for roles without access.
- History: grouped sidebar (Published / In review / Drafts) on `lg+`, a labelled `<select>` below `lg` (`HistorySidebar`, same idea as `SectionRail`). The diff (`DiffView`) is side by side on `lg+` and inline below; additions and removals carry `+` / `-` and screen-reader text, never colour alone.
- Badges (`badges.tsx`): Shadcn `Badge` with a dot and text. Classification: Public green, Internal blue, Confidential amber, Restricted red.
- Multi-step flows (create wizard, request approval, roster import) use `Stepper` with the sticky-footer dialog pattern; Next/Save stay visible at 375 and 1280 px.
- Pickers are searchable multi-select comboboxes (`MultiSelect`): `#taskNumber title` for tasks, `title (type, vN)` for documents; already linked items are excluded.
- Task integration: "Linked Documents" subsection in the task Attachments tab (`LinkedDocumentsSection`, `LinkDocumentModal`), document count badge on task rows and Kanban cards (`TaskDocumentBadge`). System links (approval, review) show a lock and no unlink button.
- Public pages (`/d/[token]`, `/d/confirm/[confirmToken]`, `/policies/[team]/[doc]`) are standalone: same card shell and dark tokens, `<html lang>` follows the page locale, `px-4 sm:px-6`, readable maximum width, results in `role="status"` / `role="alert"`. Token pages send `Referrer-Policy: no-referrer`, `Cache-Control: no-store`, `X-Robots-Tag: noindex, nofollow` and are excluded from Matomo and scrubbed from GlitchTip.
- Version labels ("v3") come from `versionLabel()` — identifiers, not translated text. All other strings live in `locales/<locale>/documentation.json` (7 locales); components use `useTranslation(['common', 'documentation'])` and every team page lists the namespace in `serverSideTranslations`.

### Incident Management (INC)

**Files:** `components/interfaces/incident-management/`, `pages/teams/[slug]/incident-management.tsx`, `pages/api/teams/[slug]/tasks/[taskNumber]/incident.ts`, `models/incident.ts`, `lib/incident/`, `src/mcp-server/src/tools/incidents.ts`. **Spec:** `docs/incident-management-implementation-spec.md`.

- **Plan and RBAC:** Premium and Ultimate only (`teamFeatures.incidentManagement`, `hasIncidentManagement()`). RBAC resource `incident` (Owner, Admin, Member `*`; Auditor `read`), removed from `GET /api/teams/[slug]/permissions` on Community, so `canAccess('incident', ['read'])` hides the sidebar entry, global search, task tab, audit log and dashboard panel. The page 404s and the API answers 403 `Incident Management is not included in your plan`.
- One flat report per task (`Task.properties.incident_report`), reference `INC-{taskNumber}`, name = task title. Task badge: **INC**.
- Module page: `ModuleEmptyState`, toolbar with `flex-wrap`, table inside `ManagementCardContent scrollable`, create/edit in a 4-step `Stepper` dialog with the sticky-footer pattern and `TaskPicker`.
- Dashboard: "Task overview by module" has an INC row; the Cybersecurity & compliance tab shows `IncidentStatistics` right after the framework analysis (open, critical, high, closed).
- Translations: `locales/<locale>/incident.json` in all 7 locales; pages that can show it list `incident` in `serverSideTranslations`.
- Analytics and monitoring: Matomo `Incident-Created` / `Incident-Updated` (server-side, value = severity); unexpected API failures go to GlitchTip through `captureModuleError('incident', …)`.
- API and MCP: documented in `openapi/openapi.yaml` (tag Incident Management); MCP tools `unicis_get/create/update/delete_incident`.

### Dashboard

**File:** `pages/teams/[slug]/dashboard.tsx`

- Top bar (banner + export): `flex flex-wrap items-center gap-3` — wraps on mobile
- KPI row: `grid-cols-2 sm:grid-cols-3 lg:grid-cols-6`
- Task matrix + Needs Attention: `flex flex-col lg:flex-row`
- Task Status Matrix: `overflow-x-auto` table wrapper
- **Domain Health Row:** 3 clickable cards (`DomainHealthRow`) inserted above the tab switcher — summarises each domain with status colour + key metric
- Tab bar: `flex gap-0.5 ... flex-wrap` (3 tabs, always fits) — full ARIA wiring (`tablist`, `tab`, `tabpanel`)
- Needs Attention: each item deep-links to `/teams/${slug}/tasks/${task.taskNumber}`

---

## Comments Section (Direction B)

**Location:** `components/interfaces/Task/comments/`

- **Layout:** Single-column, avatar + header in one row, content below
- **Avatar:** `h-7 w-7 rounded-full border border-slate-200 dark:border-slate-700`
- **Header:** `text-[13px] font-semibold text-slate-800 dark:text-slate-100` · `text-[11px] text-slate-400` date
- **Edit/Delete actions:** Hover-only (`opacity-0 group-hover:opacity-100`) inline with header
- **Compose area:** `rounded-lg border focus-within:border-slate-400` with QuillEditor
- **Mobile:** single-column layout works naturally at all breakpoints; hover actions are tap-to-reveal on touch

---

## Buttons: Shadcn Only

All Create/Add/primary action buttons use Shadcn `<Button variant="default">`. DaisyUI `color="primary"` and `btn btn-primary` classes are removed from:

- `rpa/Dashboard.tsx`
- `pages/teams/[slug]/tia.tsx`
- `pia/Dashboard.tsx`
- `risk-management/Dashboard.tsx`
- `iap/admin/AdminPage.tsx`
- `shared/ModuleEmptyState.tsx`
- `shared/UpgradeGate.tsx` (the "Upgrade plan" button)

Toggle switches (`role="switch"`, e.g. Compliance Portal settings) use the same primary colour as the buttons when on: `bg-primary` (`dark:bg-blue-500`), never a different blue such as `sky-*`. Grey (`bg-slate-200 dark:bg-slate-700`) when off.

---

## Known DaisyUI Remnants

`DaisyBadge` is still used in `tia/TiaTable.tsx` for the transfer permitted/not-permitted badge (`success` / `error` colors). This is a planned migration to a Shadcn `Badge` variant.

---

## Technology Stack

### Frontend

- **Next.js 16.2.6** — React framework with SSR/SSG
- **React 18.3.1** — UI library
- **TypeScript 5.4.5** — Type safety
- **Tailwind CSS 4** — Utility-first CSS framework (`darkMode: 'class'`)
- **daisyUI 5** — Legacy component library (being phased out in favour of Shadcn)
- **Shadcn/UI** — Headless component library (primary going forward)
- **Radix UI** — Primitive component library (checkboxes, dialogs, dropdowns, etc.)
- **Formik 2.4.6 & React Hook Form 7.56.4** — Form handling
- **SWR 2.3.6** — Data fetching with caching
- **Lucide React** — Icon library
- **React Markdown & Quill** — Rich text editing

### Backend

- **Next.js API Routes** — Serverless API endpoints
- **Prisma 7.4.2** — Database ORM with PostgreSQL adapter
- **graphile-worker 0.16.6** — Background job queue for async tasks
- **NextAuth.js 4.24.13** — Authentication & authorization
- **SAML Jackson 1.52.2** — SAML SSO & Directory Sync (SCIM)
- **Svix 1.76.1** — Webhook orchestration
- **Retraced** — Audit logging service
- **Resend 6.2.0** — Email delivery service
- **OpenAI SDK 5.23.1** — AI/Chatbot integration
- **web-push 3.6.7** — Web push notifications
- **bcryptjs 2.4.3** — Password hashing

### Internationalization

- **i18next 23.16.8** — Translation management
- **next-i18next 15.3.0** — i18next integration for Next.js
- **Supported Languages:** English, French, Spanish, German, Italian, Japanese, Portuguese

### Data & Export

- **ExcelJS 4.4.0** — Excel file generation
- **XLSX 0.18.5** — Spreadsheet manipulation
- **jsPDF 4.2.0** — PDF generation
- **React PDF Renderer 4.0.0** — PDF generation from React
- **jsdom 23.2.0** — DOM in Node.js

### Testing & Quality

- **Playwright 1.56.1** — E2E testing
- **Jest 29.7.0** — Unit testing
- **ESLint 9.0.0** — Code linting
- **Prettier 3.3.0** — Code formatting
- **TypeScript Compiler** — Type checking

### Security & Monitoring

- **Bearer** — SAST (Static Application Security Testing)
- **google-recaptcha** — Bot protection
- **dotenv** — Environment variable management
- **DOMPurify** — XSS prevention
- **Matomo Analytics** — Privacy-respecting analytics; page views plus server/client event tracking (`lib/matomo/server.ts`, `lib/matomo/client.ts`, `lib/matomo/events.ts`) — e.g. pricing page content tracking, activation funnel events (first framework selection)
- **GlitchTip (via `@sentry/nextjs`)** — error tracking across client, server, and edge runtimes (`sentry.client.config.ts`, `sentry.server.config.ts`, `sentry.edge.config.ts`, `instrumentation.ts`, `lib/error-tracking.ts`); events carry a `module` tag for Policy Hub and Compliance Portal; see _Analytics & Monitoring_; events tagged with `NEXT_PUBLIC_APP_ENV` (local/dev/prod) instead of `NODE_ENV` since both deployed environments run in production mode

---

## Directory Structure

```
unicis-platform/
├── pages/                    # Next.js pages & API routes
│   ├── api/                 # REST API endpoints
│   │   ├── auth/            # Authentication endpoints
│   │   ├── teams/           # Team management APIs
│   │   ├── notifications/   # Notification APIs
│   │   ├── invitations/     # Invitation handling
│   │   ├── oauth/           # SAML, OIDC, OAuth flows
│   │   ├── webhooks/        # Webhook handlers (SCIM, svix)
│   │   └── [...]            # Other API routes
│   ├── auth/                # Authentication pages (login, signup, etc.)
│   ├── teams/               # Team workspace pages
│   │   └── [slug]/          # Per-team pages
│   │       ├── dashboard.tsx
│   │       ├── tasks.tsx
│   │       ├── rpa.tsx
│   │       ├── tia.tsx
│   │       ├── pia.tsx
│   │       ├── csc.tsx
│   │       ├── risk-management.tsx
│   │       └── iap/
│   ├── notifications/       # Notification pages
│   ├── settings/            # Settings pages
│   └── [...]                # Other pages
├── components/              # Reusable React components
│   ├── interfaces/          # Module-specific interface components
│   │   ├── Task/            # Task management (list, kanban, comments)
│   │   ├── rpa/             # Record of Processing Activities
│   │   ├── tia/             # Transfer Impact Assessment
│   │   ├── pia/             # Privacy Impact Assessment
│   │   ├── csc/             # Cybersecurity Controls
│   │   ├── risk-management/ # Risk Management
│   │   ├── iap/             # Interactive Awareness Program
│   │   └── TeamDashboard/   # Dashboard widgets
│   ├── account/             # Account-related components
│   ├── auth/                # Auth components (forms, dialogs)
│   ├── team/                # Team workspace components
│   ├── shared/              # Shared/common components
│   │   ├── ModuleBadge.tsx       # Colored module identifier badge
│   │   ├── ModuleEmptyState.tsx  # Empty state with CTA
│   │   ├── StatusBadge.tsx
│   │   ├── MemberName.tsx
│   │   ├── shell/
│   │   │   ├── AppShell.tsx      # Main layout shell (sidebar + main)
│   │   │   ├── Header.tsx        # Responsive sticky header
│   │   │   ├── Drawer.tsx        # Mobile sidebar (accessible dialog pattern)
│   │   │   ├── AccountDropdown.tsx
│   │   │   └── GlobalSearch.tsx
│   │   └── [...]
│   ├── notifications/       # Notification UI components
│   └── shadcn/              # Shadcn UI components
│       └── ui/
│           ├── dialog.tsx        # Base dialog — responsive defaults
│           ├── stepper.tsx       # Responsive 2-tier stepper
│           └── [...]
├── lib/                     # Utility functions & helpers
│   ├── csc/                 # CSC module logic
│   ├── rpa/                 # RPA helpers
│   ├── pia/                 # PIA helpers
│   ├── tia/                 # TIA helpers
│   ├── rm/                  # Risk Management helpers
│   ├── svix.ts              # Svix SDK wrapper (webhooks + last delivery attempt)
│   └── [...]
├── hooks/                   # React custom hooks
│   ├── useTeamMembersMap.ts # Map<userId, name> for member lookups
│   ├── useISO.ts            # Active CSC framework for a team
│   ├── useCscStatuses.ts    # Control statuses for a framework
│   ├── useCanAccess.ts
│   ├── usePagination.ts
│   └── [...]
├── prisma/                  # Database schema & migrations
├── workers/                 # Background workers
├── types/                   # TypeScript type definitions
│   ├── rm.ts                # RMProcedureInterface (two-tuple)
│   ├── iap.ts               # TeamCourseWithProgress
│   └── [...]
├── locales/                 # i18n translation files (en, fr, de, es, it, ja, pt)
├── styles/                  # Global CSS (quill-view-mode, etc.)
├── public/                  # Static assets
├── src/
│   └── mcp-server/          # Unicis MCP Server — standalone Node.js package (own package.json/tsconfig.json)
│       └── src/
│           ├── index.ts         # stdio + HTTP transport entry point
│           ├── services/api.ts  # typed REST client against the platform's public API
│           └── tools/            # MCP tool registrations (tasks, compliance, privacy, risk)
└── [config files]
```

---

## Data Model

### Core Entities

#### User

- Email-based identity (unique email)
- Password (optional, for OAuth users)
- First name, last name, profile image
- Sessions for multi-device support

#### Team (Multi-Tenancy)

- Workspace/organization container
- Unique slug for URL routing
- Optional domain for SAML SSO
- Default role for new members
- Task indexing for sequential task numbering
- Custom properties (JSON)

#### Team Member

- User's role within a team (ADMIN, OWNER, MEMBER, AUDITOR)
- Association between User and Team
- Course progress tracking

#### Task & Task Recurrence

- **Task**: Individual to-do items with status, priority, due dates
- **TaskRecurrence**: Scheduled recurring tasks (daily, weekly, monthly, yearly)
- Kanban board support via `kanbanOrder`
- Comments and attachments
- Priority levels: low, medium, high
- Properties (JSON) for module-specific data:
  - `rpa_procedure` — RPA multi-step form data
  - `tia_procedure` — TIA procedure (4-step tuple)
  - `pia_risk` — PIA risk categories
  - `rm_risk` — RM two-step tuple `[RawRisk, Treatment]`
  - `csc_controls` — array of control IDs

#### Module Property Schemas

**RM Risk (`RMProcedureInterface`)**

```ts
type RMProcedureInterface = [
  {
    Risk: string;
    AssetOwner: string;
    Impact: string;
    RawProbability: number;
    RawImpact: number;
  },
  {
    RiskTreatment: string;
    TreatmentCost: string;
    TreatmentStatus: number;
    TreatedProbability: number;
    TreatedImpact: number;
  },
];
```

**TIA Procedure**

```ts
procedure[0] = TransferScenario (DataExporter, DataImporter, StartDateAssessment, LawImporterCountry, AssessmentYears)
procedure[1] = ProblematicLawfulAccess
procedure[2] = Risk
procedure[3] = Probability/Conclusion (used by isTranferPermitted())
```

#### Notification System

- **Notification**: User messages (in-app, email, web push)
- **NotificationPreference**: Per-user channel preferences
- **PushSubscription**: Web push subscription endpoints

#### Compliance Features

- **Course**: Training/awareness program content
- **TeamCourse**: Many-to-many association with progress tracking
- **CourseProgress**: `{ teamCourseId, teamMemberId, progress: Int (0–100), answers: Json }`
- **Category**: Course categorization

#### API Integration

- **ApiKey**: Bearer token authentication for API access
- Team-scoped keys with optional expiry

#### Payment & Subscription

- **Subscription**: Team plan (COMMUNITY, PREMIUM, ULTIMATE)
- **Payment**: Payment records

---

## Key Features & Modules

### 1. Authentication & Authorization

- Multi-method: Email/Password, Magic link, SAML SSO, Google OAuth, GitHub OAuth, SCIM
- RBAC: ADMIN, OWNER, MEMBER, AUDITOR
- `useCanAccess(slug)` hook for client-side permission checks

### 2. Task Management

- Kanban board + List view (Direction B table)
- Priority, status, due date, recurrence
- Comments (Direction B redesign: avatar + hover-reveal edit/delete)
- File attachments
- Webhooks via Svix
- Module badges inline in the list view

### 3. Dashboard

- KPI row: compliance score (hero), CSC gaps, open tasks (overdue indicator), open risks, IAP completion (non-compliant count + admin link)
- Domain Health Row: 3 clickable cards (Data Protection / Cybersecurity / Risk) that switch the active tab
- Task Overview by Module matrix (clickable rows → module pages, colored `ModuleBadge`)
- Needs Attention panel (overdue tasks — deep-linked to individual task)
- Compliance charts (CSC, PIA, RM tabs)
- Global search across tasks and module fields
- Export CSV of all tasks

### 4. Privacy & Compliance Modules

#### RPA (Record of Processing Activities)

- GDPR Art. 30 documentation
- Multi-step creation form (6 steps)
- Export: XLSX, ODS, CSV, HTML, PDF

#### TIA (Transfer Impact Assessment)

- Cross-border data transfer analysis
- **Legal Analysis column**: shows `LawImporterCountry` from `procedure[0]` — always displayed via `t('country.${value}')` translation
- Transfer permitted/not-permitted badge via `isTranferPermitted()`

#### PIA (Privacy Impact Assessment)

- Three risk axes: confidentiality & integrity, availability, transparency & data minimisation
- Optional Corrective Measures step (triggered when any risk score > 10)
- Risk matrix filter

#### CSC (Cybersecurity Controls)

- Multi-framework support (ISO 27001:2013/2022, NIST CSF 2.0, CIS, NIS2, GDPR, SOC 2, PCI DSS, OWASP ASVS v5, C5:2020, ISO 42001)
- Framework mapping matrix
- Statement of Applicability (SoA) export (XLSX, ODS, PDF, HTML)
- Section rail for per-section compliance navigation (desktop only, `hidden lg:flex`)
- Bulk control selection + status assignment
- URL-encoded filter state (section + status + perPage)

#### Risk Management (RM)

- 14-column table with grouped section headers (Raw Risk / Treatment / Target Risk / Current Risk)
- Risk rating calculated from `RawProbability × RawImpact`
- Asset Owner resolved via `useTeamMembersMap` → `membersById.get(userId)` (Map API, not bracket access)

#### IAP (Interactive Awareness Program)

- Course catalogue with thumbnail, category, estimated time
- Progress tracking per team member (`CourseProgress.progress` 0–100)
- Completion summary banner (total / completed / in-progress / %)
- Admin: create categories and courses; 4-icon action column per course row

#### Asset Management (Fleet)

- **Ultimate plan only**, additionally gated on a live connection to the team's Fleet osquery server (see "Asset Management (Fleet)" under Module-by-Module Design Notes for the full 3-gate pattern)
- Sub-modules: Asset (node) list, Tags, Queries, Packs, Distributors
- Asset status shown via token-based `AssetStatusBadge` (not emoji), mobile stacked-card fallback, client-side pagination
- Dashboard surfaces a 4th Domain Health card + a 4th tab (host totals per platform) only when fully gated — no empty/upsell state for ineligible teams

### 5. Webhooks

- Svix-powered webhook endpoints
- Last delivery status column: success / pending / failed (HTTP code) with timestamp
- Delivery data fetched server-side via `getLastWebhookAttempt()` using `messageAttempt.listByEndpoint(appId, endpointId, { limit: 1 })`

### 6. REST API

- OpenAPI 3.0 — Swagger UI at `/api-docs`, linked from the sidebar as **REST API Docs** (positioned right after Risk Management, before the external links group — see Shell & Navigation)
- Bearer token authentication via API keys
- Endpoints: Tasks, CSC, RM, PIA, RPA, TIA, API Keys, AI Chatbot, Notifications, **Fleet (Asset Management)**
- Fleet tag covers only the platform's own `/api/fleet/*` endpoints (account bootstrap, secret, enrollment, revoke, sync-member, etc.) — Fleet's own node/query/pack inventory API is called directly by the browser and is intentionally not duplicated here

### 6a. MCP Server

- Located at `src/mcp-server` — a standalone Node.js package (own `package.json`/`tsconfig.json`, not part of the Next.js build) that exposes the platform's REST API as MCP tools
- Connects AI assistants (Claude, Cursor, VS Code Copilot, any MCP-compatible client) to manage Tasks, RoPA, TIA, PIA, CSC statuses, Risk records, attachments, comments, and API keys through natural language
- Supports stdio transport (Claude Desktop, local) and HTTP transport (remote/`claude.ai` web, behind a reverse proxy)
- See [src/mcp-server/README.md](src/mcp-server/README.md) for the full tool reference and setup instructions

### 7. Audit Logging

- Per-module `AuditTimeline` component
- Integrated with Retraced

### 8. Notifications

- In-app bell, email, web push
- Per-user preferences
- Types: task due, created, updated, deleted, commented, file uploaded, comment reacted

---

## Authentication Flow

1. **Credential Providers:** Email/Password, Magic Link, OAuth (Google, GitHub), SAML SSO
2. **Session Management:** JWT, HTTP-only cookies
3. **Authorization:** `lib/permissions.ts`, `useCanAccess` hook

---

## API Architecture

```
/api/auth/*              - Authentication
/api/teams/*             - Team management
/api/teams/[slug]/*      - Team-specific resources
/api/notifications/*     - Notifications
/api/invitations/*       - Invitations
/api/oauth/*             - SAML/OIDC
/api/webhooks/*          - Webhook receivers
/api/chatbot             - AI chatbot
/api/users               - User management
/api/health              - Health check
/api-docs                - Swagger UI
```

---

## Background Jobs

- **Graphile-worker** for: `send-notification`, `send-email`, `send-push-notification`, `process-recurrence`
- Run: `npm run worker`

---

## Security Considerations

- **XSS:** DOMPurify, sanitized Quill output
- **CSRF:** NextAuth CSRF tokens
- **Password:** bcryptjs hashing
- **API Keys:** Hashed storage, team-scoped
- **Rate limiting:** `lib/rate-limit.ts`
- **Headers:** `X-Frame-Options: DENY`, `HSTS`, `X-Content-Type-Options: nosniff`
- **SAST:** Bearer CI/CD scan
- **SBOM:** Generated and published

---

## Deployment & Infrastructure

### Configuration (`.env`)

- `DATABASE_URL` — PostgreSQL
- `NEXTAUTH_SECRET`, `NEXTAUTH_URL`
- `RESEND_API_KEY` — Email
- Google/GitHub OAuth credentials
- `OPENAI_API_KEY` — AI chatbot
- SAML Jackson config

### Docker

```bash
docker-compose up -d        # Postgres + Redis
npx prisma db push
npm run dev                 # port 4002
npm run worker
```

### Build

```bash
npm run build               # Prisma client → migrations → OpenAPI → Next.js
```

---

## Testing

- **E2E:** Playwright — `npm run test:e2e` (Chromium, Firefox)
- **Unit:** Jest — `npm run test`
- **Type check:** `npm run check-types`
- **Lint:** `npm run check-lint`
- **All:** `npm run test-all`

### Unit & API Handler Tests (`__tests__/`)

| File                                        | What it covers                                                                                                             |
| ------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `lib/tasks/status-keys.spec.ts`             | Regression guard — task status values have no hyphens; `statusLabels`, `isTaskPriority`, `hasTaskModule`, `getTaskModules` |
| `lib/csc/helpers.spec.ts`                   | `getCscStatusesProp`, `getCscControlsProp`, CSC status values and numeric ordering                                         |
| `lib/dashboard/task-status-matrix.spec.ts`  | Status count logic — `inprogress`/`inreview` keys (not hyphenated variants) produce correct counts                         |
| `pages/api/teams/tasks/index.spec.ts`       | GET list, POST create (valid/invalid), 405 for unsupported methods                                                         |
| `pages/api/teams/tasks/taskNumber.spec.ts`  | GET found/404/400; PUT update/status-key/bad-priority/bad-duedate/404; DELETE success/404                                  |
| `pages/api/teams/csc/update-status.spec.ts` | PUT passes correct args, returns updated map; 405 for GET/DELETE/POST                                                      |
| `pages/api/teams/csc/get-statuses.spec.ts`  | GET returns statuses, empty map; 405 for PUT/DELETE                                                                        |

**Jest config notes:**

- Use bare paths in `jest.mock()` factories — `'lib/svix'` not `'@/lib/svix'`. The `@/` alias resolves via Next.js/tsconfig but not in Jest mock factories even with `moduleDirectories`.
- `sanitizeRichText` must be mocked in API handler tests — it imports `jsdom`/`whatwg-url` which requires `TextEncoder` not available in `jest-environment-jsdom`.

### E2E Tests (`tests/e2e/`)

| File                            | What it covers                                                                                                                                                                                              |
| ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `dashboard/task-matrix.spec.ts` | Dashboard loads without errors; matrix headers show translated labels (no raw keys); domain health tab switching                                                                                            |
| `tasks/task-management.spec.ts` | Task list loads; status cards show numeric values; filter labels use friendly names (not `inprogress`/`inreview`); kanban activation; task detail navigation                                                |
| `csc/bulk-actions.spec.ts`      | CSC page loads; control status cells show values not raw keys; bulk selection shows action bar; bulk status change updates all selected controls without page refresh; task assignment reflects immediately |

**E2E prerequisites:** Set `TEST_TEAM_SLUG` env var (defaults to `demo`). Auth state must be pre-configured in `playwright.config.ts` via `storageState`.

### Test Requirements Before Production

Every PR that touches module UI must verify:

1. **Status key correctness** — run `lib/tasks/status-keys.spec.ts`; no hyphens in status values
2. **Dashboard counting** — run `lib/dashboard/task-status-matrix.spec.ts`; In Progress and In Review must have non-zero counts when tasks exist
3. **API contracts** — run the relevant `pages/api/teams/...` spec for each touched endpoint
4. **Translation completeness** — manually verify in a non-English locale that no raw keys appear; add missing keys to all 7 locale files
5. **Dialog footer visibility** — open every multi-step dialog at step 0 and confirm the Next/Save button is visible without scrolling, at both 375 px and 1280 px viewports

---

## Performance

- SWR caching for all data fetching
- Pagination on all module tables (`usePagination` hook)
- DB indexes on `duedate`, `teamId/status/kanbanOrder`, `recipientId/isRead`
- Dynamic imports for large chart components
- Next.js Image for thumbnail optimisation

---

## Error Handling

- Server: `lib/errors.ts` + consistent JSON response envelope
- Client: `react-hot-toast` for feedback, SWR retry
- Loading / Error shared components throughout module pages

---

## Future Roadmap

### Coming Features

- Right to Erasure Request Form
- Processor Questionnaire Checklist
- Asset Inventory Management
- Vendor Assessment Checklist
- Benchmark Report / Trust Center
- Incident Management
- Document Management / Policy Lifecycle
- Custom Framework Support (JSON/YAML DSL)
- Jira Integration (bidirectional)
- AI Questionnaire Automation
- Continuous Control Monitoring
- Executive Dashboards & Reporting

### Compliance Frameworks (Coming)

- EU Cyber Resilience Act (CRA)
- EU Digital Operational Resilience Act (DORA)
- Cloud Controls Matrix (CCM) v4
- TISAX
- EU AI Act
- HIPAA
- Custom frameworks

### UX/UI (Coming)

- Sparklines on KPI cards (requires backend `kpi_snapshots` table with daily compliance/risk values — frontend `KpiStrip` component already has SVG sparkline support via `sparkline?: number[]` prop)
- Migrate remaining DaisyUI components to Shadcn (`DaisyBadge` in TIA table)
- Per-module URL filter persistence for CSC section / status filters
- Responsive breakpoint testing in CI (Playwright viewport matrix)

---

## Community & Support

- **GitHub:** [UnicisTech/unicis-platform-ce](https://github.com/UnicisTech/unicis-platform-ce)
- **Documentation:** https://www.unicis.tech/docs/platform
- **Discord:** https://discord.com/invite/8TwyeD97HD
- **LinkedIn:** https://www.linkedin.com/company/unicis-tech-oü/

---

## License

Apache License 2.0 — See LICENSE file for details.

---

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for guidelines on bug reporting, feature requests, code contributions, and pull request process.

**Accessibility checklist** and **Responsive design checklist** (above) must be included in every pull request description that touches UI components.

---

## Glossary

| Term | Meaning                                                  |
| ---- | -------------------------------------------------------- |
| RPA  | Record of Processing Activities (GDPR Art. 30)           |
| TIA  | Transfer Impact Assessment (cross-border data transfers) |
| PIA  | Privacy Impact Assessment                                |
| CSC  | Cybersecurity Controls (multi-framework control mapping) |
| IAP  | Interactive Awareness Program (training courses)         |
| RM   | Risk Management                                          |
| SoA  | Statement of Applicability                               |
| SAML | Security Assertion Markup Language (SSO)                 |
| SCIM | System for Cross-domain Identity Management              |
| JWT  | JSON Web Token                                           |
| SAST | Static Application Security Testing                      |
| SBOM | Software Bill of Materials                               |
| RBAC | Role-Based Access Control                                |
| DPO  | Data Protection Officer                                  |
| CISO | Chief Information Security Officer                       |
| WCAG | Web Content Accessibility Guidelines                     |
