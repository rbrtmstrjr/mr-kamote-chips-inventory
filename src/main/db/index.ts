import { mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import Database from 'better-sqlite3'
import { drizzle, type BetterSQLite3Database } from 'drizzle-orm/better-sqlite3'
import { app } from 'electron'
import * as schema from './schema'
import { MIGRATIONS } from './migrations'
import { runSeed, type SeedReport } from './seed'

export type AppDb = BetterSQLite3Database<typeof schema>

export interface DbContext {
  db: AppDb
  sqlite: Database.Database
  dbPath: string
  seedReport: SeedReport
}

let ctx: DbContext | null = null

export function getDb(): DbContext {
  if (!ctx) throw new Error('Database not initialized — call initDatabase() first')
  return ctx
}

export function initDatabase(): DbContext {
  if (ctx) return ctx

  const dbPath = process.env.KAMOTE_DB_PATH ?? join(app.getPath('userData'), 'kamote-chips.db')
  mkdirSync(dirname(dbPath), { recursive: true })

  const sqlite = new Database(dbPath)
  sqlite.pragma('journal_mode = WAL')
  sqlite.pragma('foreign_keys = ON')

  applyMigrations(sqlite)

  const db = drizzle(sqlite, { schema })
  const seedReport = runSeed(db)

  ctx = { db, sqlite, dbPath, seedReport }
  return ctx
}

function applyMigrations(sqlite: Database.Database): void {
  sqlite.exec(`CREATE TABLE IF NOT EXISTS schema_migrations (
    version INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    applied_at TEXT NOT NULL
  )`)

  const appliedRow = sqlite
    .prepare('SELECT COALESCE(MAX(version), 0) AS v FROM schema_migrations')
    .get() as { v: number }

  for (const migration of MIGRATIONS) {
    if (migration.version <= appliedRow.v) continue
    const apply = sqlite.transaction(() => {
      sqlite.exec(migration.sql)
      sqlite
        .prepare('INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)')
        .run(migration.version, migration.name, new Date().toISOString())
    })
    apply()
    console.log(`[db] applied migration v${migration.version} (${migration.name})`)
  }
}

export function closeDatabase(): void {
  if (ctx) {
    ctx.sqlite.close()
    ctx = null
  }
}
