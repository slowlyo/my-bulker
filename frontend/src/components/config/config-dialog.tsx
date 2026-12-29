import { useCallback, useEffect, useMemo, useState } from 'react'
import { CopyIcon, Loader2Icon, RefreshCwIcon, TriangleAlertIcon } from 'lucide-react'
import { toast } from 'sonner'
import { Alert, AlertAction, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Field, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { tr, useI18n } from '@/i18n'
import { fetchConfigs, fetchMCPConfig, saveConfigs, saveMCPConfig, type MCPConfig } from '@/services/config'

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

const EMPTY_MCP_CONFIG: MCPConfig = {
  enabled: false,
  read_only: false,
  token: '',
  path: '/mcp',
}

// 统一提取错误提示
function errorMessage(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback
}

// 生成随机访问令牌
function generateToken() {
  const bytes = new Uint8Array(24)
  crypto.getRandomValues(bytes)
  return Array.from(bytes, (value) => value.toString(16).padStart(2, '0')).join('')
}

// 系统配置弹窗：运行参数与 MCP 接入配置
export function ConfigDialog({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const { t } = useI18n()
  const [tab, setTab] = useState<'general' | 'mcp'>('general')
  const [values, setValues] = useState<ConfigValues>(DEFAULT_VALUES)
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<ConfigKey, string>>>({})
  const [mcpConfig, setMcpConfig] = useState<MCPConfig>(EMPTY_MCP_CONFIG)
  const [loading, setLoading] = useState(false)
  const [loadError, setLoadError] = useState('')
  const [saving, setSaving] = useState(false)

  // 读取配置，非法或缺失的值回落到默认值
  const loadConfigs = useCallback(async () => {
    setLoading(true)
    setLoadError('')
    try {
      const [items, mcp] = await Promise.all([fetchConfigs(CONFIG_KEYS), fetchMCPConfig()])
      const next = { ...DEFAULT_VALUES }
      for (const item of items) {
        // 后端尚未提供默认值时返回空串，保留界面默认值
        if (item.c_key in next && item.c_value !== '') {
          next[item.c_key as ConfigKey] = item.c_value
        }
      }
      setValues(next)
      setMcpConfig(mcp)
    } catch (error) {
      setLoadError(errorMessage(error, tr('配置读取失败')))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    if (open) {
      setFieldErrors({})
      setTab('general')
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

  // 复制文本并在界面提示结果
  async function copyText(value: string) {
    try {
      await navigator.clipboard.writeText(value)
      toast.success(t('复制成功'))
    } catch {
      toast.error(t('复制失败'))
    }
  }

  // 保存全部配置项
  async function handleSave() {
    if (!validate()) {
      setTab('general')
      return
    }
    const token = mcpConfig.token.trim()
    if (!token) {
      setTab('mcp')
      toast.error(t('访问令牌不能为空'))
      return
    }
    setSaving(true)
    try {
      const [, savedMCP] = await Promise.all([
        saveConfigs(
          CONFIG_FIELDS.map((field) => ({
            c_key: field.key,
            c_value: values[field.key].trim(),
          })),
        ),
        saveMCPConfig({
          enabled: mcpConfig.enabled,
          read_only: mcpConfig.read_only,
          token,
        }),
      ])
      setMcpConfig(savedMCP)
      toast.success(t('配置已保存'))
      onOpenChange(false)
    } catch (error) {
      toast.error(errorMessage(error, t('保存失败，请稍后重试')))
    } finally {
      setSaving(false)
    }
  }

  const endpoint = useMemo(() => {
    if (typeof window === 'undefined') {
      return mcpConfig.path || '/mcp'
    }
    return `${window.location.origin}${mcpConfig.path || '/mcp'}`
  }, [mcpConfig.path])

  const tokenForConfig = mcpConfig.token || '<token>'
  const clientConfig = useMemo(
    () =>
      JSON.stringify(
        {
          mcpServers: {
            'my-bulker': {
              type: 'http',
              url: endpoint,
              headers: {
                Authorization: `Bearer ${tokenForConfig}`,
              },
            },
          },
        },
        null,
        2,
      ),
    [endpoint, tokenForConfig],
  )

  const usageExamples = useMemo(
    () =>
      [
        '# 1. 查看实例与可用模板',
        'list_instances({})',
        'list_query_templates({})',
        '',
        '# 2. 使用模板执行批量 SQL',
        'run_batch_query({ "template_id": 1, "wait_seconds": 30 })',
        '',
        '# 3. 查询任务进度与结果',
        'get_query_task({ "task_id": 12, "wait_seconds": 30 })',
        'get_query_results({ "task_id": 12, "sql_order": 1, "limit": 100 })',
        '',
        '# 4. 直接执行 SQL',
        'run_batch_query({',
        '  "sql": "SELECT COUNT(*) FROM users",',
        '  "instance_ids": [1],',
        '  "database_mode": "include",',
        '  "selected_dbs": [{ "instance_id": 1, "database_name": "db_name" }]',
        '})',
      ].join('\n'),
    [],
  )

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[86vh] overflow-y-auto sm:max-w-2xl" aria-describedby={undefined}>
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

        <Tabs value={tab} onValueChange={(value) => setTab(value as 'general' | 'mcp')}>
          <TabsList>
            <TabsTrigger value="general">{t('运行参数')}</TabsTrigger>
            <TabsTrigger value="mcp">{t('MCP 接入')}</TabsTrigger>
          </TabsList>

          <TabsContent value="general">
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
          </TabsContent>

          <TabsContent value="mcp" className="flex flex-col gap-4">
            <div className="flex flex-col gap-3 rounded-lg border border-border/70 bg-muted/20 p-3">
              <label className="flex cursor-pointer items-start gap-2.5">
                <Checkbox
                  checked={mcpConfig.enabled}
                  onCheckedChange={(checked) =>
                    setMcpConfig((prev) => ({ ...prev, enabled: checked === true }))
                  }
                />
                <span className="flex flex-col gap-0.5">
                  <span className="text-sm font-medium">{t('启用 MCP 服务')}</span>
                  <span className="text-xs text-muted-foreground">
                    {t('启用后 Agent 可通过下方地址与令牌调用工具。')}
                  </span>
                </span>
              </label>
              <label className="flex cursor-pointer items-start gap-2.5">
                <Checkbox
                  checked={mcpConfig.read_only}
                  onCheckedChange={(checked) =>
                    setMcpConfig((prev) => ({ ...prev, read_only: checked === true }))
                  }
                />
                <span className="flex flex-col gap-0.5">
                  <span className="text-sm font-medium">{t('只读模式')}</span>
                  <span className="text-xs text-muted-foreground">
                    {t('只读模式下仅允许只读查询类 SQL。')}
                  </span>
                </span>
              </label>
            </div>

            <Field>
              <FieldLabel htmlFor="mcp-endpoint">{t('访问地址')}</FieldLabel>
              <div className="flex items-center gap-2">
                <Input
                  id="mcp-endpoint"
                  readOnly
                  value={endpoint}
                  className="font-mono text-xs"
                />
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  title={t('复制')}
                  onClick={() => void copyText(endpoint)}
                >
                  <CopyIcon />
                </Button>
              </div>
            </Field>

            <Field>
              <FieldLabel htmlFor="mcp-token">{t('访问令牌')}</FieldLabel>
              <div className="flex items-center gap-2">
                <Input
                  id="mcp-token"
                  value={mcpConfig.token}
                  className="font-mono text-xs"
                  onChange={(event) =>
                    setMcpConfig((prev) => ({ ...prev, token: event.target.value }))
                  }
                />
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  title={t('复制')}
                  onClick={() => void copyText(mcpConfig.token)}
                >
                  <CopyIcon />
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  title={t('重新生成')}
                  onClick={() =>
                    setMcpConfig((prev) => ({ ...prev, token: generateToken() }))
                  }
                >
                  <RefreshCwIcon />
                </Button>
              </div>
            </Field>

            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-medium">{t('MCP 客户端配置')}</span>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-7 text-xs text-muted-foreground"
                  onClick={() => void copyText(clientConfig)}
                >
                  <CopyIcon className="size-3.5" />
                  {t('复制配置')}
                </Button>
              </div>
              <pre className="max-h-52 overflow-auto rounded-lg border border-border/70 bg-muted/25 p-3 font-mono text-[11px] leading-relaxed break-all whitespace-pre-wrap">
                {clientConfig}
              </pre>
            </div>

            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-medium">{t('使用示例')}</span>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-7 text-xs text-muted-foreground"
                  onClick={() => void copyText(usageExamples)}
                >
                  <CopyIcon className="size-3.5" />
                  {t('复制示例')}
                </Button>
              </div>
              <pre className="max-h-64 overflow-auto rounded-lg border border-border/70 bg-muted/25 p-3 font-mono text-[11px] leading-relaxed break-all whitespace-pre-wrap">
                {usageExamples}
              </pre>
            </div>
          </TabsContent>
        </Tabs>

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
