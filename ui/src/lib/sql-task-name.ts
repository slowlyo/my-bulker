import { tr } from '@/i18n'

// SQL 标识符：普通单词、双引号、反引号、方括号，可用于 schema.table 形式
const IDENTIFIER = '(?:"[^"]+"|`[^`]+`|\\[[^\\]]+\\]|[A-Za-z_][\\w$]*)'
const TABLE_REF = `${IDENTIFIER}(?:\\s*\\.\\s*${IDENTIFIER})*`

// 每条语句只取最先出现的目标表，避免把子查询里的表误当作主表
const TABLE_PATTERNS = [
  new RegExp(`\\bupdate\\s+(${TABLE_REF})`, 'i'),
  new RegExp(`\\binto\\s+(${TABLE_REF})`, 'i'),
  new RegExp(`\\bfrom\\s+(${TABLE_REF})`, 'i'),
  new RegExp(`\\bjoin\\s+(${TABLE_REF})`, 'i'),
  new RegExp(`\\btruncate\\s+(?:table\\s+)?(${TABLE_REF})`, 'i'),
  new RegExp(`\\btable\\s+(?:if\\s+(?:not\\s+)?exists\\s+)?(${TABLE_REF})`, 'i'),
]

// 主语句动作到中文标签的映射，拼接后交给 tr 统一翻译
const ACTION_LABELS: Record<string, string> = {
  select: '查询',
  show: '查询',
  desc: '查询',
  describe: '查询',
  explain: '查询',
  insert: '写入',
  replace: '写入',
  update: '更新',
  delete: '删除',
  truncate: '删除',
  drop: '删除',
  create: '创建',
  alter: '修改',
  rename: '修改',
}

// 名称主体过长会挤占时间戳并超出数据库列宽，限制最大长度
const MAX_HINT_LENGTH = 60

// 去掉注释与字符串字面量，避免其中的关键字干扰语句结构识别
function stripSqlNoise(sql: string): string {
  return sql
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/--[^\n\r]*/g, ' ')
    .replace(/'(?:[^'\\]|\\.)*'/g, "''")
}

// 拆分多条语句，保留顺序用于提取主表
function splitStatements(sql: string): string[] {
  return stripSqlNoise(sql)
    .split(';')
    .map((statement) => statement.trim())
    .filter(Boolean)
}

// 识别主语句动作；WITH 语句以其内部的主关键字为准
function detectAction(statement: string): string {
  let keyword = ''
  if (/^with\b/i.test(statement)) {
    keyword = statement.match(/\b(select|insert|update|delete|replace)\b/i)?.[1] ?? ''
  } else {
    keyword = statement.match(/^[a-z]+/i)?.[0] ?? ''
  }
  return ACTION_LABELS[keyword.toLowerCase()] ?? '执行'
}

// 去掉 schema 前缀与各类标识符引号，只保留真实表名
function normalizeIdentifier(raw: string): string {
  const parts = raw.split(/\s*\.\s*/)
  const last = parts[parts.length - 1]?.trim() ?? ''
  return last.replace(/^["`[]/, '').replace(/["`\]]$/, '')
}

// 从单条语句中提取主表名，匹配不到时返回空串
function primaryTable(statement: string): string {
  let best: { index: number; value: string } | null = null
  for (const pattern of TABLE_PATTERNS) {
    const match = pattern.exec(statement)
    // 只保留位置最靠前的匹配，保证拿到语句的主目标表
    if (!match) {
      continue
    }
    if (!best || match.index < best.index) {
      best = { index: match.index, value: match[1] }
    }
  }
  return best ? normalizeIdentifier(best.value) : ''
}

// 生成名称主体，形如「查询 users/orders」
function buildHint(sql: string): string {
  const statements = splitStatements(sql)
  // 空 SQL 没有可识别的主体，交给调用方回退
  if (statements.length === 0) {
    return ''
  }

  const action = detectAction(statements[0])
  const tables: string[] = []
  const seen = new Set<string>()

  for (const statement of statements) {
    const table = primaryTable(statement)
    // 表名为空或重复时跳过，避免名称出现重复项
    if (!table || seen.has(table.toLowerCase())) {
      continue
    }
    seen.add(table.toLowerCase())
    tables.push(table)
    // 主表最多展示三个，再多对辨识没有帮助
    if (tables.length >= 3) {
      break
    }
  }

  // 一条表名都没识别到就返回空，调用方使用时间戳兜底
  if (tables.length === 0) {
    return ''
  }

  return `${tr(action)} ${tables.join('/')}`
}

// 根据 SQL 推断任务名：动作 + 主表 + 时间戳，识别失败时退回纯时间戳
export function suggestTaskName(sql: string): string {
  const now = new Date()
  const pad = (value: number) => String(value).padStart(2, '0')
  const date = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}`
  const time = `${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`

  const hint = buildHint(sql)
  // 无法从 SQL 中提取表名时，沿用原有的「查询任务_时间」命名
  if (!hint) {
    return tr('查询任务_{date}_{time}', { date, time })
  }

  const clipped = hint.length > MAX_HINT_LENGTH ? `${hint.slice(0, MAX_HINT_LENGTH)}…` : hint
  return `${clipped}_${date}_${time}`
}
