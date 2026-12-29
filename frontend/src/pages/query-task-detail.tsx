import { useCallback, useEffect, useRef, useState } from 'react'
import {
  ArrowLeftIcon,
  CheckCircle2Icon,
  CodeIcon,
  DatabaseIcon,
  Loader2Icon,
  PlayIcon,
  RefreshCwIcon,
} from 'lucide-react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { SqlEditor } from '@/components/sql-editor'
import { ExecutionList } from '@/components/query-task/execution-list'
import { SqlResultPanel } from '@/components/query-task/sql-result-panel'
import { TaskStatusBadge } from '@/components/query-task/task-badges'
import { useI18n, tr } from '@/i18n'
import { cn } from '@/lib/utils'
import { formatDateTime, formatDuration } from '@/lib/format'
import {
  fetchExecutionStats,
  fetchQueryTaskDetail,
  fetchQueryTaskSQLs,
  runQueryTask,
  type ExecutionStats,
  type QueryTaskDetail,
  type QueryTaskSQLGroup,
} from '@/services/query-task'

// 按 SQL 行数估算只读编辑器高度
function sqlEditorHeight(content: string) {
  const lines = content.split('\n').length
  return `${Math.min(Math.max(lines * 20 + 16, 96), 320)}px`
}

// 单个维度的执行进度卡片
function ProgressCard({
  title,
  data,
}: {
  title: string
  data: { total: number; completed: number; failed: number; pending: number }
}) {
  const { t } = useI18n()
  const percent = data.total > 0 ? Math.round((data.completed / data.total) * 100) : 0

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center justify-between text-sm font-medium">
          <span className="flex items-center gap-2.5">
            <span className="flex size-7 items-center justify-center rounded-md border border-border/70 bg-muted/40">
              {title.includes('SQL') ? (
                <CodeIcon className="size-3.5 text-muted-foreground" />
              ) : (
                <DatabaseIcon className="size-3.5 text-muted-foreground" />
              )}
            </span>
            {title}
          </span>
          <span
            className={cn(
              'font-mono text-lg font-semibold tracking-tight',
              percent === 100 && data.failed === 0
                ? 'text-emerald-600 dark:text-emerald-400'
                : 'text-foreground',
            )}
          >
            {percent}%
          </span>
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="flex h-2 overflow-hidden rounded-full bg-muted ring-1 ring-border/50 ring-inset">
          {data.completed > 0 && (
            <div
              className="bg-emerald-500 transition-all duration-500 ease-out"
              style={{ flex: data.completed }}
            />
          )}
          {data.failed > 0 && (
            <div
              className="bg-destructive transition-all duration-500 ease-out"
              style={{ flex: data.failed }}
            />
          )}
          {data.pending > 0 && (
            <div
              className="bg-muted-foreground/20 transition-all duration-500 ease-out"
              style={{ flex: data.pending }}
            />
          )}
        </div>
        <div className="grid grid-cols-4 gap-2 border-t border-border/50 pt-3 text-xs">
          <div className="flex flex-col gap-0.5">
            <span className="text-muted-foreground">{t('总计')}</span>
            <span className="font-mono text-sm font-semibold">{data.total}</span>
          </div>
          <div className="flex flex-col gap-0.5">
            <span className="text-muted-foreground">{t('成功')}</span>
            <span className="font-mono text-sm font-semibold text-emerald-600 dark:text-emerald-400">{data.completed}</span>
          </div>
          <div className="flex flex-col gap-0.5">
            <span className="text-muted-foreground">{t('失败')}</span>
            <span className="font-mono text-sm font-semibold text-destructive">{data.failed}</span>
          </div>
          <div className="flex flex-col gap-0.5">
            <span className="text-muted-foreground">{t('待执行')}</span>
            <span className="font-mono text-sm font-semibold">{data.pending}</span>
          </div>
        </div>
      </CardContent>
    </Card>
  )
}

