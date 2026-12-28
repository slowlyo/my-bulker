import { tr } from '@/i18n'

export interface InstanceGroup {
  id: string
  name: string
}

export interface InstanceGroupState {
  groups: InstanceGroup[]
  // 实例 ID -> 分组 ID
  assignments: Record<number, string>
  // 实例显示顺序
  order: number[]
}

const STORAGE_KEY = 'my-bulker.instance-groups'
export const DEFAULT_GROUP_ID = 'default'

const DEFAULT_STATE: InstanceGroupState = {
  groups: [{ id: DEFAULT_GROUP_ID, name: tr('默认分组') }],
  assignments: {},
  order: [],
}

// 读取本地保存的实例分组信息
export function loadInstanceGroups(): InstanceGroupState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) {
      return DEFAULT_STATE
    }
    const parsed = JSON.parse(raw) as InstanceGroupState
    if (!Array.isArray(parsed.groups) || parsed.groups.length === 0) {
      return DEFAULT_STATE
    }
    return {
      groups: parsed.groups,
      assignments: parsed.assignments ?? {},
      order: parsed.order ?? [],
    }
  } catch {
    return DEFAULT_STATE
  }
}

// 持久化实例分组信息
export function saveInstanceGroups(state: InstanceGroupState) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
}
