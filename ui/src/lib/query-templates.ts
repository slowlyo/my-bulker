export interface TemplateDatabase {
  instance_id: number
  database_name: string
}

export interface QueryTemplateValues {
  description: string
  instanceIds: number[]
  mode: 'include' | 'exclude'
  selectedDbs: TemplateDatabase[]
  sql: string
}

export interface QueryTemplate {
  name: string
  color: string
  createdAt: string
  values: QueryTemplateValues
}

const STORAGE_KEY = 'my-bulker.query-templates'
const LEGACY_STORAGE_KEY = 'queryTaskTemplates'

interface LegacyTemplate {
  name?: string
  color?: string
  createdAt?: string
  values?: {
    instance_ids?: number[]
    database_mode?: string
    selected_dbs?: TemplateDatabase[]
    sql_content?: string
  }
}

// 兼容旧版 UI 的模板存储格式
function migrateLegacyTemplates(): QueryTemplate[] {
  try {
    const raw = localStorage.getItem(LEGACY_STORAGE_KEY)
    if (!raw) {
      return []
    }
    const parsed = JSON.parse(raw) as LegacyTemplate[]
    if (!Array.isArray(parsed)) {
      return []
    }
    return parsed
      .filter((item) => item?.name)
      .map((item) => ({
        name: item.name as string,
        color: item.color || TEMPLATE_COLORS[0],
        createdAt: item.createdAt || '',
        values: {
          description: '',
          instanceIds: item.values?.instance_ids ?? [],
          mode: item.values?.database_mode === 'exclude' ? 'exclude' : 'include',
          selectedDbs: item.values?.selected_dbs ?? [],
          sql: item.values?.sql_content ?? '',
        },
      }))
  } catch {
    return []
  }
}

// 模板预设色，浅色背景便于区分且不干扰阅读
export const TEMPLATE_COLORS = [
  '#f3f4f6',
  '#dcfce7',
  '#e0f2fe',
  '#ffedd5',
  '#f3e8ff',
  '#fee2e2',
  '#fef9c3',
  '#ccfbf1',
  '#fae8ff',
  '#f1f5f9',
]

// 根据背景色返回高对比度文字颜色
export function getContrastTextColor(color?: string) {
  if (!color || !color.startsWith('#')) {
    return 'inherit'
  }

  let hex = color.slice(1)
  if (hex.length === 3) {
    hex = hex
      .split('')
      .map((char) => char + char)
      .join('')
  }
  if (hex.length !== 6) {
    return 'inherit'
  }

  const red = parseInt(hex.slice(0, 2), 16)
  const green = parseInt(hex.slice(2, 4), 16)
  const blue = parseInt(hex.slice(4, 6), 16)
  const yiq = (red * 299 + green * 587 + blue * 114) / 1000
  return yiq < 140 ? '#ffffff' : '#1f2937'
}

// 读取本地保存的查询模板，按创建时间倒序，并迁移旧版模板
export function loadQueryTemplates(): QueryTemplate[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    let templates: QueryTemplate[] = []
    if (raw) {
      const parsed = JSON.parse(raw) as QueryTemplate[]
      if (Array.isArray(parsed)) {
        templates = parsed
          .filter((item) => item && typeof item.name === 'string' && item.values)
          .map((item) => ({
            ...item,
            color: item.color || TEMPLATE_COLORS[0],
            createdAt: item.createdAt || '',
          }))
      }
    }

    const legacy = migrateLegacyTemplates().filter(
      (item) => !templates.some((existing) => existing.name === item.name),
    )
    if (legacy.length > 0) {
      templates = [...templates, ...legacy]
      saveQueryTemplates(templates)
    }

    return templates.sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  } catch {
    return []
  }
}

// 持久化查询模板
export function saveQueryTemplates(templates: QueryTemplate[]) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(templates))
}
