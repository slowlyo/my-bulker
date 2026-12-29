import { useCallback, useEffect, useState } from 'react'
import {
  ArrowDownIcon,
  ArrowUpIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  EyeIcon,
  FilterXIcon,
  Loader2Icon,
  SearchIcon,
  StarIcon,
  Trash2Icon,
  XIcon,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import { toast } from 'sonner'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Progress } from '@/components/ui/progress'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { useI18n } from '@/i18n'
import { cn } from '@/lib/utils'
import { SqlTypeBadges, SQL_TYPE_OPTIONS, TaskStatusBadge } from './task-badges'
import { MultiSelectFilter } from './filter-multi-select'
import {
  deleteQueryTasks,
  fetchQueryTasks,
  QUERY_TASKS_UPDATED_EVENT,
  toggleFavorite,
  type QueryTask,
} from '@/services/query-task'

const PAGE_SIZES = [10, 20, 50, 100]

const STATUS_OPTIONS = [
  { value: '0', label: '待执行' },
  { value: '1', label: '执行中' },
  { value: '2', label: '已完成' },
  { value: '3', label: '失败' },
]

// 格式化任务创建时间
function formatDateTime(value: string, intlLocale: string) {
  const date = new Date(value)
  return Number.isNaN(date.getTime())
    ? '-'
    : date.toLocaleString(intlLocale, { hour12: false })
}

