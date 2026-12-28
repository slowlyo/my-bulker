import { common } from './common'
import { detail } from './detail'
import { instance } from './instance'
import { layout } from './layout'
import { query } from './query'
import { results } from './results'
import { settings } from './settings'

// 英文词条：key 为中文原文，值缺失时自动回退中文
export const EN: Record<string, string> = {
  ...common,
  ...layout,
  ...detail,
  ...query,
  ...results,
  ...instance,
  ...settings,
}
