import { getLocale, tr } from '@/i18n'

// 将 ISO 时间格式化为相对时间
export function formatRelativeTime(value: string | null | undefined) {
  if (!value) {
    return '-'
  }
  const target = new Date(value)
  if (Number.isNaN(target.getTime())) {
    return '-'
  }
  const diffMinutes = Math.floor((Date.now() - target.getTime()) / 60000)
  if (diffMinutes < 1) {
    return tr('刚刚')
  }
  if (diffMinutes < 60) {
    return tr('{n} 分钟前', { n: diffMinutes })
  }
  if (diffMinutes < 1440) {
    return tr('{n} 小时前', { n: Math.floor(diffMinutes / 60) })
  }
  return tr('{n} 天前', { n: Math.floor(diffMinutes / 1440) })
}

// 将同步间隔转换为中文描述，负数表示每天固定时间
export function formatFrequency(value: number) {
  if (value === 0) {
    return tr('关闭')
  }
  if (value < 0) {
    const totalMinutes = Math.abs(value) - 1
    const hours = Math.floor(totalMinutes / 60)
    const minutes = totalMinutes % 60
    return tr('每天 {time}', { time: `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}` })
  }
  if (value % 1440 === 0) {
    const days = value / 1440
    return days === 1 ? tr('每天') : tr('每 {n} 天', { n: days })
  }
  if (value % 60 === 0) {
    const hours = value / 60
    return hours === 1 ? tr('每小时') : tr('每 {n} 小时', { n: hours })
  }
  return tr('每 {n} 分钟', { n: value })
}

// 格式化为本地日期时间
export function formatDateTime(value?: string | null) {
  if (!value) {
    return '-'
  }
  const date = new Date(value)
  const intlLocale = getLocale() === 'zh' ? 'zh-CN' : 'en-US'
  return Number.isNaN(date.getTime()) ? '-' : date.toLocaleString(intlLocale, { hour12: false })
}

// 计算任务耗时，未结束时按当前时间计算
export function formatDuration(start?: string | null, end?: string | null) {
  if (!start) {
    return '-'
  }
  const startTime = new Date(start).getTime()
  const endTime = end ? new Date(end).getTime() : Date.now()
  const diff = endTime - startTime
  if (Number.isNaN(diff) || diff < 0) {
    return '-'
  }
  if (diff < 1000) {
    return `${diff}ms`
  }
  const seconds = diff / 1000
  if (seconds < 60) {
    return `${seconds.toFixed(1)}s`
  }
  return tr('{m}分 {s}秒', { m: Math.floor(seconds / 60), s: Math.round(seconds % 60) })
}
