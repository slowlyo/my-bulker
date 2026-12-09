import {
  CheckCircle2Icon,
  ClockIcon,
  DatabaseIcon,
  Loader2Icon,
  ServerIcon,
  XCircleIcon,
} from 'lucide-react'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useI18n } from '@/i18n'
import { cn } from '@/lib/utils'
import type { QueryTaskExecution } from '@/services/query-task'

const STATUS_TEXT: Record<number, string> = {
  0: '待执行',
  1: '执行中',
  2: '已完成',
  3: '执行失败',
}

// 按状态返回卡片的边框、底色与图标
function statusStyle(status: number) {
  if (status === 2) {
    return {
      card: 'border-emerald-200 bg-emerald-50/60 dark:border-emerald-900 dark:bg-emerald-950/40',
      icon: <CheckCircle2Icon className="size-3.5 text-emerald-600 dark:text-emerald-400" />,
    }
  }
  if (status === 3) {
    return {
      card: 'border-destructive/30 bg-destructive/5',
      icon: <XCircleIcon className="size-3.5 text-destructive" />,
    }
  }
  if (status === 1) {
    return {
      card: 'border-sky-200 bg-sky-50/60 dark:border-sky-900 dark:bg-sky-950/40',
      icon: <Loader2Icon className="size-3.5 animate-spin text-sky-600 dark:text-sky-400" />,
    }
  }
  return {
    card: 'border-border bg-background',
    icon: <ClockIcon className="size-3.5 text-muted-foreground" />,
  }
}

// 实例执行明细：按实例分组展示数据库卡片
export function ExecutionList({ executions }: { executions: QueryTaskExecution[] }) {
  const { t } = useI18n()
  const groups = new Map<string, QueryTaskExecution[]>()
  for (const execution of executions) {
    const name = execution.instance_name || t('未知实例')
    const group = groups.get(name)
    if (group) {
      group.push(execution)
    } else {
      groups.set(name, [execution])
    }
  }

  if (executions.length === 0) {
    return (
      <div className="flex h-24 items-center justify-center rounded-lg border text-sm text-muted-foreground">
        {t('暂无执行记录')}
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-4">
      {[...groups.entries()].map(([instanceName, items]) => {
        const failed = items.filter((item) => item.status === 3).length
        return (
          <div key={instanceName} className="flex flex-col gap-2">
            <div className="flex items-center gap-2 text-sm font-medium">
              <ServerIcon className="size-4 text-muted-foreground" />
              {instanceName}
              <span className="text-xs font-normal text-muted-foreground">
                ({t('{n} 个库', { n: items.length })}
                {failed > 0 ? t('，{n} 个失败', { n: failed }) : ''})
              </span>
            </div>

            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {items.map((execution) => {
                const style = statusStyle(execution.status)
                return (
                  <Tooltip key={execution.id}>
                    <TooltipTrigger asChild>
                      <div
                        className={cn(
                          'flex cursor-default items-center justify-between gap-2 rounded-md border px-2.5 py-1.5 text-xs',
                          style.card,
                        )}
                      >
                        <div className="flex min-w-0 items-center gap-1.5">
                          <DatabaseIcon className="size-3.5 shrink-0 text-muted-foreground" />
                          <span className="truncate font-mono font-medium">
                            {execution.database_name}
                          </span>
                        </div>
                        <div className="shrink-0">{style.icon}</div>
                      </div>
                    </TooltipTrigger>
                    <TooltipContent className="max-w-sm flex-col items-start gap-1">
                      <span className="font-mono break-all">{execution.database_name}</span>
                      <span className="text-background/70">
                        {t('实例: {instance} · 状态: {status}', {
                          instance: instanceName,
                          status: t(STATUS_TEXT[execution.status] ?? '未知'),
                        })}
                      </span>
                      {execution.status === 3 && execution.error_message && (
                        <span className="break-all text-red-300">
                          {t('错误: {message}', { message: execution.error_message })}
                        </span>
                      )}
                    </TooltipContent>
                  </Tooltip>
                )
              })}
            </div>
          </div>
        )
      })}
    </div>
  )
}
