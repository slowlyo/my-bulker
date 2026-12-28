import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { DE } from './de'
import { EN } from './en'
import { ES } from './es'
import { FR } from './fr'
import { JA } from './ja'
import { KO } from './ko'
import { PT } from './pt'
import { RU } from './ru'
import { ZH_TW } from './zh-tw'

export type Locale = 'zh' | 'zh-TW' | 'en' | 'ja' | 'ko' | 'es' | 'fr' | 'de' | 'ru' | 'pt'
export type TranslateParams = Record<string, string | number>

export interface LocaleOption {
  value: Locale
  label: string
  intl: string
  htmlLang: string
}

// 语言菜单与日期格式化共用一份元数据
export const LOCALE_OPTIONS: LocaleOption[] = [
  { value: 'zh', label: '简体中文', intl: 'zh-CN', htmlLang: 'zh-CN' },
  { value: 'zh-TW', label: '繁體中文', intl: 'zh-TW', htmlLang: 'zh-TW' },
  { value: 'en', label: 'English', intl: 'en-US', htmlLang: 'en' },
  { value: 'ja', label: '日本語', intl: 'ja-JP', htmlLang: 'ja' },
  { value: 'ko', label: '한국어', intl: 'ko-KR', htmlLang: 'ko' },
  { value: 'es', label: 'Español', intl: 'es-ES', htmlLang: 'es' },
  { value: 'fr', label: 'Français', intl: 'fr-FR', htmlLang: 'fr' },
  { value: 'de', label: 'Deutsch', intl: 'de-DE', htmlLang: 'de' },
  { value: 'ru', label: 'Русский', intl: 'ru-RU', htmlLang: 'ru' },
  { value: 'pt', label: 'Português', intl: 'pt-BR', htmlLang: 'pt' },
]

const DICTIONARIES: Record<Exclude<Locale, 'zh'>, Record<string, string>> = {
  'zh-TW': ZH_TW,
  en: EN,
  ja: JA,
  ko: KO,
  es: ES,
  fr: FR,
  de: DE,
  ru: RU,
  pt: PT,
}

const STORAGE_KEY = 'my-bulker.locale'
const DEFAULT_LOCALE: Locale = 'zh'

// 浏览器语言标签转受支持语言：zh-Hant/zh-TW/zh-HK 归为繁体，其余按主语言匹配
export function matchLocale(tag: string): Locale | null {
  const lower = tag.toLowerCase()
  if (lower.startsWith('zh')) {
    return /(tw|hk|mo|hant)/.test(lower) ? 'zh-TW' : 'zh'
  }
  const base = lower.split('-')[0]
  const matched = LOCALE_OPTIONS.find((option) => option.value === base)
  return matched ? matched.value : null
}

// 没有保存过语言时，按浏览器语言决定，都不支持时用简体中文
export function detectLocale(): Locale {
  try {
    const stored = localStorage.getItem(STORAGE_KEY)
    if (stored && LOCALE_OPTIONS.some((option) => option.value === stored)) {
      return stored as Locale
    }
    const candidates = navigator.languages?.length ? navigator.languages : [navigator.language]
    for (const tag of candidates) {
      const matched = matchLocale(tag ?? '')
      if (matched) {
        return matched
      }
    }
    return DEFAULT_LOCALE
  } catch {
    return DEFAULT_LOCALE
  }
}

// 供非组件模块使用：语言切换时同步更新，无需 React 上下文
let activeLocale: Locale = detectLocale()

// 替换模板里的 {name} 占位符，缺失的参数保持原样便于排查
function interpolate(template: string, params?: TranslateParams) {
  if (!params) {
    return template
  }
  return template.replace(/\{(\w+)\}/g, (match, key: string) =>
    params[key] === undefined ? match : String(params[key]),
  )
}

function templateFor(locale: Locale, text: string) {
  if (locale === 'zh') {
    return text
  }
  // 缺少当前语言词条时回退英文，再回退中文原文
  return DICTIONARIES[locale]?.[text] ?? EN[text] ?? text
}

// 以中文原文为 key 取译文
export function tr(text: string, params?: TranslateParams) {
  return interpolate(templateFor(activeLocale, text), params)
}

export function getLocale(): Locale {
  return activeLocale
}

interface I18nContextValue {
  locale: Locale
  intlLocale: string
  setLocale: (locale: Locale) => void
  t: (text: string, params?: TranslateParams) => string
}

const I18nContext = createContext<I18nContextValue | null>(null)

// 语言容器：切换时更新 html lang、localStorage 与模块级语言，保证组件和普通模块都拿到新译文
export function I18nProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(activeLocale)

  const setLocale = useCallback((next: Locale) => {
    activeLocale = next
    try {
      localStorage.setItem(STORAGE_KEY, next)
    } catch {
      // 隐私模式下写入失败不影响本次会话
    }
    document.documentElement.lang =
      LOCALE_OPTIONS.find((option) => option.value === next)?.htmlLang ?? next
    setLocaleState(next)
  }, [])

  useEffect(() => {
    document.documentElement.lang =
      LOCALE_OPTIONS.find((option) => option.value === locale)?.htmlLang ?? locale
  }, [locale])

  const value = useMemo<I18nContextValue>(
    () => ({
      locale,
      intlLocale:
        LOCALE_OPTIONS.find((option) => option.value === locale)?.intl ?? 'zh-CN',
      setLocale,
      // 依赖 locale 让消费组件在切换语言时重新渲染
      t: (text, params) => tr(text, params),
    }),
    [locale, setLocale],
  )

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>
}

export function useI18n() {
  const context = useContext(I18nContext)
  if (!context) {
    throw new Error('useI18n 必须在 I18nProvider 内使用')
  }
  return context
}
