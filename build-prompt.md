# BUILD PROMPT: Offline-First Inventory & Investor Desktop App — "Mr. Kamote Chips"

## Goal
Build an offline-first desktop application for a Philippine snack business (kamote & taro chips) that manages production, inventory, deliveries, expenses, and investor profit-sharing. It runs 100% offline on a single Windows desktop and syncs to Supabase when internet is available. The synced Supabase data will later power a separate public investor website (not part of this build). Build with an excellent, cohesive UI and a fully centralized design system so the branding can be changed later by editing one token file.

## Tech Stack (use exactly this)
- **Shell:** Electron scaffolded with **electron-vite**
- **UI:** React + TypeScript
- **Component library:** **shadcn/ui** (use the current CLI with Tailwind v4 + React 19 support). Radix-based, accessible, themed entirely via CSS variables.
- **Styling:** Tailwind CSS (v4)
- **Data tables:** **TanStack Table** (for inventory/expense/investor grids — sort, filter, global search, sticky headers)
- **Charts:** **shadcn Charts (Recharts)** for dashboard + P&L visuals
- **Forms:** react-hook-form + zod validation (pairs cleanly with shadcn form components)
- **Local DB:** SQLite via **better-sqlite3** (main process), typed with **Drizzle ORM**
- **Cloud sync:** **Supabase** (Postgres) via `@supabase/supabase-js` — hand-rolled push/pull sync (see Sync section)
- **State:** Zustand for UI state; all DB access goes through Electron IPC to the main process
- **Routing:** react-router
- **PDF invoices:** render an HTML invoice and export via Electron `webContents.printToPDF` (or react-pdf) for delivery receipts
- **Auth (local):** bcryptjs for a simple owner PIN/password to open the app
- **Toasts:** shadcn `sonner`

## Design System (HARD REQUIREMENT — centralized, rebrandable)
- **Single source of truth:** ALL design tokens (colors, radius, spacing scale, typography, shadows) live as CSS variables in ONE file: `src/renderer/src/styles/theme.css`. Rebranding = editing this file only.
- **No hardcoded colors anywhere.** No raw hex/rgb in components — every color references a token or a Tailwind theme value mapped to a token. This is a strict rule; treat any inline hex in a component as a bug.
- **Token structure:** follow shadcn conventions (`--background`, `--foreground`, `--card`, `--popover`, `--primary`, `--secondary`, `--muted`, `--accent`, `--destructive`, `--border`, `--input`, `--ring`, plus chart color tokens `--chart-1..5`). Provide **light and dark** token sets.
- **Starting palette (placeholder, fully swappable):** derive from the product identity rather than a generic dashboard look — e.g. a deep **taro-violet** primary, a warm **kamote-amber** accent, and soft warm-neutral surfaces. Keep it muted and professional (this is a finance/inventory tool, not a candy wrapper). The client will likely align it to the website's fresh/natural green direction later — because it's all tokenized, that's a one-file change.
- **Typography:** set a clear type scale with a characterful but legible display face for headings and a clean body face; define as tokens/Tailwind theme, not per-component.
- **Consistency:** one spacing scale, one radius token, one elevation system. Every screen uses the same primitives.

## Environment & Constraints
- Target OS: Windows 10/11 desktop, single user (the owner).
- **100% offline-first.** Local SQLite is the source of truth; the app is fully usable with no internet. Supabase is a mirror + the future website's backend.
- **Money stored as integer centavos** (₱12.50 → 1250). Percentages stored as **basis points** (10% → 1000). Never use floats for money or shares.
- **Every table** has: `id` as a **client-generated UUID** (records are created offline, so no autoincrement), `created_at`, `updated_at`, and `deleted` (soft-delete tombstone).
- Filipino/English mixed labels are fine (match how the owner already labels things).

