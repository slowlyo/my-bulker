import { apiRequest } from '@/lib/api'
import {
  TEMPLATE_COLORS,
  type QueryTemplate,
  type QueryTemplateValues,
  type TemplateDatabase,
} from '@/lib/query-templates'

const STORAGE_KEY = 'my-bulker.query-templates'
const LEGACY_STORAGE_KEY = 'queryTaskTemplates'
const BACKUP_STORAGE_KEY = 'my-bulker.query-templates.migrated'

interface BackendQueryTemplate {
  id: number
  created_at: string
  updated_at: string
  name: string
  color: string
  description: string
  instance_ids: number[]
  database_mode: string
  selected_dbs: TemplateDatabase[]
  sql_content: string
}

interface BackendQueryTemplatePayload {
  name: string
  color: string
  description: string
  instance_ids: number[]
  database_mode: 'include' | 'exclude'
  selected_dbs: TemplateDatabase[]
  sql_content: string
}

export interface QueryTemplateInput {
  name: string
  color: string
  values: QueryTemplateValues
}

// 后端模板结构转换为界面沿用的 values 结构
function mapTemplate(item: BackendQueryTemplate): QueryTemplate {
  return {
    id: item.id,
    name: item.name,
    color: item.color || TEMPLATE_COLORS[0],
    createdAt: item.created_at || '',
    updatedAt: item.updated_at || '',
    values: {
      description: item.description || '',
      instanceIds: item.instance_ids ?? [],
      mode: item.database_mode === 'exclude' ? 'exclude' : 'include',
      selectedDbs: item.selected_dbs ?? [],
      sql: item.sql_content || '',
    },
  }
}

// 界面模板结构转换为后端请求体
function toPayload(input: QueryTemplateInput): BackendQueryTemplatePayload {
  return {
    name: input.name,
    color: input.color,
    description: input.values.description,
    instance_ids: input.values.instanceIds,
    database_mode: input.values.mode,
    selected_dbs: input.values.selectedDbs,
    sql_content: input.values.sql,
  }
}

// 读取旧版本地模板，转换为后端导入格式
function readLegacyPayloads(): BackendQueryTemplatePayload[] {
  const keys = [STORAGE_KEY, LEGACY_STORAGE_KEY]
  const collected = new Map<string, BackendQueryTemplatePayload>()
  for (const key of keys) {
    try {
      const raw = localStorage.getItem(key)
      if (!raw) {
        continue
      }
      const parsed = JSON.parse(raw) as Array<Record<string, unknown>>
      if (!Array.isArray(parsed)) {
        continue
      }
      for (const item of parsed) {
        const name = typeof item?.name === 'string' ? item.name.trim() : ''
        if (!name || collected.has(name)) {
          continue
        }
        const values = (item.values ?? {}) as Record<string, unknown>
        const rawInstanceIds = values.instanceIds ?? values.instance_ids
        const rawSelectedDbs = values.selectedDbs ?? values.selected_dbs
        const rawMode = values.mode ?? values.database_mode
        const rawSql = values.sql ?? values.sql_content
        collected.set(name, {
          name,
          color: typeof item.color === 'string' ? item.color : TEMPLATE_COLORS[0],
          description: typeof values.description === 'string' ? values.description : '',
          instance_ids: Array.isArray(rawInstanceIds) ? (rawInstanceIds as number[]) : [],
          database_mode: rawMode === 'exclude' ? 'exclude' : 'include',
          selected_dbs: Array.isArray(rawSelectedDbs)
            ? (rawSelectedDbs as TemplateDatabase[])
            : [],
          sql_content: typeof rawSql === 'string' ? rawSql : '',
        })
      }
    } catch {
      // 损坏的本地存储直接跳过，不影响后端模板加载
    }
  }
  return [...collected.values()]
}

// 将旧版本地模板一次性导入后端，成功后保留备份并清理旧存储
export async function importLegacyQueryTemplates() {
  const payloads = readLegacyPayloads()
  if (payloads.length === 0) {
    return
  }
  await apiRequest('/api/query-templates/import', {
    method: 'POST',
    body: JSON.stringify({ templates: payloads }),
  })
  try {
    localStorage.setItem(BACKUP_STORAGE_KEY, JSON.stringify(payloads))
    localStorage.removeItem(STORAGE_KEY)
    localStorage.removeItem(LEGACY_STORAGE_KEY)
  } catch {
    // 存储清理失败不影响后端已导入的数据
  }
}

// 查询全部查询模板
export async function fetchQueryTemplates() {
  const items = await apiRequest<BackendQueryTemplate[]>('/api/query-templates')
  return items.map(mapTemplate).sort((a, b) => b.createdAt.localeCompare(a.createdAt))
}

// 创建查询模板
export async function createQueryTemplate(input: QueryTemplateInput) {
  const item = await apiRequest<BackendQueryTemplate>('/api/query-templates', {
    method: 'POST',
    body: JSON.stringify(toPayload(input)),
  })
  return mapTemplate(item)
}

// 更新查询模板
export async function updateQueryTemplate(id: number, input: QueryTemplateInput) {
  const item = await apiRequest<BackendQueryTemplate>(`/api/query-templates/${id}`, {
    method: 'PUT',
    body: JSON.stringify(toPayload(input)),
  })
  return mapTemplate(item)
}

// 删除查询模板
export function deleteQueryTemplate(id: number) {
  return apiRequest<void>(`/api/query-templates/${id}`, { method: 'DELETE' })
}
