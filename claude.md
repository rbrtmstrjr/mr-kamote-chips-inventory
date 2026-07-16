# Mr. Kamote Chips — Inventory & Investor Desktop App

Offline-first Electron app for a Philippine snack business (kamote & taro chips):
production, inventory, deliveries, expenses, P&L, and investor profit-sharing.
Full spec: `build-prompt.md`. Local SQLite is the source of truth; Supabase is a mirror.

## Commands

- `npm run dev` — start the app (electron-vite dev + HMR). If launching from a shell
  spawned by VS Code, clear `ELECTRON_RUN_AS_NODE` first or Electron runs as plain Node.
- `npm run typecheck` — tsc for main (`tsconfig.node.json`) and renderer (`tsconfig.web.json`)
- `npm run rebuild` — rebuild better-sqlite3 for Electron's ABI (also runs on postinstall)
- `npm run build` — production build to `out/`

### Dev/test env flags (read by main at launch)

- `KAMOTE_SELFTEST=1` — run the DB-logic test suite (`src/main/selftest.ts`) headless and
  exit; pair with `KAMOTE_DB_PATH=<tmp>.db` for a throwaway database. 25 checks cover
  stock math, FEFO, sales/COGS, P&L rules, the distribution waterfall, sync, PIN auth.
- `KAMOTE_DB_PATH` — override the SQLite file location.
- `KAMOTE_ROUTE=/inventory` — open the app on a specific page.
- `KAMOTE_THEME=light|dark`, `KAMOTE_UNLOCKED=1` — force theme / skip PIN gate (screenshots).
- `KAMOTE_SECOND_INSTANCE=1` — bypass the single-instance lock so a test copy can run
  next to the real app (always pair with `KAMOTE_DB_PATH`).
- `KAMOTE_DEMO=1` — headlessly generate realistic demo data (`src/main/demo.ts`): a
  full May→July run of purchases, production, sales, expenses, payroll, investors, and
  finalized/draft distributions, all via the domain fns so invariants hold. Idempotent
  (guarded by a `demo_seeded` flag in `local_state`); prints a `[demo]` report and exits.

### Cloud

- `supabase/schema.sql` — run once in the Supabase SQL editor: mirror tables, RLS,
  public aggregate views (`v_public_*`) and the auth-gated `v_my_holdings` for the
  future investor website. The app pushes with the service key configured in Settings.
- Owner PIN default is `1234` (bcrypt hash in `local_state`; change in Settings → Security).

## Architecture

- `src/main/` — Electron main process. ALL database access lives here.
  - `db/schema.ts` — Drizzle schema (types). `db/migrations.ts` — embedded SQL migrations
    (versioned, run at startup; keep both files in lockstep). `db/seed.ts` — idempotent seed.
  - `ipc.ts` — `handle()` wraps every channel in an `IpcResult` envelope (never throws
    across the bridge). Domain modules register their own channels.
  - DB file: `%APPDATA%/Mr. Kamote Chips/kamote-chips.db` (override: `KAMOTE_DB_PATH`).
- `src/preload/` — thin `window.api.invoke(channel, payload)` bridge.
- `src/renderer/src/` — React 19 + Tailwind v4 + shadcn/ui. Talks to main via
  `ipc<T>(channel, payload)` from `lib/ipc.ts`.
- `src/shared/` — types + money helpers used by both processes (`@shared/*` alias).

## Hard rules (from spec)

- Money = integer **centavos**; percentages = **basis points**. Never floats.
  Convert only at the UI edge (`src/shared/money.ts`).
- Revenue = actual units sold × price. Never derive revenue from leftover stock.
- Order-to-cash is a **single Sales surface**: each sale has a fulfillment method
  `pickup | delivery` (stored in the `channel` column; type `SaleChannel`), plus
  paid/utang/partial payment, and any sale can print a receipt (`invoice:preview`/
  `invoice:pdf` take a `saleId`). Delivery sales require a client. The Orders and
  Deliveries tables/IPC still exist but are **dormant** (not surfaced in the UI) —
  re-enable if advance orders are ever needed.
- P&L: COGS (batch cost of units sold) separate from operating expenses;
  expense categories flagged `is_cogs` are excluded from OpEx.
- Every table: UUID `id` (client-generated), `created_at`, `updated_at`,
  `deleted` (soft delete), `dirty` (needs sync push).
- Multi-write operations run inside better-sqlite3 transactions.
- **Payroll** is its own page + nav item (`/payroll`, `pages/PayrollPage.tsx`,
  `features/payroll/`, `domains/payroll.ts`), with Payroll-entries and Workers tabs.
  Recording payroll for a worker creates a linked expense under the "Labor / Sahod"
  category (so it flows to Expenses + P&L OpEx); deleting the entry soft-deletes that
  expense too. Tables: `workers`, `payroll_entries` (migration v4, mirrored to Supabase).

## Design system

- **All** design tokens live in `src/renderer/src/styles/theme.css` (light + dark).
  Rebranding = edit that one file. **No raw hex/oklch in components** — treat any
  inline color as a bug. Use semantic utilities (`bg-primary`, `text-warning`, …).
- The whole brand is the client's **geebung** gold/orange scale (`--geebung-50…950`
  at the top of theme.css): `--primary` is roasted gold (700) in light / vivid gold
  (400) in dark, the sidebar is chocolate brown with a gold CTA, and `--accent`,
  `--warning`, `--ring`, `--chart-1` all reference the scale. **Purple is banned as
  branding** (Kamote Chips is the original gold brand; taro is just a product line —
  its badge uses the neutral `info` blue). Green/red/blue stay functional status
  colors only. `--warning-foreground` means "text ON a warning tint" and flips per
  mode (geebung-900 in light, geebung-200 in dark).
- Fonts: Inter Variable (body, `font-sans`), Fraunces Variable (display, `font-display`),
  bundled via @fontsource (offline). Money/qty columns get `.num` (tabular figures).
- shadcn/ui components in `components/ui/` (CLI-managed); shared app components in
  `components/shared/`; layout in `components/layout/`.

### Reusable-component rules (keep every page consistent)

- **Status colors on badges** go through `<Badge variant>` only — semantic variants
  `success | warning | info | danger | brand | muted` live in `components/ui/badge.tsx`.
  Never hand-roll `bg-*/text-*` color classes on a Badge.
- **Dates** use `components/shared/DatePicker.tsx` (shadcn Popover + Calendar; string
  `yyyy-MM-dd` in/out, `clearable` for optional dates). No native `<input type="date">`.
- **Stat/KPI tiles** use `components/shared/StatTile.tsx` (`size="sm"` summary rows,
  `size="lg"` dashboard KPIs; `tone`, `valueTone` for emphasis). No per-page tile copies.
- Tables via `components/data-table/DataTable.tsx`; confirmations via
  `components/shared/ConfirmDialog.tsx`; empty states via `EmptyState`.
