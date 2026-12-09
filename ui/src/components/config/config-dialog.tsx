import { useCallback, useEffect, useState } from 'react'
import { Loader2Icon, TriangleAlertIcon } from 'lucide-react'
import { toast } from 'sonner'
import { Alert, AlertAction, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Field, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { tr, useI18n } from '@/i18n'
import { fetchConfigs, saveConfigs } from '@/services/config'

const CONFIG_FIELDS = [
  {
    key: 'max_conn',
    label: '数据库最大连接数',
    defaultValue: '100',
  },
  {
    key: 'concurrency',
    label: '查询并发数量',
    defaultValue: '50',
  },
  {
    key: 'query_timeout_sec',
    label: '查询超时时间（秒）',
    defaultValue: '300',
  },
  {
    key: 'auto_sync_interval',
    label: '自动同步间隔（分钟，0 关闭）',
    defaultValue: '60',
    min: 0,
  },
] as const

type ConfigKey = (typeof CONFIG_FIELDS)[number]['key']
type ConfigValues = Record<ConfigKey, string>

const CONFIG_KEYS = CONFIG_FIELDS.map((field) => field.key)
const DEFAULT_VALUES = Object.fromEntries(
  CONFIG_FIELDS.map((field) => [field.key, field.defaultValue]),
) as ConfigValues

// 统一提取错误提示
function errorMessage(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback
}

// 系统配置弹窗：运行参数表单
export function ConfigDialog({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const { t } = useI18n()
  const [values, setValues] = useState<ConfigValues>(DEFAULT_VALUES)
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<ConfigKey, string>>>({})
  const [loading, setLoading] = useState(false)
  const [loadError, setLoadError] = useState('')
  const [saving, setSaving] = useState(false)

  // 读取配置，非法或缺失的值回落到默认值
  const loadConfigs = useCallback(async () => {
    setLoading(true)
    setLoadError('')
    try {
      const items = await fetchConfigs(CONFIG_KEYS)
      const next = { ...DEFAULT_VALUES }
      for (const item of items) {
        // 后端尚未提供默认值时返回空串，保留界面默认值
        if (item.c_key in next && item.c_value !== '') {
          next[item.c_key as ConfigKey] = item.c_value
        }
      }
      setValues(next)
    } catch (error) {
      setLoadError(errorMessage(error, tr('配置读取失败')))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    if (open) {
      setFieldErrors({})
      void loadConfigs()
    }
  }, [open, loadConfigs])

  // 更新单个字段并清除该字段的校验错误
  function handleValueChange(key: ConfigKey, value: string) {
    setValues((prev) => ({ ...prev, [key]: value }))
    setFieldErrors((prev) => ({ ...prev, [key]: undefined }))
  }

  // 校验所有字段为整数且落在允许区间
  function validate() {
    const errors: Partial<Record<ConfigKey, string>> = {}
    for (const field of CONFIG_FIELDS) {
      const value = values[field.key].trim()
      if (!/^\d+$/.test(value)) {
        errors[field.key] = t('请输入正整数')
        continue
      }
      const num = Number(value)
      const min = 'min' in field ? field.min : 1
      if (num < min || num > 99999) {
        errors[field.key] = t('取值范围为 {min}-99999', { min })
      }
    }
    setFieldErrors(errors)
    return Object.keys(errors).length === 0
  }

  // 保存全部配置项
  async function handleSave() {
    if (!validate()) {
      return
    }
    setSaving(true)
    try {
      await saveConfigs(
        CONFIG_FIELDS.map((field) => ({
          c_key: field.key,
          c_value: values[field.key].trim(),
        })),
      )
      toast.success(t('配置已保存'))
      onOpenChange(false)
    } catch (error) {
      toast.error(errorMessage(error, t('保存失败，请稍后重试')))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md" aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>{t('系统配置')}</DialogTitle>
        </DialogHeader>

        {loadError && (
          <Alert variant="destructive">
            <TriangleAlertIcon />
            <AlertTitle>{t('配置读取失败')}</AlertTitle>
            <AlertDescription>{loadError}</AlertDescription>
            <AlertAction>
              <Button variant="outline" size="sm" onClick={() => void loadConfigs()}>
                {t('重试')}
              </Button>
            </AlertAction>
          </Alert>
        )}

        <FieldGroup>
          {CONFIG_FIELDS.map((field) => (
            <Field key={field.key} data-invalid={!!fieldErrors[field.key]}>
              <FieldLabel htmlFor={`config-${field.key}`}>{t(field.label)}</FieldLabel>
              <Input
                id={`config-${field.key}`}
                type="number"
                inputMode="numeric"
                min={'min' in field ? field.min : 1}
                max={99999}
                step={1}
                value={values[field.key]}
                disabled={loading}
                aria-invalid={!!fieldErrors[field.key]}
                onChange={(event) => handleValueChange(field.key, event.target.value)}
              />
              <FieldError>{fieldErrors[field.key]}</FieldError>
            </Field>
          ))}
        </FieldGroup>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
            {t('取消')}
          </Button>
          <Button onClick={() => void handleSave()} disabled={loading || saving}>
            {saving && <Loader2Icon className="animate-spin" />}
            {t('保存')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
