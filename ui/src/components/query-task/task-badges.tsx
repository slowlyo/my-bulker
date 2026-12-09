import { Badge } from '@/components/ui/badge'
import { useI18n } from '@/i18n'
import { cn } from '@/lib/utils'

const TASK_STATUS: Record<number, { label: string; dot: string }> = {
  0: { label: '待执行', dot: 'bg-muted-foreground/40' },
  1: { label: '执行中', dot: 'bg-sky-500 animate-pulse' },
  2: { label: '已完成', dot: 'bg-emerald-500' },
  3: { label: '失败', dot: 'bg-destructive' },
}

// 不同 SQL 类型使用不同配色，便于快速识别
const SQL_TYPE_STYLES: Record<string, string> = {
  SELECT: 'border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-800 dark:bg-blue-950/50 dark:text-blue-300',
  INSERT:
    'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300',
  UPDATE:
    'border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-300',
  DELETE:
    'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-300',
  REPLACE:
    'border-teal-200 bg-teal-50 text-teal-700 dark:border-teal-800 dark:bg-teal-950/50 dark:text-teal-300',
  CREATE:
    'border-violet-200 bg-violet-50 text-violet-700 dark:border-violet-800 dark:bg-violet-950/50 dark:text-violet-300',
  ALTER:
    'border-indigo-200 bg-indigo-50 text-indigo-700 dark:border-indigo-800 dark:bg-indigo-950/50 dark:text-indigo-300',
  DROP: 'border-red-200 bg-red-50 text-red-700 dark:border-red-800 dark:bg-red-950/50 dark:text-red-300',
  TRUNCATE:
    'border-orange-200 bg-orange-50 text-orange-700 dark:border-orange-800 dark:bg-orange-950/50 dark:text-orange-300',
  RENAME:
    'border-fuchsia-200 bg-fuchsia-50 text-fuchsia-700 dark:border-fuchsia-800 dark:bg-fuchsia-950/50 dark:text-fuchsia-300',
  SHOW: 'border-cyan-200 bg-cyan-50 text-cyan-700 dark:border-cyan-800 dark:bg-cyan-950/50 dark:text-cyan-300',
  DESC: 'border-cyan-200 bg-cyan-50 text-cyan-700 dark:border-cyan-800 dark:bg-cyan-950/50 dark:text-cyan-300',
  DESCRIBE:
    'border-cyan-200 bg-cyan-50 text-cyan-700 dark:border-cyan-800 dark:bg-cyan-950/50 dark:text-cyan-300',
  EXPLAIN:
    'border-cyan-200 bg-cyan-50 text-cyan-700 dark:border-cyan-800 dark:bg-cyan-950/50 dark:text-cyan-300',
  WITH: 'border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-800 dark:bg-blue-950/50 dark:text-blue-300',
}

const SQL_TYPE_DEFAULT = 'border-border bg-muted text-muted-foreground'

// 历史任务筛选可用的 SQL 类型
export const SQL_TYPE_OPTIONS = Object.keys(SQL_TYPE_STYLES)

// 任务状态徽标
export function TaskStatusBadge({ status }: { status: number }) {
  const { t } = useI18n()
  const item = TASK_STATUS[status] ?? TASK_STATUS[0]

  return (
    <Badge variant="outline" className="gap-1.5 font-normal">
      <span className={cn('size-1.5 rounded-full', item.dot)} />
      {t(item.label)}
    </Badge>
  )
}

// SQL 类型分布徽标
export function SqlTypeBadges({ types }: { types?: Record<string, number> }) {
  const entries = Object.entries(types ?? {})
  if (entries.length === 0) {
    return <span className="text-muted-foreground">-</span>
  }

  return (
    <div className="flex flex-wrap gap-1">
      {entries.map(([type, count]) => (
        <Badge
          key={type}
          variant="outline"
          className={cn('gap-1 font-mono font-normal', SQL_TYPE_STYLES[type.toUpperCase()] ?? SQL_TYPE_DEFAULT)}
        >
          {type}
          <span className="opacity-60">×{count}</span>
        </Badge>
      ))}
    </div>
  )
}