## Cloud Sync (offline ↔ Supabase)
- Single writer (one owner, one device) → **no real conflicts**. Use simple **last-write-wins by `updated_at`**.
- Each table carries a `dirty` flag (or use a small `sync_outbox` table). On connectivity: upsert dirty rows to Supabase by UUID, mark clean, store `last_synced_at`; do a light pull of remote changes for safety.
- Show a **sync status indicator** in the UI: Synced / Pending changes / Offline, with last-sync timestamp.
- Mirror the SQLite schema in Supabase Postgres. Add Row Level Security. Provide **read-only views** for the future website: public views (business performance aggregates, investment tiers, Mangyan fund totals) and auth-gated per-investor views (an investor sees only their own holdings). Website is out of scope for this build, but design the schema/views so it can read cleanly later.

## Data Model & Modules

### 1. Products / SKUs
Base type (kamote | taro) × flavor × pack size. Fields: base, flavor, pack_size, barcode (optional), cost (centavos), price (centavos), active.
**Seed with his real SKUs (all 70g):** Kamote — Original, Spicy, Barbecue, Cheese, Sour Cream, Sweet, Choco Coated; Taro — Cheese, Sour Cream. Cost ₱18; price ₱35 (₱37 for Sweet & Choco Coated).

### 2. Raw Materials & Supplies
Fields: name, category, unit, stock_qty, unit_cost, reorder_level. Track beginning → stock-in → used → ending via the movements ledger.
**Seed his real categories/items:** Raw Produce (Kamote kg, Taro kg), Cooking Supplies (Cooking Oil L), Seasoning (Salt, Sugar, Honey, Chocolate Coating), Packaging (Small Bags pcs, Large Bags pcs, Labels pcs, Sealer Film rolls). Highlight rows at/below reorder level.

### 3. Production (batches)
A batch consumes raw materials and produces finished goods. Fields: batch_no, product_id, qty_produced, production_date, **expiry_date**, raw materials consumed (with quantities), computed **batch cost** and **cost-per-unit**. Support FEFO (first-expiry-first-out) and flag near-expiry finished stock.

### 4. Stock Movements (single in/out ledger)
Every stock event: type (purchase | production_in | sale_out | delivery_out | spoilage | adjustment), product/material ref, qty, reason, timestamp, user. This is the "incoming and outcoming stocks" record and the audit trail.

### 5. Clients, Orders & Deliveries (order-to-cash)
- **Clients:** name, contact, address, notes.
- **Orders:** client, line items, status (can be created offline).
- **Deliveries:** record stock delivered (decrements finished goods via movements), generate a **PDF delivery receipt/invoice** (A5/A4, showable on-screen or printable — NOT thermal).
- **Payments & Receivables:** payment can be collected on delivery or logged as **credit (utang) per client**. Track outstanding balance per client (accounts receivable).

### 6. Expenses & Purchases
Fields: category, item/description, date, amount (centavos), vendor, notes.
**Seed his real expense categories:** Raw Materials, Packaging, Labor/Sahod, Transportasyon, Overhead (Electricity, Water, Rent, Maintenance), Marketing/Selling (FB Ads, Sales Commission), Other Operating (Permits, Bank Charges).

### 7. Sales & Revenue — CORRECTNESS RULE
- **Revenue = actual units SOLD × selling price.** Never compute revenue from leftover/ending stock. (His current spreadsheet mistakenly uses potential revenue of remaining stock, which produces a false loss — the app must not repeat this.)
- Tag each sale by channel (stall | online | delivery/wholesale).

### 8. P&L Engine — CORRECTNESS RULE
Compute a proper monthly P&L, keeping COGS and operating expenses separate:
- **Revenue** (actual sales, §7)
- **− COGS** (cost-per-unit × units sold)
- **= Gross Profit** (and gross margin %)
- **− Operating Expenses** (from §6, excluding COGS already counted)
- **= Net Profit**
Surface gross margin and net margin explicitly — investors want the margin story, not just a bottom line.

### 9. Investor & Profit-Sharing Engine
- **Tiers (seed these 5, fixed equity by tier):**
  | Tier | Name | Investment | Equity | Term |
  |---|---|---|---|---|
  | 1 | Kamotito | ₱50,000 | 5% | 2 yrs |
  | 2 | Crunchie | ₱100,000 | 10% | 3 yrs |
  | 3 | Chipster | ₱200,000 | 20% | 3 yrs + renewal |
  | 4 | Flavor Boss | ₱300,000 | 25% | 5 yrs |
  | 5 | Kamote King | ₱500,000+ | 30% | Custom |
  Store tier perks/description too (for the future website).
