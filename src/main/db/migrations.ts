/**
 * Embedded SQL migrations, applied in order inside a transaction.
 * Versions already applied are recorded in `schema_migrations`.
 * Keep this file in lockstep with schema.ts.
 */

export interface Migration {
  version: number
  name: string
  sql: string
}

const COMMON = `
  id TEXT PRIMARY KEY,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted INTEGER NOT NULL DEFAULT 0,
  dirty INTEGER NOT NULL DEFAULT 1`

export const MIGRATIONS: Migration[] = [
  {
    version: 1,
    name: 'initial-schema',
    sql: `
CREATE TABLE IF NOT EXISTS app_settings (${COMMON},
  key TEXT NOT NULL UNIQUE,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS products (${COMMON},
  name TEXT NOT NULL,
  base TEXT NOT NULL,
  flavor TEXT NOT NULL,
  pack_size TEXT NOT NULL,
  barcode TEXT,
  cost_centavos INTEGER NOT NULL DEFAULT 0,
  price_centavos INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS raw_materials (${COMMON},
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  unit TEXT NOT NULL,
  stock_qty REAL NOT NULL DEFAULT 0,
  unit_cost_centavos INTEGER NOT NULL DEFAULT 0,
  reorder_level REAL NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS production_batches (${COMMON},
  batch_no TEXT NOT NULL,
  product_id TEXT NOT NULL REFERENCES products(id),
  qty_produced INTEGER NOT NULL,
  qty_remaining INTEGER NOT NULL,
  production_date TEXT NOT NULL,
  expiry_date TEXT,
  batch_cost_centavos INTEGER NOT NULL DEFAULT 0,
  cost_per_unit_centavos INTEGER NOT NULL DEFAULT 0,
  notes TEXT
);
CREATE INDEX IF NOT EXISTS idx_batches_product ON production_batches(product_id);
CREATE INDEX IF NOT EXISTS idx_batches_expiry ON production_batches(expiry_date);

CREATE TABLE IF NOT EXISTS batch_materials (${COMMON},
  batch_id TEXT NOT NULL REFERENCES production_batches(id),
  raw_material_id TEXT NOT NULL REFERENCES raw_materials(id),
  qty_used REAL NOT NULL,
  unit_cost_centavos INTEGER NOT NULL DEFAULT 0,
  line_cost_centavos INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_batch_materials_batch ON batch_materials(batch_id);

CREATE TABLE IF NOT EXISTS stock_movements (${COMMON},
  type TEXT NOT NULL,
  item_type TEXT NOT NULL,
  product_id TEXT,
  raw_material_id TEXT,
  batch_id TEXT,
  qty REAL NOT NULL,
  direction INTEGER NOT NULL,
  unit_cost_centavos INTEGER,
  reason TEXT,
  ref_type TEXT,
  ref_id TEXT,
  movement_date TEXT NOT NULL,
  user TEXT NOT NULL DEFAULT 'owner'
);
CREATE INDEX IF NOT EXISTS idx_movements_product ON stock_movements(product_id);
CREATE INDEX IF NOT EXISTS idx_movements_material ON stock_movements(raw_material_id);
CREATE INDEX IF NOT EXISTS idx_movements_date ON stock_movements(movement_date);

CREATE TABLE IF NOT EXISTS clients (${COMMON},
  name TEXT NOT NULL,
  contact TEXT,
  address TEXT,
  notes TEXT
);

CREATE TABLE IF NOT EXISTS orders (${COMMON},
  order_no TEXT NOT NULL,
  client_id TEXT NOT NULL REFERENCES clients(id),
  status TEXT NOT NULL DEFAULT 'draft',
  order_date TEXT NOT NULL,
  notes TEXT
);
CREATE INDEX IF NOT EXISTS idx_orders_client ON orders(client_id);

CREATE TABLE IF NOT EXISTS order_items (${COMMON},
  order_id TEXT NOT NULL REFERENCES orders(id),
  product_id TEXT NOT NULL REFERENCES products(id),
  qty INTEGER NOT NULL,
  unit_price_centavos INTEGER NOT NULL,
  line_total_centavos INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_order_items_order ON order_items(order_id);

CREATE TABLE IF NOT EXISTS deliveries (${COMMON},
  delivery_no TEXT NOT NULL,
  client_id TEXT NOT NULL REFERENCES clients(id),
  order_id TEXT,
  sale_id TEXT,
  delivery_date TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  notes TEXT
);
CREATE INDEX IF NOT EXISTS idx_deliveries_client ON deliveries(client_id);

CREATE TABLE IF NOT EXISTS delivery_items (${COMMON},
  delivery_id TEXT NOT NULL REFERENCES deliveries(id),
  product_id TEXT NOT NULL REFERENCES products(id),
  qty INTEGER NOT NULL,
  unit_price_centavos INTEGER NOT NULL,
  line_total_centavos INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_delivery_items_delivery ON delivery_items(delivery_id);

CREATE TABLE IF NOT EXISTS sales (${COMMON},
  sale_no TEXT NOT NULL,
  channel TEXT NOT NULL,
  client_id TEXT,
  delivery_id TEXT,
  sale_date TEXT NOT NULL,
  total_centavos INTEGER NOT NULL DEFAULT 0,
  cogs_centavos INTEGER NOT NULL DEFAULT 0,
  payment_status TEXT NOT NULL DEFAULT 'paid',
  notes TEXT
);
CREATE INDEX IF NOT EXISTS idx_sales_date ON sales(sale_date);
CREATE INDEX IF NOT EXISTS idx_sales_client ON sales(client_id);

CREATE TABLE IF NOT EXISTS sale_items (${COMMON},
  sale_id TEXT NOT NULL REFERENCES sales(id),
  product_id TEXT NOT NULL REFERENCES products(id),
  qty INTEGER NOT NULL,
  unit_price_centavos INTEGER NOT NULL,
  line_total_centavos INTEGER NOT NULL,
  cogs_centavos INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_sale_items_sale ON sale_items(sale_id);

CREATE TABLE IF NOT EXISTS payments (${COMMON},
  client_id TEXT,
  sale_id TEXT,
  amount_centavos INTEGER NOT NULL,
  method TEXT NOT NULL DEFAULT 'cash',
  payment_date TEXT NOT NULL,
  notes TEXT
);
CREATE INDEX IF NOT EXISTS idx_payments_client ON payments(client_id);
CREATE INDEX IF NOT EXISTS idx_payments_sale ON payments(sale_id);

CREATE TABLE IF NOT EXISTS expense_categories (${COMMON},
  name TEXT NOT NULL,
  grp TEXT NOT NULL,
  is_cogs INTEGER NOT NULL DEFAULT 0,
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS expenses (${COMMON},
  category_id TEXT NOT NULL REFERENCES expense_categories(id),
  description TEXT NOT NULL,
  expense_date TEXT NOT NULL,
  amount_centavos INTEGER NOT NULL,
  vendor TEXT,
  notes TEXT
);
CREATE INDEX IF NOT EXISTS idx_expenses_date ON expenses(expense_date);
CREATE INDEX IF NOT EXISTS idx_expenses_category ON expenses(category_id);

CREATE TABLE IF NOT EXISTS investor_tiers (${COMMON},
  tier_no INTEGER NOT NULL,
  name TEXT NOT NULL,
  min_investment_centavos INTEGER NOT NULL,
  equity_bps INTEGER NOT NULL,
  term_months INTEGER,
  perks TEXT,
  description TEXT
);

CREATE TABLE IF NOT EXISTS investors (${COMMON},
  name TEXT NOT NULL,
  contact TEXT,
  tier_id TEXT NOT NULL REFERENCES investor_tiers(id),
  equity_bps INTEGER NOT NULL,
  join_date TEXT NOT NULL,
  term_start TEXT NOT NULL,
  term_end TEXT,
  status TEXT NOT NULL DEFAULT 'active',
  notes TEXT
);

CREATE TABLE IF NOT EXISTS investments (${COMMON},
  investor_id TEXT NOT NULL REFERENCES investors(id),
  amount_centavos INTEGER NOT NULL,
  invest_date TEXT NOT NULL,
  notes TEXT
);
CREATE INDEX IF NOT EXISTS idx_investments_investor ON investments(investor_id);

CREATE TABLE IF NOT EXISTS distribution_runs (${COMMON},
  month TEXT NOT NULL,
  net_profit_centavos INTEGER NOT NULL,
  mangyan_bps INTEGER NOT NULL DEFAULT 500,
  reserve_bps INTEGER NOT NULL DEFAULT 500,
  status TEXT NOT NULL DEFAULT 'draft',
  notes TEXT
);
CREATE INDEX IF NOT EXISTS idx_distribution_runs_month ON distribution_runs(month);

CREATE TABLE IF NOT EXISTS profit_distributions (${COMMON},
  run_id TEXT NOT NULL REFERENCES distribution_runs(id),
  party_type TEXT NOT NULL,
  investor_id TEXT,
  share_bps INTEGER NOT NULL,
  amount_centavos INTEGER NOT NULL,
  paid INTEGER NOT NULL DEFAULT 0,
  paid_date TEXT,
  notes TEXT
);
CREATE INDEX IF NOT EXISTS idx_profit_distributions_run ON profit_distributions(run_id);
`
  },
  {
    version: 2,
    name: 'local-state',
    sql: `
-- Machine-local operational state & secrets. NEVER synced to Supabase:
-- sync bookkeeping, Supabase credentials, owner PIN hash.
CREATE TABLE IF NOT EXISTS local_state (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
INSERT OR IGNORE INTO local_state (key, value)
  SELECT key, value FROM app_settings WHERE key = 'owner_pin_hash';
DELETE FROM app_settings WHERE key = 'owner_pin_hash';
`
  },
  {
    version: 3,
    name: 'sales-channel-to-method',
    sql: `
-- The sale 'channel' now means fulfillment method: pickup | delivery.
-- Convert legacy values (stall / online) recorded before the refactor so old
-- sales render with the new method badges. Mark dirty so they re-sync.
UPDATE sales
  SET channel = 'pickup',
      updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now'),
      dirty = 1
  WHERE channel IN ('stall', 'online');
`
  },
  {
    version: 4,
    name: 'payroll',
    sql: `
CREATE TABLE IF NOT EXISTS workers (${COMMON},
  name TEXT NOT NULL,
  role TEXT,
  daily_rate_centavos INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS payroll_entries (${COMMON},
  worker_id TEXT NOT NULL REFERENCES workers(id),
  pay_date TEXT NOT NULL,
  period_label TEXT,
  amount_centavos INTEGER NOT NULL,
  expense_id TEXT,
  notes TEXT
);
CREATE INDEX IF NOT EXISTS idx_payroll_worker ON payroll_entries(worker_id);
CREATE INDEX IF NOT EXISTS idx_payroll_date ON payroll_entries(pay_date);
`
  },
  {
    version: 5,
    name: 'worker-rate-type-and-employment',
    sql: `
-- A worker's rate can be daily or monthly, and they can be full- or part-time.
ALTER TABLE workers RENAME COLUMN daily_rate_centavos TO rate_centavos;
ALTER TABLE workers ADD COLUMN rate_type TEXT NOT NULL DEFAULT 'daily';
ALTER TABLE workers ADD COLUMN employment_type TEXT NOT NULL DEFAULT 'fulltime';
`
  },
  {
    version: 6,
    name: 'product-image',
    sql: `
-- Product photo: only the local filename is stored; the (resized) image file
-- lives on disk under userData/product-images to keep the DB small.
ALTER TABLE products ADD COLUMN image_path TEXT;
`
  },
  {
    version: 7,
    name: 'investor-image',
    sql: `
-- Investor photo: same scheme as products — DB holds only the filename, the
-- resized image lives on disk under userData/product-images.
ALTER TABLE investors ADD COLUMN image_path TEXT;
`
  },
  {
    version: 8,
    name: 'worker-image',
    sql: `
-- Worker photo: same local-filename scheme as products/investors.
ALTER TABLE workers ADD COLUMN image_path TEXT;
`
  }
]
