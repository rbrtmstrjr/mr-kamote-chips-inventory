import { useCallback, useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Banknote, Boxes, PackageCheck, TriangleAlert } from 'lucide-react'
import type { InventorySummary, ProductDto, RawMaterialDto } from '@shared/domain'
import { ipc } from '@/lib/ipc'
import { formatCentavos } from '@/lib/format'
import { PageHeader } from '@/components/shared/PageHeader'
import { StatTile } from '@/components/shared/StatTile'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Skeleton } from '@/components/ui/skeleton'
import { FinishedGoodsTab } from '@/features/inventory/FinishedGoodsTab'
import { RawMaterialsTab } from '@/features/inventory/RawMaterialsTab'
import { MovementsTab } from '@/features/inventory/MovementsTab'

export default function InventoryPage(): React.JSX.Element {
  const [products, setProducts] = useState<ProductDto[] | null>(null)
  const [materials, setMaterials] = useState<RawMaterialDto[] | null>(null)
  const [summary, setSummary] = useState<InventorySummary | null>(null)
  const [refreshSignal, setRefreshSignal] = useState(0)
  const [purchaseSignal, setPurchaseSignal] = useState(0)
  const [tab, setTab] = useState('finished')
  const [searchParams, setSearchParams] = useSearchParams()

  const reload = useCallback(() => {
    ipc<ProductDto[]>('products:list').then(setProducts)
    ipc<RawMaterialDto[]>('materials:list').then(setMaterials)
    ipc<InventorySummary>('inventory:summary').then(setSummary)
    setRefreshSignal((n) => n + 1)
  }, [])

  useEffect(() => {
    reload()
  }, [reload])

  // quick-add deep link: /inventory?new=purchase
  useEffect(() => {
    if (searchParams.get('new') === 'purchase') {
      setTab('raw')
      setPurchaseSignal((n) => n + 1)
      setSearchParams({}, { replace: true })
    }
  }, [searchParams, setSearchParams])

  const loading = !products || !materials

  return (
    <div>
      <PageHeader
        title="Inventory"
        description="Finished goods, raw materials, and the full in/out ledger."
      />

      <div className="mb-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile
          icon={PackageCheck}
          label="Active SKUs"
          value={summary ? String(summary.activeProducts) : undefined}
        />
        <StatTile
          icon={Boxes}
          label="Finished stock"
          value={summary ? `${summary.finishedUnits} pcs` : undefined}
        />
        <StatTile
          icon={TriangleAlert}
          label="Low-stock materials"
          value={summary ? String(summary.lowMaterials) : undefined}
          tone={summary && summary.lowMaterials > 0 ? 'warning' : undefined}
        />
        <StatTile
          icon={Banknote}
          label="Material stock value"
          value={summary ? formatCentavos(summary.materialValueCentavos) : undefined}
        />
      </div>

      {loading ? (
        <div className="space-y-3">
          <Skeleton className="h-9 w-72" />
          <Skeleton className="h-72 rounded-xl" />
        </div>
      ) : (
        <Tabs value={tab} onValueChange={setTab}>
          <TabsList>
            <TabsTrigger value="finished">Finished goods</TabsTrigger>
            <TabsTrigger value="raw">Raw materials</TabsTrigger>
            <TabsTrigger value="ledger">Movements ledger</TabsTrigger>
          </TabsList>
          <TabsContent value="finished" className="mt-4">
            <FinishedGoodsTab products={products} onChanged={reload} />
          </TabsContent>
          <TabsContent value="raw" className="mt-4">
            <RawMaterialsTab
              materials={materials}
              onChanged={reload}
              openPurchaseSignal={purchaseSignal}
            />
          </TabsContent>
          <TabsContent value="ledger" className="mt-4">
            <MovementsTab refreshSignal={refreshSignal} />
          </TabsContent>
        </Tabs>
      )}
    </div>
  )
}