// 历史任务列表：筛选、收藏、进度与批量删除
export function TaskHistory() {
  const [items, setItems] = useState<QueryTask[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(20)
  const [search, setSearch] = useState('')
  const [query, setQuery] = useState('')
  const [statuses, setStatuses] = useState<string[]>([])
  const [sqlTypes, setSqlTypes] = useState<string[]>([])
  const [favoritesOnly, setFavoritesOnly] = useState(false)
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc')
  const [reloadToken, setReloadToken] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set())
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const { t, intlLocale } = useI18n()

  const refresh = useCallback(() => setReloadToken((value) => value + 1), [])

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const result = await fetchQueryTasks({
        page,
        pageSize,
        task_name: query || undefined,
        statuses: statuses.length > 0 ? statuses.map(Number) : undefined,
        is_favorite: favoritesOnly || undefined,
        sql_types: sqlTypes.length > 0 ? sqlTypes : undefined,
        sortOrder,
      })
      setItems(result.items)
      setTotal(result.total)
      setSelectedIds(new Set())
    } catch (err) {
      setError(err instanceof Error ? err.message : t('任务加载失败'))
    } finally {
      setLoading(false)
    }
  }, [page, pageSize, query, statuses, sqlTypes, favoritesOnly, sortOrder, reloadToken])

  useEffect(() => {
    void load()
  }, [load])

  // 应用搜索关键词并回到第一页
  function applySearch() {
    setPage(1)
    setQuery(search.trim())
    refresh()
  }

  // 清空任务名输入与已应用的搜索条件
  function clearSearch() {
    setSearch('')
    setPage(1)
    setQuery('')
  }

  // 一键重置全部筛选条件
  function clearFilters() {
    setSearch('')
    setQuery('')
    setStatuses([])
    setSqlTypes([])
    setFavoritesOnly(false)
    setPage(1)
  }

  // 切换收藏状态
  async function handleFavorite(task: QueryTask) {
    try {
      await toggleFavorite(task.id)
      toast.success(t(task.is_favorite ? '已取消收藏' : '已收藏'))
      refresh()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('操作失败'))
    }
  }

  // 批量删除任务
  async function confirmDelete() {
    setDeleting(true)
    try {
      await deleteQueryTasks([...selectedIds])
      toast.success(t('删除成功'))
      setDeleteOpen(false)
      setSelectedIds(new Set())
      window.dispatchEvent(new Event(QUERY_TASKS_UPDATED_EVENT))
      refresh()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('删除失败'))
    } finally {
      setDeleting(false)
    }
  }

  const allSelected = items.length > 0 && items.every((item) => selectedIds.has(item.id))
  const someSelected = items.some((item) => selectedIds.has(item.id))
  const totalPages = Math.max(1, Math.ceil(total / pageSize))
  const hasActiveFilters =
    search !== '' || query !== '' || statuses.length > 0 || sqlTypes.length > 0 || favoritesOnly

  return (
    <div className="flex flex-col gap-4">
      <div className="surface-card overflow-hidden rounded-xl">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 bg-muted/25 px-3 py-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-64">
              <SearchIcon className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                className="h-8 rounded-lg border-border/80 bg-background pr-8 pl-8 shadow-none"
                placeholder={t('搜索任务名称，回车筛选')}
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    applySearch()
                  }
                  if (event.key === 'Escape') {
                    clearSearch()
                  }
                }}
              />
              {(search || query) && (
                <button
                  type="button"
                  title={t('清空搜索')}
                  onClick={clearSearch}
                  className="absolute top-1/2 right-1.5 flex size-5 -translate-y-1/2 cursor-pointer items-center justify-center rounded-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                >
                  <XIcon className="size-3.5" />
                </button>
              )}
            </div>
          <MultiSelectFilter
            allLabel={t('全部状态')}
            options={STATUS_OPTIONS.map((option) => ({
              value: option.value,
              label: t(option.label),
            }))}
            selected={statuses}
            onChange={(values) => {
              setStatuses(values)
              setPage(1)
            }}
            contentClassName="w-44"
          />
          <MultiSelectFilter
            allLabel={t('全部类型')}
            options={SQL_TYPE_OPTIONS.map((type) => ({ value: type, label: type }))}
            selected={sqlTypes}
            onChange={(values) => {
              setSqlTypes(values)
              setPage(1)
            }}
            searchable
            searchPlaceholder={t('搜索类型')}
            emptyLabel={t('无匹配类型')}
            className="w-36"
            contentClassName="w-64"
          />
          <ToggleGroup
            type="single"
            variant="outline"
            spacing={0}
            className="rounded-lg bg-background"
            value={favoritesOnly ? 'favorites' : 'all'}
            onValueChange={(value) => {
              if (value) {
                setFavoritesOnly(value === 'favorites')
                setPage(1)
              }
            }}
          >
            <ToggleGroupItem value="all" className="h-8 px-2.5 text-xs">
              {t('全部任务')}
            </ToggleGroupItem>
            <ToggleGroupItem value="favorites" className="h-8 px-2.5 text-xs">
              {t('我的收藏')}
            </ToggleGroupItem>
          </ToggleGroup>
        </div>
        <div className="flex items-center gap-2">
          {hasActiveFilters && (
            <Button
              variant="ghost"
              size="sm"
              className="h-8 gap-1.5 px-2 text-muted-foreground hover:text-foreground"
              onClick={clearFilters}
            >
              <FilterXIcon className="size-3.5" />
              {t('重置筛选')}
            </Button>
          )}
          {selectedIds.size > 0 && (
            <div className="flex items-center gap-2 text-sm">
              <span className="text-muted-foreground">
                {t('已选 {n} 项', { n: selectedIds.size })}
              </span>
              <Button
                variant="destructive"
                size="sm"
                disabled={deleting}
                onClick={() => setDeleteOpen(true)}
              >
                <Trash2Icon />
                {t('批量删除')}
              </Button>
              <Button variant="ghost" size="sm" onClick={() => setSelectedIds(new Set())}>
                {t('取消选择')}
              </Button>
            </div>
          )}
        </div>
        </div>
        <Table>
          <TableHeader className="bg-muted/20">
            <TableRow>
              <TableHead className="w-10">
                <Checkbox
                  aria-label={t('全选')}
                  checked={allSelected ? true : someSelected ? 'indeterminate' : false}
                  onCheckedChange={(checked) =>
                    setSelectedIds(checked ? new Set(items.map((item) => item.id)) : new Set())
                  }
                />
              </TableHead>
              <TableHead className="w-8" />
              <TableHead>{t('任务')}</TableHead>
              <TableHead>{t('SQL 类型')}</TableHead>
              <TableHead>{t('状态')}</TableHead>
              <TableHead className="w-48">{t('进度')}</TableHead>
              <TableHead>
                <Button
                  variant="ghost"
                  size="sm"
                  className="-ml-2 h-7 gap-1 px-2 font-medium text-muted-foreground"
                  onClick={() => {
                    setSortOrder((value) => (value === 'desc' ? 'asc' : 'desc'))
                    setPage(1)
                  }}
                >
                  {t('创建时间')}
                  {sortOrder === 'desc' ? (
                    <ArrowDownIcon className="size-3.5" />
                  ) : (
                    <ArrowUpIcon className="size-3.5" />
                  )}
                </Button>
              </TableHead>
              <TableHead className="w-16 text-right">{t('操作')}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading && (
              <TableRow>
                <TableCell colSpan={8} className="h-32 text-center text-muted-foreground">
                  <Loader2Icon className="mx-auto mb-2 size-4 animate-spin" />
                  {t('加载中')}
                </TableCell>
              </TableRow>
            )}
            {!loading && error && (
              <TableRow>
                <TableCell colSpan={8} className="h-32 text-center">
                  <p className="text-muted-foreground">{error}</p>
                  <Button variant="outline" size="sm" className="mt-2" onClick={refresh}>
                    {t('重试')}
                  </Button>
                </TableCell>
              </TableRow>
            )}
            {!loading && !error && items.length === 0 && (
              <TableRow>
                <TableCell colSpan={8} className="h-32 text-center text-muted-foreground">
                  {t('暂无查询任务')}
                </TableCell>
              </TableRow>
            )}
            {!loading &&
              !error &&
              items.map((task) => {
                const checked = selectedIds.has(task.id)
                const failed = task.failed_dbs > 0 || task.failed_sqls > 0
                const done = task.completed_dbs + task.failed_dbs
                const percent = task.total_dbs > 0 ? Math.round((done / task.total_dbs) * 100) : 0
                return (
                  <TableRow key={task.id} data-state={checked ? 'selected' : undefined}>
                    <TableCell>
                      <Checkbox
                        aria-label={t('选择 {name}', { name: task.task_name })}
                        checked={checked}
                        onCheckedChange={(value) => {
                          setSelectedIds((prev) => {
                            const next = new Set(prev)
                            if (value) {
                              next.add(task.id)
                            } else {
                              next.delete(task.id)
                            }
                            return next
                          })
                        }}
                      />
                    </TableCell>
                    <TableCell>
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            className={cn(
                              'text-muted-foreground',
                              task.is_favorite && 'text-amber-500 hover:text-amber-500',
                            )}
                            onClick={() => void handleFavorite(task)}
                          >
                            <StarIcon className={task.is_favorite ? 'fill-current' : undefined} />
                          </Button>
                        </TooltipTrigger>
                        <TooltipContent>
                          {t(task.is_favorite ? '取消收藏' : '收藏')}
                        </TooltipContent>
                      </Tooltip>
                    </TableCell>
                    <TableCell className="max-w-[260px]">
                      <div className="flex flex-col">
                        <Link
                          to={`/query-task/detail/${task.id}`}
                          className="truncate font-medium hover:underline"
                        >
                          {task.task_name}
                        </Link>
                        {task.description && (
                          <span className="truncate text-xs text-muted-foreground">
                            {task.description}
                          </span>
                        )}
                      </div>
                    </TableCell>
                    <TableCell>
                      <SqlTypeBadges types={task.sql_types} />
                    </TableCell>
                    <TableCell>
                      <TaskStatusBadge status={task.status} />
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-col gap-1">
                        <div className="flex justify-between text-xs text-muted-foreground">
                          <span>
                            {t('库 {completed}/{total}', {
                              completed: task.completed_dbs,
                              total: task.total_dbs,
                            })}
                          </span>
                          <span>
                            SQL {task.completed_sqls}/{task.total_sqls}
                          </span>
                        </div>
                        <Progress value={percent} className="h-1.5" />
                        {failed && (
                          <span className="text-xs text-destructive">
                            {t('{dbs} 个库、{sqls} 条 SQL 失败', {
                              dbs: task.failed_dbs,
                              sqls: task.failed_sqls,
                            })}
                          </span>
                        )}
                      </div>
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {formatDateTime(task.created_at, intlLocale)}
                    </TableCell>
                    <TableCell className="text-right">
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Button variant="ghost" size="icon-sm" asChild>
                            <Link to={`/query-task/detail/${task.id}`}>
                              <EyeIcon />
                            </Link>
                          </Button>
                        </TooltipTrigger>
                        <TooltipContent>{t('查看详情')}</TooltipContent>
                      </Tooltip>
                    </TableCell>
                  </TableRow>
                )
              })}
          </TableBody>
        </Table>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 bg-muted/15 px-4 py-2.5">
          <span className="text-xs text-muted-foreground">
            {t('共 {n} 条', { n: total })}
          </span>
          <div className="flex items-center gap-2">
            <Select
              value={String(pageSize)}
              onValueChange={(value) => {
                setPageSize(Number(value))
                setPage(1)
              }}
            >
              <SelectTrigger className="h-8 w-32 rounded-lg border-border/80 bg-background shadow-none">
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
      </div>

      <AlertDialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t('删除选中的 {n} 个任务？', { n: selectedIds.size })}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {t('任务、执行记录与结果数据表都会一并删除，无法恢复。')}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>{t('取消')}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={deleting}
              onClick={(event) => {
                event.preventDefault()
                void confirmDelete()
              }}
            >
              {deleting && <Loader2Icon className="animate-spin" />}
              {t('删除')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