- **Investors:** name, contact, tier, join_date, term_start, term_end (from tier term), status (active | bought_back | exited).
- **Investments:** individual capital contributions (supports dilution top-ups — an investor can add capital more than once).
- **Monthly profit distribution waterfall** (all off NET PROFIT):
  1. **Mangyan Farmer Fund — 5% (fixed, always).** Track cumulative total across all months as a first-class number.
  2. **Reserve / Reinvestment — 5% (configurable in Settings).**
  3. **Each active investor's equity % of net profit.**
  4. **Owner — remainder.**
  Record each month's distribution per party in a `profit_distributions` table with paid/unpaid status.
- **Equity allocation guardrail:** show a live "total equity allocated vs. remaining" meter (sum of active investor equity + Mangyan 5% + Reserve 5%). Warn when it approaches a configurable ceiling, and block/flag allocations that would exceed 100%.
- **Buyback helper:** given an investor's term end, compute indicative buyback value (original investment + configurable 20–30% premium).

### 10. Dashboard & Reports
- Dashboard: this month's revenue, net profit, gross margin, production volume, low-stock count, near-expiry count, cash vs. receivables, cumulative Mangyan fund, equity-allocation meter.
- Charts (shadcn/Recharts): revenue & net profit trend, expense breakdown, production by product, sales by channel.
- Reports with date-range filters; **CSV export**. These aggregates are the exact "transparent data" the future website will read from Supabase — build them as reusable queries/views.

### 11. Settings
Business info, reserve % , buyback premium %, printer/PDF options, sync controls + status, and a note pointing to `theme.css` for branding. Local owner PIN.

## UI / UX Requirements
- **Layout:** persistent left sidebar (Dashboard, Inventory [Raw + Finished], Production, Clients & Deliveries, Expenses, Investors, Reports, Settings) + top bar with sync status and quick-add.
- **Data grids:** TanStack Table with sort, global + column filters, search, sticky headers, reorder-level and near-expiry highlighting, pagination or virtualization for large lists.
- **Forms:** react-hook-form + zod, inline validation, shadcn inputs/selects/dialogs.
- **Feedback states:** every screen has proper loading, empty ("no items yet — add your first…"), and error states. Errors say what happened and how to fix it, in the interface's voice.
- **Money & numbers:** tabular figures, ₱ formatting, always render from centavos at the edge.
- **Accessibility:** keyboard navigation, visible focus, respects reduced motion (shadcn/Radix gives most of this).
- **Dark + light mode**, driven entirely by tokens.
- Toasts (sonner) for save/sync/delete actions.

## Non-Functional
- All multi-write operations (sale completion, production, distribution runs, deliveries) wrapped in DB transactions.
- Idempotent seed script (owner PIN, SKUs, raw materials, expense categories, tiers) — only inserts if empty.
- Robust error handling around sync and PDF export; never lose local data because the network or printer failed.

## Deliverables (build in this order — confirm each runs before moving on)
1. **Scaffold:** electron-vite + React + TS + Tailwind v4 + **shadcn/ui** + better-sqlite3 + Drizzle. Centralized `theme.css` token system, app shell with sidebar + sync-status bar, DB init + migrations + seed, better-sqlite3 native rebuild for Electron sorted. Verify it runs.
2. Products/SKUs + Raw Materials CRUD + movements ledger.
3. Production batches (yield, batch cost, expiry, FEFO).
4. Sales (actual-revenue rule) + Clients + Orders + Deliveries + PDF invoices + payments/receivables.
5. Expenses & purchases.
6. **P&L engine** (corrected revenue + separated COGS — implement the two correctness rules).
7. Investor engine (tiers, distribution waterfall with Mangyan + Reserve, guardrail, buyback helper).
8. Dashboard + reports + CSV export.
9. Supabase sync engine + status indicator + Postgres schema/views mirror.
10. Settings, dark mode, and a UI/UX polish pass.

Start with deliverable 1 and confirm it runs before continuing. Ask before making major architectural changes to this spec.