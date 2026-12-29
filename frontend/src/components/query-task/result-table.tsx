import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  DownloadIcon,
  FilterXIcon,
  Loader2Icon,
  Maximize2Icon,
  Minimize2Icon,
  RefreshCwIcon,
} from 'lucide-react'
import {
  AllCommunityModule,
  ModuleRegistry,
  colorSchemeDark,
  themeQuartz,
  type ColDef,
} from 'ag-grid-community'
import { useTheme } from 'next-themes'
import { AgGridReact } from 'ag-grid-react'
import { AG_GRID_LOCALE_CN, AG_GRID_LOCALE_EN } from '@ag-grid-community/locale'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useI18n } from '@/i18n'
import {
  exportSQLResult,
  fetchSQLResult,
  type QuerySQLResult,
  type ResultSchemaField,
} from '@/services/query-task'

ModuleRegistry.registerModules([AllCommunityModule])

const PAGE_SIZES = [50, 100, 500, 1000]

// 网格内建文案随界面语言切换，保证筛选面板与分页控件同语言
const GRID_LOCALES = {
  zh: AG_GRID_LOCALE_CN,
  en: AG_GRID_LOCALE_EN,
}

// 与 shadcn 中性色对齐的网格主题，外框交给页面容器统一绘制
const GRID_THEME = themeQuartz.withParams({
  accentColor: '#171717',
  fontFamily: 'inherit',
  borderRadius: 0,
  wrapperBorderRadius: 0,
  wrapperBorder: false,
  borderColor: 'var(--border)',
})

// 深色主题基于 AG Grid 官方深色配色，只保留字体与圆角风格
const GRID_THEME_DARK = themeQuartz.withPart(colorSchemeDark).withParams({
  fontFamily: 'inherit',
  borderRadius: 0,
  wrapperBorderRadius: 0,
  wrapperBorder: false,
  borderColor: 'var(--border)',
})

interface ResultTableProps {
  sqlId: number
  sqlOrder: number
  refreshToken: number
}

interface SortState {
  field: string
  order: 'ascend' | 'descend'
}

