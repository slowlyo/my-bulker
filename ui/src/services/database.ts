import { apiRequest } from '@/lib/api'

export interface DatabaseOption {
  instance_id: number
  instance_name: string
  database_name: string
}

// 批量查询所选实例下的数据库
export function fetchDatabases(instanceIds: number[]) {
  return apiRequest<DatabaseOption[]>('/api/databases/batch-list', {
    method: 'POST',
    body: JSON.stringify({ instance_ids: instanceIds }),
  })
}
