import { useState } from 'react'
import {
  flexRender,
  getCoreRowModel,
  getFilteredRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  useReactTable,
  type ColumnDef,
  type Row,
  type SortingState
} from '@tanstack/react-table'
import { ArrowDown, ArrowUp, ChevronsUpDown, ChevronLeft, ChevronRight, Search } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow
} from '@/components/ui/table'
import { cn } from '@/lib/utils'

interface DataTableProps<TData> {
  columns: ColumnDef<TData, unknown>[]
  data: TData[]
  /** placeholder for the global search box; omit to hide search */
  searchPlaceholder?: string
  /** extra toolbar content (filters, actions) rendered right of search */
  toolbar?: React.ReactNode
  initialSorting?: SortingState
  rowClassName?: (row: TData) => string | undefined
  emptyState?: React.ReactNode
  pageSize?: number
  className?: string
}

export function DataTable<TData>({
  columns,
  data,
  searchPlaceholder,
  toolbar,
  initialSorting = [],
  rowClassName,
  emptyState,
  pageSize = 12,
  className
}: DataTableProps<TData>): React.JSX.Element {
  const [sorting, setSorting] = useState<SortingState>(initialSorting)
  const [globalFilter, setGlobalFilter] = useState('')

  const table = useReactTable({
    data,
    columns,
    state: { sorting, globalFilter },
    onSortingChange: setSorting,
    onGlobalFilterChange: setGlobalFilter,
    globalFilterFn: 'includesString',
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    initialState: { pagination: { pageSize } }
  })

  const rows = table.getRowModel().rows
  const total = table.getFilteredRowModel().rows.length
  const { pageIndex } = table.getState().pagination
  const pageCount = table.getPageCount()

  return (
    <div className={cn('space-y-3', className)}>
      {(searchPlaceholder || toolbar) && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          {searchPlaceholder ? (
            <div className="relative w-full max-w-xs">
              <Search className="text-muted-foreground absolute top-1/2 left-2.5 size-4 -translate-y-1/2" />
              <Input
                value={globalFilter}
                onChange={(e) => setGlobalFilter(e.target.value)}
                placeholder={searchPlaceholder}
                className="h-9 pl-8"
              />
            </div>
          ) : (
            <span />
          )}
          {toolbar && <div className="flex flex-wrap items-center gap-2">{toolbar}</div>}
        </div>
      )}

      <div className="bg-card overflow-hidden rounded-xl border shadow-xs">
        <div className="max-h-[calc(100vh-21rem)] overflow-auto">
          {/* first column gets extra left inset so data breathes off the card edge */}
          <Table className="[&_td:first-child]:pl-5 [&_th:first-child]:pl-5">
            <TableHeader className="bg-card sticky top-0 z-10 shadow-[inset_0_-1px_0_0_var(--color-border)]">
              {table.getHeaderGroups().map((headerGroup) => (
                <TableRow key={headerGroup.id} className="hover:bg-transparent">
                  {headerGroup.headers.map((header) => (
                    <TableHead
                      key={header.id}
                      className="text-muted-foreground h-10 text-xs font-medium tracking-wide whitespace-nowrap"
                    >
                      {header.isPlaceholder
                        ? null
                        : flexRender(header.column.columnDef.header, header.getContext())}
                    </TableHead>
                  ))}
                </TableRow>
              ))}
            </TableHeader>
            <TableBody>
              {rows.length === 0 ? (
                <TableRow className="hover:bg-transparent">
                  <TableCell colSpan={columns.length} className="h-40 text-center">
                    {emptyState ?? (
                      <p className="text-muted-foreground text-sm">
                        {globalFilter
                          ? `No results for “${globalFilter}” — try a different search.`
                          : 'No records yet.'}
                      </p>
                    )}
                  </TableCell>
                </TableRow>
              ) : (
                rows.map((row: Row<TData>) => (
                  <TableRow key={row.id} className={cn('text-[13px]', rowClassName?.(row.original))}>
                    {row.getVisibleCells().map((cell) => (
                      <TableCell key={cell.id} className="py-2.5">
                        {flexRender(cell.column.columnDef.cell, cell.getContext())}
                      </TableCell>
                    ))}
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>
      </div>

      {total > pageSize && (
        <div className="flex items-center justify-between">
          <p className="text-muted-foreground text-xs">
            {total} record{total === 1 ? '' : 's'} · page {pageIndex + 1} of {pageCount}
          </p>
          <div className="flex items-center gap-1">
            <Button
              variant="outline"
              size="icon-sm"
              onClick={() => table.previousPage()}
              disabled={!table.getCanPreviousPage()}
              aria-label="Previous page"
            >
              <ChevronLeft className="size-4" />
            </Button>
            <Button
              variant="outline"
              size="icon-sm"
              onClick={() => table.nextPage()}
              disabled={!table.getCanNextPage()}
              aria-label="Next page"
            >
              <ChevronRight className="size-4" />
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}

/** Sortable column header button. */
export function SortableHeader<TData, TValue>(props: {
  column: import('@tanstack/react-table').Column<TData, TValue>
  children: React.ReactNode
  className?: string
}): React.JSX.Element {
  const { column, children, className } = props
  const dir = column.getIsSorted()
  return (
    <button
      type="button"
      onClick={() => column.toggleSorting(dir === 'asc')}
      className={cn(
        'hover:text-foreground -ml-1 inline-flex cursor-pointer items-center gap-1 rounded px-1 py-0.5 transition-colors',
        className
      )}
    >
      {children}
      {dir === 'asc' ? (
        <ArrowUp className="size-3" />
      ) : dir === 'desc' ? (
        <ArrowDown className="size-3" />
      ) : (
        <ChevronsUpDown className="size-3 opacity-50" />
      )}
    </button>
  )
}