// 查询任务详情：概览与结果两个页签
export default function QueryTaskDetailPage() {
  const { id } = useParams()
  const { t } = useI18n()
  const taskId = Number(id)
  const [searchParams, setSearchParams] = useSearchParams()
  const [task, setTask] = useState<QueryTaskDetail>()
  const [sqls, setSqls] = useState<QueryTaskSQLGroup[]>([])
  const [stats, setStats] = useState<ExecutionStats>()
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [running, setRunning] = useState(false)
  const [refreshToken, setRefreshToken] = useState(0)
  const [activeSqlId, setActiveSqlId] = useState('')
  const [showOverviewSql, setShowOverviewSql] = useState(true)
  const autoRunRef = useRef(false)
  const prevStatusRef = useRef<number | undefined>(undefined)
  const tab = searchParams.get('tab') === 'results' ? 'results' : 'overview'

  // 并行加载任务详情、SQL 执行明细与统计
  const loadAll = useCallback(async () => {
    if (!taskId) {
      return
    }
    try {
      const [detail, sqlGroups, executionStats] = await Promise.all([
        fetchQueryTaskDetail(taskId),
        fetchQueryTaskSQLs(taskId),
        fetchExecutionStats(taskId),
      ])
      setTask(detail)
      setSqls(sqlGroups)
      setStats(executionStats)
      setError('')
    } catch (err) {
      setError(err instanceof Error ? err.message : tr('任务加载失败'))
    } finally {
      setLoading(false)
    }
  }, [taskId])

  useEffect(() => {
    void loadAll()
  }, [loadAll])

  // SQL 列表变化后回退到第一条
  useEffect(() => {
    if (sqls.length > 0 && !sqls.some((sql) => String(sql.id) === activeSqlId)) {
      setActiveSqlId(String(sqls[0].id))
    }
  }, [sqls, activeSqlId])

  // 待执行任务自动触发一次执行
  useEffect(() => {
    if (!task || task.status !== 0 || autoRunRef.current) {
      return
    }
    autoRunRef.current = true
    runQueryTask(task.id)
      .then(() => void loadAll())
      .catch(() => toast.error(tr('任务启动失败')))
  }, [task, loadAll])

  // 执行中每秒刷新一次
  useEffect(() => {
    if (task?.status !== 1) {
      return
    }
    const timer = setInterval(() => {
      void loadAll()
      setRefreshToken((value) => value + 1)
    }, 1000)
    return () => clearInterval(timer)
  }, [task?.status, loadAll])

  // 执行完成后提示
  useEffect(() => {
    if (prevStatusRef.current === 1 && task?.status === 2) {
      toast.success(tr('任务已完成'))
    }
    prevStatusRef.current = task?.status
  }, [task?.status])

  // 切换页签时保留来源参数
  function switchTab(value: string) {
    const next = new URLSearchParams(searchParams)
    if (value === 'results') {
      next.set('tab', 'results')
    } else {
      next.delete('tab')
    }
    setSearchParams(next, { replace: true })
  }

  // 手动启动或重新执行任务
  async function handleRun() {
    if (!task) {
      return
    }
    setRunning(true)
    try {
      await runQueryTask(task.id)
      toast.success(tr('任务已开始执行'))
      const next = new URLSearchParams(searchParams)
      next.delete('tab')
      setSearchParams(next, { replace: true })
      await loadAll()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : tr('任务启动失败'))
    } finally {
      setRunning(false)
    }
  }

  // 手动刷新全部数据
  function handleRefresh() {
    void loadAll()
    setRefreshToken((value) => value + 1)
  }

  if (loading) {
    return (
      <div className="flex flex-1 items-center justify-center">
        <Loader2Icon className="size-5 animate-spin text-muted-foreground" />
      </div>
    )
  }

  if (!task) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-3">
        <p className="text-sm text-muted-foreground">{error || t('任务不存在或已被删除')}</p>
        <Button variant="outline" asChild>
          <Link to="/query-task?tab=history">{t('返回列表')}</Link>
        </Button>
      </div>
    )
  }

  const runningStatus = task.status === 1
  const runLabel = runningStatus
    ? t('查询中...')
    : task.status === 2
      ? t('再次查询')
      : task.status === 3
        ? t('重新查询')
        : t('开始查询')
  const backTo =
    searchParams.get('from') === 'quick' ? '/query-task' : '/query-task?tab=history'
  const activeSql = sqls.find((sql) => String(sql.id) === activeSqlId) ?? sqls[0]
  const activeFailed = activeSql?.executions.filter((execution) => execution.status === 3).length ?? 0

  return (
    <div className="flex flex-1 flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/50 pb-4">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <Button variant="ghost" size="icon" asChild>
            <Link to={backTo}>
              <ArrowLeftIcon />
            </Link>
          </Button>
          <h1 className="truncate text-2xl font-semibold tracking-tight">{task.task_name}</h1>
          <TaskStatusBadge status={task.status} />
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" onClick={handleRefresh}>
            <RefreshCwIcon />
            {t('刷新')}
          </Button>
          <Button disabled={running || runningStatus} onClick={() => void handleRun()}>
            {running || runningStatus ? (
              <Loader2Icon className="animate-spin" />
            ) : (
              <PlayIcon />
            )}
            {runLabel}
          </Button>
        </div>
      </div>

      <Tabs value={tab} onValueChange={switchTab}>
        <TabsList>
          <TabsTrigger value="overview">{t('任务概览')}</TabsTrigger>
          <TabsTrigger value="results">{t('查询结果')}</TabsTrigger>
        </TabsList>

        <TabsContent value="overview" className="mt-4 flex flex-col gap-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-sm font-medium">{t('任务信息')}</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-4 border-t border-border/50 pt-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="flex flex-col gap-1">
                <span className="text-xs text-muted-foreground">{t('任务描述')}</span>
                <span className="truncate text-sm">{task.description || '-'}</span>
              </div>
              <div className="flex flex-col gap-1">
                <span className="text-xs text-muted-foreground">{t('创建时间')}</span>
                <span className="font-mono text-sm">{formatDateTime(task.created_at)}</span>
              </div>
              <div className="flex flex-col gap-1">
                <span className="text-xs text-muted-foreground">{t('开始时间')}</span>
                <span className="font-mono text-sm">{formatDateTime(task.started_at)}</span>
              </div>
              <div className="flex flex-col gap-1">
                <span className="text-xs text-muted-foreground">{t('完成时间 / 耗时')}</span>
                <span className="font-mono text-sm">
                  {formatDateTime(task.completed_at)} · {formatDuration(task.started_at, task.completed_at)}
                </span>
              </div>
            </CardContent>
          </Card>

          {stats && (
            <div className="grid gap-4 md:grid-cols-2">
              <ProgressCard title={t('数据库执行进度')} data={stats.db} />
              <ProgressCard title={t('SQL 执行进度')} data={stats.sql} />
            </div>
          )}

          {task.status === 2 && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/60 px-3.5 py-2.5 dark:border-emerald-900 dark:bg-emerald-950/40">
              <span className="flex items-center gap-2 text-sm text-emerald-700 dark:text-emerald-300">
                <CheckCircle2Icon className="size-4" />
                {t('查询已完成，结果数据已就绪')}
              </span>
              <Button variant="outline" size="sm" onClick={() => switchTab('results')}>
                {t('查看结果')}
              </Button>
            </div>
          )}

          {activeSql ? (
            <Card>
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Tabs value={activeSqlId} onValueChange={setActiveSqlId}>
                    <TabsList className="max-w-full overflow-x-auto">
                      {sqls.map((sql) => (
                        <TabsTrigger key={sql.id} value={String(sql.id)}>
                          SQL #{sql.sql_order}
                        </TabsTrigger>
                      ))}
                    </TabsList>
                  </Tabs>
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-muted-foreground">
                      {t('{n} 条执行记录', { n: activeSql.executions.length })}
                      {activeFailed > 0 && (
                        <span className="ml-2 text-destructive">
                          {t('{n} 个失败', { n: activeFailed })}
                        </span>
                      )}
                    </span>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setShowOverviewSql((value) => !value)}
                    >
                      <CodeIcon />
                      {showOverviewSql ? t('隐藏 SQL') : t('查看 SQL')}
                    </Button>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="flex flex-col gap-3">
                {showOverviewSql && (
                  <SqlEditor
                    value={activeSql.sql_content}
                    height={sqlEditorHeight(activeSql.sql_content)}
                    readOnly
                  />
                )}
                <ExecutionList executions={activeSql.executions} />
              </CardContent>
            </Card>
          ) : (
            <div className="flex h-32 items-center justify-center rounded-xl border text-sm text-muted-foreground">
              {t('暂无 SQL 执行记录')}
            </div>
          )}
        </TabsContent>

        <TabsContent value="results" className="mt-4">
          <SqlResultPanel sqls={sqls} refreshToken={refreshToken} />
        </TabsContent>
      </Tabs>
    </div>
  )
}
