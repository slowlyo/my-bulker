import { useEffect, useState } from 'react'
import { EyeIcon, EyeOffIcon, Loader2Icon, PlusIcon, Trash2Icon } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Field, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Textarea } from '@/components/ui/textarea'
import { useI18n } from '@/i18n'
import { parseConnectionUrl } from '@/lib/connection-url'
import {
  createInstance,
  testConnection,
  updateInstance,
  type Instance,
  type InstanceParamsItem,
} from '@/services/instance'

interface ParamRow {
  key: string
  value: string
}

interface FormState {
  name: string
  host: string
  port: string
  username: string
  password: string
  remark: string
  params: ParamRow[]
}

type FormErrors = Partial<Record<keyof FormState, string>>

const EMPTY_FORM: FormState = {
  name: '',
  host: '',
  port: '3306',
  username: '',
  password: '',
  remark: '',
  params: [],
}

interface InstanceFormDialogProps {
  open: boolean
  instance: Instance | null
  onOpenChange: (open: boolean) => void
  onSaved: () => void
}

// 从实例数据生成表单初始值
function toFormState(instance: Instance | null): FormState {
  if (!instance) {
    return EMPTY_FORM
  }
  return {
    name: instance.name,
    host: instance.host,
    port: String(instance.port),
    username: instance.username,
    password: '',
    remark: instance.remark,
    params: instance.params.map((item) => {
      const [[key, value]] = Object.entries(item)
      return { key, value }
    }),
  }
}

