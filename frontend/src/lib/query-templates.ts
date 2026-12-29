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
  id: number
  name: string
  color: string
  createdAt: string
  updatedAt: string
  values: QueryTemplateValues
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
