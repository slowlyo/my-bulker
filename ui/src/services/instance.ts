import { apiRequest } from '@/lib/api'

// 实例新增、编辑、删除或导入后广播，供查询页等订阅方刷新选项
export const INSTANCES_UPDATED_EVENT = 'instances-updated'

export interface InstanceParamsItem {
  [key: string]: string
}

export interface Instance {
  id: number
  created_at: string
  updated_at: string
  name: string
  host: string
  port: number
  username: string
  version: string
  params: InstanceParamsItem[]
  remark: string
  sync_interval: number
  last_sync_at: string | null
}

export interface InstanceOption {
  value: number
  label: string
}

interface InstanceListResponse {
  total: number
  items: Instance[]
}

export interface InstanceListParams {
  page: number
  pageSize: number
}

export interface InstancePayload {
  name: string
  host: string
  port: number
  username: string
  password?: string
  params: InstanceParamsItem[]
  remark: string
}

export interface TestConnectionPayload {
  host: string
  port: number
  username: string
  password: string
  params: InstanceParamsItem[]
}

export interface ImportSummary {
  succeeded: number
  failed: number
  skipped: number
  errors: string[]
}

// 分页查询实例
export function fetchInstances(params: InstanceListParams) {
  const search = new URLSearchParams({
    page: String(params.page),
    pageSize: String(params.pageSize),
  })
  return apiRequest<InstanceListResponse>(`/api/instances?${search.toString()}`)
}

// 创建实例
export function createInstance(payload: InstancePayload) {
  return apiRequest<Instance>('/api/instances', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

// 更新实例
export function updateInstance(id: number, payload: InstancePayload) {
  return apiRequest<Instance>(`/api/instances/${id}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  })
}

// 删除单个实例
export function deleteInstance(id: number) {
  return apiRequest<void>(`/api/instances/${id}`, { method: 'DELETE' })
}

// 测试数据库连接
export function testConnection(payload: TestConnectionPayload) {
  return apiRequest<void>('/api/instances/test-connection', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

// 同步实例下的数据库信息
export function syncDatabases(ids: number[]) {
  return apiRequest<void>('/api/instances/sync-databases', {
    method: 'POST',
    body: JSON.stringify({ instance_ids: ids }),
  })
}

// 获取实例密码，仅在用户主动点击时调用
export function fetchInstancePassword(id: number) {
  return apiRequest<{ password: string }>(`/api/instances/${id}/password`)
}

// 导出实例配置，ids 为空时导出全部
export function exportInstances(ids: number[]) {
  return apiRequest<unknown>('/api/instances/export', {
    method: 'POST',
    body: JSON.stringify({ instance_ids: ids }),
  })
}

// 导入实例配置
export function importInstances(file: File) {
  const formData = new FormData()
  formData.append('file', file)
  return apiRequest<ImportSummary>('/api/instances/import', {
    method: 'POST',
    body: formData,
  })
}

// 获取实例下拉选项，用于查询任务选择目标实例
export function fetchInstanceOptions() {
  return apiRequest<InstanceOption[]>('/api/instances/options')
}