// 实例新增/编辑表单
export function InstanceFormDialog({
  open,
  instance,
  onOpenChange,
  onSaved,
}: InstanceFormDialogProps) {
  const [form, setForm] = useState<FormState>(EMPTY_FORM)
  const { t } = useI18n()
  const [errors, setErrors] = useState<FormErrors>({})
  const [submitting, setSubmitting] = useState(false)
  const [testing, setTesting] = useState(false)
  const [showPassword, setShowPassword] = useState(false)
  const [connectionUrl, setConnectionUrl] = useState('')

  useEffect(() => {
    if (open) {
      setForm(toFormState(instance))
      setErrors({})
      setShowPassword(false)
      setConnectionUrl('')
    }
  }, [open, instance])

  // 更新基础字段并清除对应错误
  function updateField<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((prev) => ({ ...prev, [key]: value }))
    setErrors((prev) => ({ ...prev, [key]: undefined }))
  }

  // 从连接 URL 识别并填充主机、账号与额外参数
  function handleParseUrl() {
    const parsed = parseConnectionUrl(connectionUrl)
    if (!parsed) {
      toast.error(t('无法识别连接 URL'))
      return
    }
    setForm((prev) => ({
      ...prev,
      name: prev.name || parsed.database,
      host: parsed.host,
      port: String(parsed.port),
      username: parsed.username || prev.username,
      password: parsed.password || prev.password,
      params: parsed.params.length > 0 ? parsed.params : prev.params,
    }))
    setErrors((prev) => ({
      ...prev,
      name: undefined,
      host: undefined,
      port: undefined,
      username: undefined,
      password: undefined,
      params: undefined,
    }))
    toast.success(t('已识别连接信息'))
  }

  // 汇总动态参数，忽略完全空白的行
  function collectParams() {
    return form.params
      .filter((row) => row.key.trim() || row.value.trim())
      .map((row) => ({ [row.key.trim()]: row.value.trim() }) as InstanceParamsItem)
  }

  // 校验连接相关字段
  function validateConnection() {
    const next: FormErrors = {}
    if (!form.host.trim()) {
      next.host = '请输入主机地址'
    }
    const port = Number(form.port)
    if (!form.port.trim() || !Number.isInteger(port) || port < 1 || port > 65535) {
      next.port = '端口范围为 1-65535'
    }
    if (!form.username.trim()) {
      next.username = '请输入用户名'
    }
    setErrors((prev) => ({ ...prev, ...next }))
    return Object.keys(next).length === 0
  }

  // 校验完整表单
  function validate() {
    const next: FormErrors = {}
    if (!form.name.trim()) {
      next.name = '请输入实例名称'
    }
    if (!form.host.trim()) {
      next.host = '请输入主机地址'
    }
    const port = Number(form.port)
    if (!form.port.trim() || !Number.isInteger(port) || port < 1 || port > 65535) {
      next.port = '端口范围为 1-65535'
    }
    if (!form.username.trim()) {
      next.username = '请输入用户名'
    }
    if (!instance && !form.password) {
      next.password = '请输入密码'
    }
    const hasIncompleteParam = form.params.some(
      (row) => (row.key.trim() && !row.value.trim()) || (!row.key.trim() && row.value.trim()),
    )
    if (hasIncompleteParam) {
      next.params = '请填写完整的参数名和值'
    }
    setErrors(next)
    return Object.keys(next).length === 0
  }

  // 测试连接，编辑态必须重新输入密码
  async function handleTest() {
    if (!validateConnection()) {
      return
    }
    if (instance && !form.password) {
      toast.warning(t('请输入密码以测试连接'))
      return
    }
    setTesting(true)
    try {
      await testConnection({
        host: form.host.trim(),
        port: Number(form.port),
        username: form.username.trim(),
        password: form.password,
        params: collectParams(),
      })
      toast.success(t('连接成功'))
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t('连接失败'))
    } finally {
      setTesting(false)
    }
  }

  // 提交表单，新建或修改密码前先验证连接
  async function handleSubmit() {
    if (!validate()) {
      return
    }
    setSubmitting(true)
    try {
      const params = collectParams()
      const needsTest = !instance || !!form.password
      if (needsTest) {
        try {
          await testConnection({
            host: form.host.trim(),
            port: Number(form.port),
            username: form.username.trim(),
            password: form.password,
            params,
          })
        } catch (error) {
          toast.error(
            t('连接测试失败：{message}', {
              message: error instanceof Error ? error.message : t('请检查连接信息'),
            }),
          )
          return
        }
      }

      const payload = {
        name: form.name.trim(),
        host: form.host.trim(),
        port: Number(form.port),
        username: form.username.trim(),
        params,
        remark: form.remark.trim(),
        ...(form.password ? { password: form.password } : {}),
      }

      if (instance) {
        await updateInstance(instance.id, payload)
        toast.success(t('实例已更新'))
      } else {
        await createInstance(payload)
        toast.success(t('实例已创建'))
      }
      onSaved()
      onOpenChange(false)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t('保存失败'))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="max-h-[85vh] overflow-y-auto sm:max-w-lg"
        aria-describedby={undefined}
      >
        <DialogHeader>
          <DialogTitle>{instance ? t('编辑实例') : t('新增实例')}</DialogTitle>
        </DialogHeader>

        <FieldGroup>
            <Field>
              <FieldLabel htmlFor="instance-url">{t('连接 URL')}</FieldLabel>
              <div className="flex items-center gap-2">
                <Input
                  id="instance-url"
                  value={connectionUrl}
                  placeholder="mysql://user:password@host:3306/database"
                  onChange={(event) => setConnectionUrl(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') {
                      event.preventDefault()
                      handleParseUrl()
                    }
                  }}
                />
                <Button
                  type="button"
                  variant="outline"
                  className="shrink-0"
                  onClick={handleParseUrl}
                >
                  {t('识别填充')}
                </Button>
              </div>
            </Field>

            <Field data-invalid={!!errors.name}>
              <FieldLabel htmlFor="instance-name">{t('实例名称')}</FieldLabel>
              <Input
                id="instance-name"
                value={form.name}
                aria-invalid={!!errors.name}
                onChange={(event) => updateField('name', event.target.value)}
              />
              <FieldError>{errors.name ? t(errors.name) : null}</FieldError>
            </Field>

            <div className="grid grid-cols-[1fr_120px] gap-3">
              <Field data-invalid={!!errors.host}>
                <FieldLabel htmlFor="instance-host">{t('主机地址')}</FieldLabel>
                <Input
                  id="instance-host"
                  value={form.host}
                  aria-invalid={!!errors.host}
                  onChange={(event) => updateField('host', event.target.value)}
                />
                <FieldError>{errors.host ? t(errors.host) : null}</FieldError>
              </Field>
              <Field data-invalid={!!errors.port}>
                <FieldLabel htmlFor="instance-port">{t('端口')}</FieldLabel>
                <Input
                  id="instance-port"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={65535}
                  value={form.port}
                  aria-invalid={!!errors.port}
                  onChange={(event) => updateField('port', event.target.value)}
                />
                <FieldError>{errors.port ? t(errors.port) : null}</FieldError>
              </Field>
            </div>

            <Field data-invalid={!!errors.username}>
              <FieldLabel htmlFor="instance-username">{t('用户名')}</FieldLabel>
              <Input
                id="instance-username"
                value={form.username}
                aria-invalid={!!errors.username}
                onChange={(event) => updateField('username', event.target.value)}
              />
              <FieldError>{errors.username ? t(errors.username) : null}</FieldError>
            </Field>

            <Field data-invalid={!!errors.password}>
              <FieldLabel htmlFor="instance-password">{t('密码')}</FieldLabel>
              <div className="relative">
                <Input
                  id="instance-password"
                  type={showPassword ? 'text' : 'password'}
                  value={form.password}
                  placeholder={instance ? t('留空则不修改密码') : undefined}
                  aria-invalid={!!errors.password}
                  className="pr-10"
                  onChange={(event) => updateField('password', event.target.value)}
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  className="absolute top-1/2 right-1 -translate-y-1/2"
                  onClick={() => setShowPassword((prev) => !prev)}
                >
                  {showPassword ? <EyeOffIcon /> : <EyeIcon />}
                </Button>
              </div>
              <FieldError>{errors.password ? t(errors.password) : null}</FieldError>
            </Field>

            <Field data-invalid={!!errors.params}>
              <FieldLabel>{t('额外参数')}</FieldLabel>
              <div className="flex flex-col gap-2">
                {form.params.map((row, index) => (
                  <div key={index} className="flex items-center gap-2">
                    <Input
                      placeholder={t('参数名')}
                      value={row.key}
                      onChange={(event) =>
                        updateField(
                          'params',
                          form.params.map((item, itemIndex) =>
                            itemIndex === index ? { ...item, key: event.target.value } : item,
                          ),
                        )
                      }
                    />
                    <Input
                      placeholder={t('参数值')}
                      value={row.value}
                      onChange={(event) =>
                        updateField(
                          'params',
                          form.params.map((item, itemIndex) =>
                            itemIndex === index ? { ...item, value: event.target.value } : item,
                          ),
                        )
                      }
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      onClick={() => updateField('params', form.params.filter((_, i) => i !== index))}
                    >
                      <Trash2Icon />
                    </Button>
                  </div>
                ))}
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => updateField('params', [...form.params, { key: '', value: '' }])}
                >
                  <PlusIcon />
                  {t('添加参数')}
                </Button>
              </div>
              <FieldError>{errors.params ? t(errors.params) : null}</FieldError>
            </Field>

            <Field>
              <FieldLabel htmlFor="instance-remark">{t('备注')}</FieldLabel>
              <Textarea
                id="instance-remark"
                value={form.remark}
                rows={3}
                onChange={(event) => updateField('remark', event.target.value)}
              />
            </Field>
        </FieldGroup>

        <DialogFooter className="flex-row items-center justify-between sm:justify-between">
          <Button variant="outline" onClick={() => void handleTest()} disabled={testing || submitting}>
            {testing && <Loader2Icon className="animate-spin" />}
            {t('测试连接')}
          </Button>
          <div className="flex items-center gap-2">
            <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={submitting}>
              {t('取消')}
            </Button>
            <Button onClick={() => void handleSubmit()} disabled={submitting}>
              {submitting && <Loader2Icon className="animate-spin" />}
              {t('保存')}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