// 去掉表名前缀，仅在安全情况下简化列名
function normalizeFieldName(name: string) {
  const trimmed = name.trim()
  if (!trimmed.includes('.')) {
    return trimmed
  }
  if (/[\s()+\-*/%<>=!,'"]/.test(trimmed)) {
    return trimmed
  }
  const parts = trimmed.split('.').map((part) => part.replace(/`/g, '').trim())
  if (parts.some((part) => !part)) {
    return trimmed
  }
  return parts[parts.length - 1]
}

// 把 AG Grid 文本筛选模型转换为后端查询参数
function buildFilters(model: Record<string, unknown>) {
  const filters: Record<string, string> = {}
  for (const [field, value] of Object.entries(model)) {
    const filter = value as { filterType?: string; filter?: string }
    if (filter?.filterType === 'text' && filter.filter) {
      filters[field === 'source' ? 'query_task_execution_database_name' : field] = filter.filter
    }
  }
  return filters
}

// 查询结果表格，使用 AG Grid 提供筛选、排序、列宽调整与虚拟滚动
export function ResultTable({ sqlId, sqlOrder, refreshToken }: ResultTableProps) {
  const { resolvedTheme } = useTheme()
  const { t, locale } = useI18n()
  const [result, setResult] = useState<QuerySQLResult>()
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(50)
  const [reloadToken, setReloadToken] = useState(0)
  const [filterCount, setFilterCount] = useState(0)
  const [exporting, setExporting] = useState(false)
  const [fullscreen, setFullscreen] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)
  const gridRef = useRef<AgGridReact<Record<string, unknown>>>(null)
  const filterModelRef = useRef<Record<string, unknown>>({})
  const sortRef = useRef<SortState | undefined>(undefined)

  // 拉取当前页结果，筛选与排序从 AG Grid 状态读取
  const fetchData = useCallback(
    async (targetPage: number, targetSize: number) => {
      setLoading(true)
      setError('')
      try {
        const filters = buildFilters(filterModelRef.current)
        const data = await fetchSQLResult(sqlId, {
          page: targetPage,
          pageSize: targetSize,
          orderBy: sortRef.current?.field,
          order: sortRef.current?.order,
          filters,
        })
        setResult(data)
        setFilterCount(Object.keys(filters).length)
      } catch (err) {
        setError(err instanceof Error ? err.message : t('结果加载失败'))
      } finally {
        setLoading(false)
      }
    },
    [sqlId, refreshToken],
  )

  useEffect(() => {
    void fetchData(page, pageSize)
  }, [fetchData, page, pageSize, reloadToken])

  // 同步全屏状态
  useEffect(() => {
    const handler = () => setFullscreen(!!document.fullscreenElement)
    document.addEventListener('fullscreenchange', handler)
    return () => document.removeEventListener('fullscreenchange', handler)
  }, [])

  const items = result?.items ?? []
  const total = result?.total ?? 0

  // 网格文案按当前界面语言组装，分页相关标签使用统一译文
  const gridLocale = useMemo(
    () => ({
      ...(locale.startsWith('zh') ? GRID_LOCALES.zh : GRID_LOCALES.en),
      pageSizeSelectorLabel: t('每页条数：'),
      footerTotal: t('总计'),
    }),
    [locale, t],
  )

  const columnDefs = useMemo<ColDef<Record<string, unknown>>[]>(() => {
    if (!result?.schema) {
      return []
    }
    let fields: ResultSchemaField[] = []
    try {
      fields = (JSON.parse(result.schema) as { fields: ResultSchemaField[] }).fields ?? []
    } catch {
      return []
    }

    const dataFields = fields.filter((field) => !field.name.startsWith('query_task_execution_'))
    const nameCount: Record<string, number> = {}
    for (const field of dataFields) {
      const display = normalizeFieldName(field.name)
      nameCount[display] = (nameCount[display] ?? 0) + 1
    }

    const sourceColumn: ColDef<Record<string, unknown>> = {
      headerName: t('来源'),
      colId: 'source',
      pinned: 'left',
      lockPinned: true,
      width: 200,
      valueGetter: (params) => {
        const instance = params.data?.query_task_execution_instance_name || '-'
        const database = params.data?.query_task_execution_database_name || '-'
        return `${instance} / ${database}`
      },
    }

    const dataColumns: ColDef<Record<string, unknown>>[] = dataFields.map((field) => {
      const display = normalizeFieldName(field.name)
      return {
        headerName: nameCount[display] > 1 ? field.name : display,
        field: field.name,
        suppressMovable: true,
      }
    })

    return [sourceColumn, ...dataColumns]
  }, [result?.schema, t])

  // 筛选变化后从头加载
  function handleFilterChanged() {
    filterModelRef.current = gridRef.current?.api.getFilterModel() ?? {}
    setPage(1)
    setReloadToken((value) => value + 1)
  }

  // 只取第一个排序列，和后端单字段排序保持一致
  function handleSortChanged() {
    const sorted = gridRef.current?.api.getColumnState().filter((column) => column.sort)
    const first = sorted?.[0]
    sortRef.current = first?.colId
      ? {
          field:
            first.colId === 'source'
              ? 'query_task_execution_database_name'
              : first.colId,
          order: first.sort === 'asc' ? 'ascend' : 'descend',
        }
      : undefined
    setPage(1)
    setReloadToken((value) => value + 1)
  }

  // 清空全部筛选与排序
  function resetFilters() {
    gridRef.current?.api.setFilterModel(null)
    gridRef.current?.api.applyColumnState({ defaultState: { sort: null } })
    filterModelRef.current = {}
    sortRef.current = undefined
    setFilterCount(0)
    setPage(1)
    setReloadToken((value) => value + 1)
  }

  // 导出当前筛选与排序下的全部结果
  async function handleExport() {
    setExporting(true)
    try {
      const blob = await exportSQLResult(sqlId, {
        page: 1,
        pageSize,
        orderBy: sortRef.current?.field,
        order: sortRef.current?.order,
        filters: buildFilters(filterModelRef.current),
      })
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `SQL_${sqlOrder}_results.csv`
      document.body.appendChild(link)
      link.click()
      link.remove()
      URL.revokeObjectURL(url)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('导出失败'))
    } finally {
      setExporting(false)
    }
  }

  // 自动调整非固定列宽度
  function autoSizeColumns() {
    const api = gridRef.current?.api
    if (!api) {
      return
    }
    const columns = api.getColumns()?.filter((column) => !column.isPinned())
    if (columns && columns.length > 0) {
      api.autoSizeColumns(columns)
    }
  }

  // 切换表格全屏
  function toggleFullscreen() {
    if (document.fullscreenElement) {
      void document.exitFullscreen()
    } else {
      void containerRef.current?.requestFullscreen()
    }
  }

  const totalPages = Math.max(1, Math.ceil(total / pageSize))

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="text-sm text-muted-foreground">
            {t('共 {n} 条', { n: total })}
          </span>
          {filterCount > 0 && (
            <span className="text-xs text-muted-foreground">
              {t('已筛选 {n} 列', { n: filterCount })}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          <Button variant="ghost" size="sm" onClick={resetFilters}>
            <FilterXIcon />
            {t('重置筛选')}
          </Button>
          <Button variant="outline" size="sm" onClick={autoSizeColumns}>
            {t('自动列宽')}
          </Button>
          <Button variant="outline" size="icon-sm" onClick={toggleFullscreen}>
            {fullscreen ? <Minimize2Icon /> : <Maximize2Icon />}
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setReloadToken((value) => value + 1)}
            disabled={loading}
          >
            <RefreshCwIcon className={loading ? 'animate-spin' : undefined} />
            {t('刷新')}
          </Button>
          <Button variant="outline" size="sm" onClick={() => void handleExport()} disabled={exporting}>
            {exporting ? <Loader2Icon className="animate-spin" /> : <DownloadIcon />}
            {t('导出 CSV')}
          </Button>
        </div>
      </div>

      <div
        ref={containerRef}
        className={
          fullscreen
            ? 'relative h-screen overflow-hidden bg-background'
            : 'surface-card relative h-[560px] overflow-hidden rounded-xl'
        }
      >
        {fullscreen && (
          <div className="absolute top-2 right-2 z-20 flex items-center gap-1 rounded-md border bg-background/95 p-1 shadow-sm">
            <Button variant="ghost" size="sm" onClick={autoSizeColumns}>
              {t('自动列宽')}
            </Button>
            <Button variant="ghost" size="sm" onClick={resetFilters}>
              {t('重置')}
            </Button>
            <Button variant="ghost" size="icon-sm" onClick={toggleFullscreen}>
              <Minimize2Icon />
            </Button>
          </div>
        )}
        {result?.schema && (
          <AgGridReact<Record<string, unknown>>
            ref={gridRef}
            theme={resolvedTheme === 'dark' ? GRID_THEME_DARK : GRID_THEME}
            rowData={items}
            columnDefs={columnDefs}
            localeText={gridLocale}
            rowHeight={36}
            headerHeight={38}
            animateRows
            enableCellTextSelection
            ensureDomOrder
            suppressCellFocus
            defaultColDef={{
              sortable: true,
              filter: 'agTextColumnFilter',
              filterParams: { defaultOption: 'contains' },
              resizable: true,
              flex: 1,
              minWidth: 120,
            }}
            onFilterChanged={handleFilterChanged}
            onSortChanged={handleSortChanged}
            overlayNoRowsTemplate={`<span style="font-size:13px;color:var(--muted-foreground)">${t('暂无结果数据')}</span>`}
          />
        )}

        {loading && (
          <div className="absolute inset-0 flex items-center justify-center bg-background/60 animate-in fade-in-0 duration-150">
            <Loader2Icon className="size-5 animate-spin text-muted-foreground" />
          </div>
        )}
        {!loading && error && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-background/80 animate-in fade-in-0 duration-150">
            <p className="text-sm text-muted-foreground">{error}</p>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setReloadToken((value) => value + 1)}
            >
              {t('重试')}
            </Button>
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-end gap-2">
        <Select
          value={String(pageSize)}
          onValueChange={(value) => {
            setPageSize(Number(value))
            setPage(1)
          }}
        >
          <SelectTrigger className="h-8 w-36">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {PAGE_SIZES.map((size) => (
              <SelectItem key={size} value={String(size)}>
                {t('{n} 条/页', { n: size })}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button
          variant="outline"
          size="icon-sm"
          disabled={page <= 1 || loading}
          onClick={() => setPage((value) => Math.max(1, value - 1))}
        >
          <ChevronLeftIcon />
        </Button>
        <span className="text-sm text-muted-foreground">
          {page} / {totalPages}
        </span>
        <Button
          variant="outline"
          size="icon-sm"
          disabled={page >= totalPages || loading}
          onClick={() => setPage((value) => value + 1)}
        >
          <ChevronRightIcon />
        </Button>
      </div>
    </div>
  )
}
