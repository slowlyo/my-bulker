import { getLocale, tr } from '@/i18n'

interface ApiEnvelope<T> {
  code: number
  message: string
  data?: T
}

// 统一发起后端请求，code 非 200 时抛出带后端提示的错误
export async function apiRequest<T>(path: string, init?: RequestInit): Promise<T> {
  const isFormData = init?.body instanceof FormData
  const headers = new Headers(init?.headers)
  // 后端按 X-Lang 决定提示语言，跟随当前界面语言
  headers.set('X-Lang', getLocale())
  if (!isFormData && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json')
  }
  const res = await fetch(path, { ...init, headers })
  const body = (await res.json()) as ApiEnvelope<T>
  if (body.code !== 200) {
    throw new Error(body.message || tr('请求失败'))
  }
  return body.data as T
}
