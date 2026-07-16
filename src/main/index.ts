import { join } from 'node:path'
import { app, shell, BrowserWindow, dialog } from 'electron'
import { initDatabase, closeDatabase } from './db'
import { registerCoreIpc } from './ipc'
import { registerInventoryIpc } from './domains/inventory'
import { registerMediaIpc } from './domains/media'
import { registerProductionIpc } from './domains/production'
import { registerSalesIpc } from './domains/sales'
import { registerInvoiceIpc } from './domains/invoice'
import { registerExpensesIpc } from './domains/expenses'
import { registerPayrollIpc } from './domains/payroll'
import { registerPnlIpc } from './domains/pnl'
import { registerInvestorsIpc } from './domains/investors'
import { registerDashboardIpc } from './domains/dashboard'
import { registerSyncIpc, startAutoSync } from './domains/sync'
import { registerAuthIpc } from './domains/auth'
import { runSelfTest } from './selftest'
import { runDemoSeed } from './demo'

const isDev = !!process.env.ELECTRON_RENDERER_URL

function createWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 1400,
    height: 880,
    minWidth: 1120,
    minHeight: 700,
    show: false,
    autoHideMenuBar: true,
    title: 'Mr. Kamote Chips',
    backgroundColor: '#f7f5f2',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false,
      contextIsolation: true,
      nodeIntegration: false
    }
  })

  win.on('ready-to-show', () => win.show())

  win.webContents.setWindowOpenHandler((details) => {
    shell.openExternal(details.url)
    return { action: 'deny' }
  })

  const query = new URLSearchParams()
  if (process.env.KAMOTE_THEME) query.set('theme', process.env.KAMOTE_THEME)
  if (process.env.KAMOTE_UNLOCKED === '1') query.set('unlocked', '1')
  const search = query.size > 0 ? `?${query.toString()}` : ''
  const startRoute = process.env.KAMOTE_ROUTE ? `#${process.env.KAMOTE_ROUTE}` : ''
  if (isDev) {
    win.loadURL(process.env.ELECTRON_RENDERER_URL! + search + startRoute)
  } else {
    win.loadFile(join(__dirname, '../renderer/index.html'), {
      search: search || undefined,
      hash: process.env.KAMOTE_ROUTE ?? undefined
    })
  }
  return win
}

// Dev/test: allow a second instance (own KAMOTE_DB_PATH) next to the real app.
const gotLock =
  process.env.KAMOTE_SECOND_INSTANCE === '1' ? true : app.requestSingleInstanceLock()
if (!gotLock) {
  app.quit()
} else {
  app.on('second-instance', () => {
    const [win] = BrowserWindow.getAllWindows()
    if (win) {
      if (win.isMinimized()) win.restore()
      win.focus()
    }
  })

  app.whenReady().then(() => {
    try {
      const { dbPath, seedReport } = initDatabase()
      console.log(`[db] ready at ${dbPath}`)
      console.log(
        `[db] seed report — settings:+${seedReport.settings} products:+${seedReport.products} ` +
          `materials:+${seedReport.rawMaterials} expenseCats:+${seedReport.expenseCategories} ` +
          `tiers:+${seedReport.investorTiers} pinCreated:${seedReport.pinCreated}`
      )
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      dialog.showErrorBox(
        'Database error',
        `The local database could not be opened.\n\n${message}\n\nYour data is safe — nothing was deleted. Please restart the app; if this keeps happening, contact support.`
      )
      app.quit()
      return
    }

    if (process.env.KAMOTE_SELFTEST === '1') {
      void runSelfTest().then((ok) => app.exit(ok ? 0 : 1))
      return
    }

    if (process.env.KAMOTE_DEMO === '1') {
      try {
        const report = runDemoSeed()
        console.log('[demo]', JSON.stringify(report))
        app.exit(0)
      } catch (err) {
        console.error('[demo] failed:', err instanceof Error ? err.stack : err)
        app.exit(1)
      }
      return
    }

    registerCoreIpc()
    registerInventoryIpc()
    registerMediaIpc()
    registerProductionIpc()
    registerSalesIpc()
    registerInvoiceIpc()
    registerExpensesIpc()
    registerPayrollIpc()
    registerPnlIpc()
    registerInvestorsIpc()
    registerDashboardIpc()
    registerSyncIpc()
    registerAuthIpc()
    startAutoSync()
    createWindow()

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow()
    })
  })

  app.on('window-all-closed', () => {
    // In selftest mode the hidden PDF-render window comes and goes — the run
    // ends via app.exit() in runSelfTest, not here.
    if (process.env.KAMOTE_SELFTEST === '1') return
    closeDatabase()
    app.quit()
  })
}
