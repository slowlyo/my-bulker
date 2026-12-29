import { apiRequest } from '@/lib/api'

interface ConfigItem {
  c_key: string
  c_value: string
}

export interface UpdateAsset {
  name: string
  download_url: string
  size: number
  recommended: boolean
}

export interface UpdateInfo {
  current_version: string
  latest_version: string
  update_available: boolean
  include_preview: boolean
  runtime_mode: string
  os: string
  arch: string
  release_url: string
  published_at: string
  checked_at: string
  recommended_asset?: UpdateAsset
  assets: UpdateAsset[]
}

// 批量读取配置项
export function fetchConfigs(keys: string[]) {
  return apiRequest<ConfigItem[]>('/api/configs/batch-get', {
    method: 'POST',
    body: JSON.stringify({ keys }),
  })
}

// 批量保存配置项，后端按字符串持久化
export function saveConfigs(items: Array<{ c_key: string; c_value: string }>) {
  return apiRequest<void>('/api/configs/save', {
    method: 'POST',
    body: JSON.stringify(items),
  })
}

export interface ServerVersion {
  version: string
  runtime_mode: string
}

// 检查最新版本及当前环境可用的下载资产
export function checkUpdate() {
  return apiRequest<UpdateInfo>('/api/updates/check')
}

// 获取当前进程版本，供更新重启后轮询确认
export function fetchServerVersion() {
  return apiRequest<ServerVersion>('/api/updates/version')
}

// 容器内下载新版本并重启进程
export function applyContainerUpdate() {
  return apiRequest<void>('/api/updates/apply', { method: 'POST' })
}

export interface MCPConfig {
  enabled: boolean
  read_only: boolean
  token: string
  path: string
}

export interface MCPConfigPayload {
  enabled: boolean
  read_only: boolean
  token: string
}

// 读取 MCP 服务配置
export function fetchMCPConfig() {
  return apiRequest<MCPConfig>('/api/mcp/config')
}

// 保存 MCP 服务配置
export function saveMCPConfig(payload: MCPConfigPayload) {
  return apiRequest<MCPConfig>('/api/mcp/config', {
    method: 'PUT',
    body: JSON.stringify(payload),
  })
}
