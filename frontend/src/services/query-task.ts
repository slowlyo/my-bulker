import { apiRequest } from '@/lib/api'
import { getLocale, tr } from '@/i18n'

// 查询任务变更后广播，侧栏据此刷新最近记录
export const QUERY_TASKS_UPDATED_EVENT = 'query-tasks-updated'

export interface QueryTaskSummary {
  id: number
  task_name: string
  status: number
  created_at: string
  total_dbs: number
  failed_dbs: number
  is_favorite: boolean
}

export interface QueryTask extends QueryTaskSummary {
  updated_at: string
  description: string
  is_favorite: boolean
  total_sqls: number
  completed_sqls: number
  failed_sqls: number
  completed_dbs: number
  sql_types?: Record<string, number>
}

export interface QueryTaskDetail extends QueryTask {
  databases: string
  started_at?: string | null
  completed_at?: string | null
}

export interface QueryTaskExecution {
  id: number
  sql_id: number
  instance_id: number
  instance_name: string
  database_name: string
  status: number
  error_message: string
  result_count?: number | null
  execution_time?: number | null
  started_at?: string | null
  completed_at?: string | null
}

export interface QueryTaskSQLGroup {
  id: number
  sql_order: number
  sql_content: string
  executions: QueryTaskExecution[]
}

export interface ExecutionStats {
  db: { total: number; completed: number; failed: number; pending: number }
  sql: { total: number; completed: number; failed: number; pending: number }
}

export interface ResultSchemaField {
  name: string
  type: string
  comment: string
}

export interface QuerySQLResult {
  total: number
  items: Record<string, unknown>[] | null
  schema: string
}

export interface SQLResultParams {
  page: number
  pageSize: number
  orderBy?: string
  order?: 'ascend' | 'descend'
  filters?: Record<string, string>
}

interface QueryTaskListResponse {
  total: number
  items: QueryTask[]
}

export interface QueryTaskListParams {
  page: number
  pageSize: number
  task_name?: string
  statuses?: number[]
  is_favorite?: boolean
  sql_types?: string[]
  sortOrder?: 'asc' | 'desc'
}

export interface TaskDatabase {
  instance_id: number
  database_name: string
}

export interface CreateQueryTaskPayload {
  task_name: string
  description: string
  instance_ids: number[]
  database_mode: 'include' | 'exclude'
  selected_dbs: TaskDatabase[]
  sql_content: string
}

export interface SQLValidation {
  valid: boolean
  error?: string
}

// 获取侧栏查询任务，可切换最近任务或收藏任务
export function fetchRecentQueryTasks(pageSize = 5, favoritesOnly = false) {
  const search = new URLSearchParams({
    page: '1',
    pageSize: String(pageSize),
    sort_field: 'created_at',
    sort_order: 'desc',
  })
  if (favoritesOnly) {
    search.set('is_favorite', 'true')
  }
  return apiRequest<QueryTaskListResponse>(`/api/query-tasks?${search.toString()}`)
}

// 分页查询历史任务，支持名称、状态与收藏筛选
export function fetchQueryTasks(params: QueryTaskListParams) {
  const search = new URLSearchParams({
    page: String(params.page),
    pageSize: String(params.pageSize),
    sort_field: 'created_at',
    sort_order: params.sortOrder ?? 'desc',
  })
  if (params.task_name) {
    search.set('task_name', params.task_name)
  }
  for (const status of params.statuses ?? []) {
    search.append('status', String(status))
  }
  if (params.is_favorite) {
    search.set('is_favorite', 'true')
  }
  for (const type of params.sql_types ?? []) {
    search.append('sql_type', type)
  }
  return apiRequest<QueryTaskListResponse>(`/api/query-tasks?${search.toString()}`)
}

// 创建查询任务
export function createQueryTask(payload: CreateQueryTaskPayload) {
  return apiRequest<QueryTask>('/api/query-tasks', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

// 启动查询任务
export function runQueryTask(id: number) {
  return apiRequest<void>(`/api/query-tasks/${id}/run`, { method: 'POST' })
}

// 批量删除查询任务
export function deleteQueryTasks(ids: number[]) {
  return apiRequest<void>('/api/query-tasks', {
    method: 'DELETE',
    body: JSON.stringify({ task_ids: ids }),
  })
}

// 切换任务收藏状态
export function toggleFavorite(id: number) {
  return apiRequest<void>(`/api/query-tasks/${id}/toggle-favorite`, { method: 'POST' })
}

// 校验 SQL 语句合法性
export function validateSQL(sql: string) {
  return apiRequest<SQLValidation>('/api/sql/validate', {
    method: 'POST',
    body: JSON.stringify({ sql }),
  })
}

// 获取任务详情
export function fetchQueryTaskDetail(id: number) {
  return apiRequest<QueryTaskDetail>(`/api/query-tasks/${id}`)
}

// 获取任务下所有 SQL 及其执行明细
export function fetchQueryTaskSQLs(id: number) {
  return apiRequest<QueryTaskSQLGroup[]>(`/api/query-tasks/${id}/sqls/executions`)
}

// 获取任务执行统计
export function fetchExecutionStats(id: number) {
  return apiRequest<ExecutionStats>(`/api/query-tasks/${id}/execution-stats`)
}

// 拼接结果表查询参数
function buildResultQuery(params: SQLResultParams) {
  const search = new URLSearchParams({
    page: String(params.page),
    page_size: String(params.pageSize),
  })
  if (params.orderBy) {
    search.set('order_by', params.orderBy)
  }
  if (params.order) {
    search.set('order', params.order)
  }
  for (const [field, value] of Object.entries(params.filters ?? {})) {
    if (value.trim()) {
      search.set(field, value.trim())
    }
  }
  return search.toString()
}

// 查询结果表数据
export function fetchSQLResult(sqlId: number, params: SQLResultParams) {
  return apiRequest<QuerySQLResult>(
    `/api/query-tasks/sqls/${sqlId}/results?${buildResultQuery(params)}`,
  )
}

// 导出结果表 CSV
export function exportSQLResult(sqlId: number, params: SQLResultParams) {
  return fetch(`/api/query-tasks/sqls/${sqlId}/export?${buildResultQuery(params)}`, {
    headers: { 'X-Lang': getLocale() },
  }).then(
    (res) => {
      if (!res.ok) {
        throw new Error(tr('导出失败'))
      }
      return res.blob()
    },
  )
}
