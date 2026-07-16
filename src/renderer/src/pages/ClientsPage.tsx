import { useCallback, useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import { HandCoins, Receipt, Truck, Users } from 'lucide-react'
import type { ClientDto, ProductDto, ReceivableDto, SaleDto, SalesFilter } from '@shared/domain'
import { ipc } from '@/lib/ipc'
import { formatCentavos } from '@/lib/format'
import { PageHeader } from '@/components/shared/PageHeader'
import { StatTile } from '@/components/shared/StatTile'
import { ConfirmDialog } from '@/components/shared/ConfirmDialog'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { ClientFormDialog } from '@/features/sales/ClientFormDialog'
import { ClientHistoryDialog } from '@/features/sales/ClientHistoryDialog'
import { ClientPaymentDialog } from '@/features/sales/ClientPaymentDialog'
import { SaleFormDialog } from '@/features/sales/SaleFormDialog'
import { PaymentDialog } from '@/features/sales/OrderDeliveryDialogs'
import { InvoicePreviewDialog } from '@/features/sales/InvoicePreviewDialog'
import { ClientsTab, ReceivablesTab, SalesTab } from '@/features/sales/tabs'

export default function ClientsPage(): React.JSX.Element {
  const [clients, setClients] = useState<ClientDto[] | null>(null)
  const [sales, setSales] = useState<SaleDto[]>([])
  const [receivables, setReceivables] = useState<ReceivableDto[]>([])
  const [products, setProducts] = useState<ProductDto[]>([])
  const [tab, setTab] = useState('sales')
  const [searchParams, setSearchParams] = useSearchParams()

  // dialog state
  const [clientFormOpen, setClientFormOpen] = useState(false)
  const [editingClient, setEditingClient] = useState<ClientDto | null>(null)
  const [historyClient, setHistoryClient] = useState<ClientDto | null>(null)
  const [payingClient, setPayingClient] = useState<ClientDto | null>(null)
  const [deletingClient, setDeletingClient] = useState<ClientDto | null>(null)
  const [saleFormOpen, setSaleFormOpen] = useState(false)
  const [receiptSale, setReceiptSale] = useState<SaleDto | null>(null)
  const [payingSale, setPayingSale] = useState<SaleDto | null>(null)

  const reload = useCallback(() => {
    ipc<ClientDto[]>('clients:list').then(setClients)
    ipc<SaleDto[], SalesFilter>('sales:list', {}).then(setSales)
    ipc<ReceivableDto[]>('receivables:list').then(setReceivables)
    ipc<ProductDto[]>('products:list').then(setProducts)
  }, [])

  useEffect(() => {
    reload()
  }, [reload])

  useEffect(() => {
    if (searchParams.get('new') === 'sale') {
      setTab('sales')
      setSaleFormOpen(true)
      setSearchParams({}, { replace: true })
    }
  }, [searchParams, setSearchParams])

  const totalReceivables = receivables.reduce((s, r) => s + r.balanceCentavos, 0)
  const monthKey = new Date().toISOString().slice(0, 7)
  const monthSales = sales.filter((s) => s.saleDate.startsWith(monthKey))
  const salesThisMonth = monthSales.reduce((sum, s) => sum + s.totalCentavos, 0)
  const deliveriesThisMonth = monthSales.filter((s) => s.channel === 'delivery').length

  const loading = clients === null

  return (
    <div>
      <PageHeader
        title="Sales & Clients"
        description="Record sales (pickup or delivery), print receipts, and track clients and utang."
      />

      <div className="mb-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile icon={Receipt} label="Sales this month" value={formatCentavos(salesThisMonth)} />
        <StatTile
          icon={HandCoins}
          label="Outstanding utang"
          value={formatCentavos(totalReceivables)}
          tone={totalReceivables > 0 ? 'warning' : undefined}
        />
        <StatTile icon={Truck} label="Deliveries this month" value={String(deliveriesThisMonth)} />
        <StatTile
          icon={Users}
          label="Clients"
          value={clients ? String(clients.length) : undefined}
        />
      </div>

      {loading ? (
        <div className="space-y-3">
          <Skeleton className="h-9 w-96" />
          <Skeleton className="h-72 rounded-xl" />
        </div>
      ) : (
        <Tabs value={tab} onValueChange={setTab}>
          <TabsList>
            <TabsTrigger value="sales">Sales</TabsTrigger>
            <TabsTrigger value="clients">Clients</TabsTrigger>
            <TabsTrigger value="receivables">
              Receivables
              {receivables.length > 0 && (
                <span className="bg-destructive ml-1 inline-flex min-w-[1.25rem] items-center justify-center rounded-full px-1.5 py-0.5 text-[10.5px] font-semibold text-white tabular-nums">
                  {receivables.length}
                </span>
              )}
            </TabsTrigger>
          </TabsList>

          <TabsContent value="sales" className="mt-4">
            <SalesTab
              sales={sales}
              onNew={() => setSaleFormOpen(true)}
              onPay={setPayingSale}
              onReceipt={setReceiptSale}
            />
          </TabsContent>
          <TabsContent value="clients" className="mt-4">
            <ClientsTab
              clients={clients}
              onNew={() => {
                setEditingClient(null)
                setClientFormOpen(true)
              }}
              onHistory={setHistoryClient}
              onPayment={setPayingClient}
              onEdit={(c) => {
                setEditingClient(c)
                setClientFormOpen(true)
              }}
              onDelete={setDeletingClient}
            />
          </TabsContent>
          <TabsContent value="receivables" className="mt-4">
            <ReceivablesTab
              receivables={receivables}
              onPay={(r) => {
                const sale = sales.find((s) => s.id === r.saleId)
                if (sale) setPayingSale(sale)
              }}
            />
          </TabsContent>
        </Tabs>
      )}

      {/* dialogs */}
      <ClientFormDialog
        open={clientFormOpen}
        onOpenChange={setClientFormOpen}
        client={editingClient}
        onSaved={reload}
      />
      <ClientHistoryDialog
        client={historyClient}
        onOpenChange={(o) => !o && setHistoryClient(null)}
      />
      <ClientPaymentDialog
        client={payingClient}
        onOpenChange={(o) => !o && setPayingClient(null)}
        onSaved={reload}
      />
      <SaleFormDialog
        open={saleFormOpen}
        onOpenChange={setSaleFormOpen}
        products={products}
        clients={clients ?? []}
        onSaved={reload}
      />
      <InvoicePreviewDialog
        open={!!receiptSale}
        onOpenChange={(o) => !o && setReceiptSale(null)}
        sale={receiptSale}
      />
      <PaymentDialog
        open={!!payingSale}
        onOpenChange={(o) => !o && setPayingSale(null)}
        sale={payingSale}
        onSaved={reload}
      />
      <ConfirmDialog
        open={!!deletingClient}
        onOpenChange={(o) => !o && setDeletingClient(null)}
        title={`Delete ${deletingClient?.name}?`}
        description="Their sales history stays, but they disappear from pickers (soft delete)."
        confirmLabel="Delete client"
        destructive
        onConfirm={async () => {
          if (!deletingClient) return
          try {
            await ipc<void, { id: string }>('clients:delete', { id: deletingClient.id })
            toast.success(`Deleted ${deletingClient.name}`)
            setDeletingClient(null)
            reload()
          } catch (err) {
            toast.error('Could not delete', {
              description: err instanceof Error ? err.message : undefined
            })
          }
        }}
      />
    </div>
  )
}
