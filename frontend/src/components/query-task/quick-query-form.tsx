import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { createPortal } from 'react-dom'
import { ChevronDownIcon, Loader2Icon, PencilIcon, PlayIcon, RefreshCwIcon, SearchIcon, Trash2Icon } from 'lucide-react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { tr, useI18n } from '@/i18n'
import { suggestTaskName } from '@/lib/sql-task-name'
import { cn } from '@/lib/utils'
import {
  getContrastTextColor,
  TEMPLATE_COLORS,
  type QueryTemplate,
  type QueryTemplateValues,
} from '@/lib/query-templates'
import { toast } from 'sonner'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { SqlEditor } from '@/components/sql-editor'
import { Textarea } from '@/components/ui/textarea'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { fetchDatabases, type DatabaseOption } from '@/services/database'
import {
  createQueryTemplate,
  deleteQueryTemplate,
  fetchQueryTemplates,
  importLegacyQueryTemplates,
  updateQueryTemplate,
} from '@/services/query-template'
import {
  fetchInstanceOptions,
  INSTANCES_UPDATED_EVENT,
  type InstanceOption,
} from '@/services/instance'
import {
  createQueryTask,
  QUERY_TASKS_UPDATED_EVENT,
  runQueryTask,
  validateSQL,
} from '@/services/query-task'

interface FormErrors {
  name?: string
  instances?: string
  databases?: string
  sql?: string
}

// 数据库组合键，避免跨实例重名
function databaseKey(database: DatabaseOption) {
  return `${database.instance_id}|${database.database_name}`
}

// 快速查询：配置执行目标、编写 SQL 并立即执行
export function QuickQueryForm({ toolbarHost }: { toolbarHost?: HTMLElement | null }) {
  const { t } = useI18n()
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const [instances, setInstances] = useState<InstanceOption[]>([])
  const [instanceIds, setInstanceIds] = useState<number[]>([])
  const [mode, setMode] = useState<'include' | 'exclude'>('include')
  const [databases, setDatabases] = useState<DatabaseOption[]>([])
  const [databaseLoading, setDatabaseLoading] = useState(false)
  const [selectedDbs, setSelectedDbs] = useState<Set<string>>(new Set())
  const [draftDbs, setDraftDbs] = useState<Set<string>>(new Set())
  const [databaseSearch, setDatabaseSearch] = useState('')
  const [dbDialogOpen, setDbDialogOpen] = useState(false)
  const [taskName, setTaskName] = useState(() => suggestTaskName(''))
  const [description, setDescription] = useState('')
  const [sql, setSql] = useState('')
  const [errors, setErrors] = useState<FormErrors>({})
  const [submitting, setSubmitting] = useState(false)
  const [templates, setTemplates] = useState<QueryTemplate[]>([])
  const [selectedTemplate, setSelectedTemplate] = useState('')
  const [saveOpen, setSaveOpen] = useState(false)
  const [dialogMode, setDialogMode] = useState<'create' | 'edit'>('create')
  const [templateName, setTemplateName] = useState('')
  const [templateColor, setTemplateColor] = useState(TEMPLATE_COLORS[0])
  const [syncValues, setSyncValues] = useState(true)
  const [deleteOpen, setDeleteOpen] = useState(false)
  // 模板回填数据库需要等待对应实例的候选库加载完成
  const pendingSelection = useRef<QueryTemplate['values']['selectedDbs'] | null>(null)
  // 用户手动改过任务名后不再让 SQL 覆盖，避免打断输入
  const taskNameEdited = useRef(false)

  useEffect(() => {
    let cancelled = false
    async function loadTemplates() {
      try {
        await importLegacyQueryTemplates()
        const list = await fetchQueryTemplates()
        if (!cancelled) {
          setTemplates(list)
        }
      } catch (error) {
        if (!cancelled) {
          toast.error(error instanceof Error ? error.message : tr('模板加载失败'))
        }
      }
    }
    void loadTemplates()
    return () => {
      cancelled = true
    }
  }, [])

  // SQL 变化时按主表刷新建议名，仅限用户尚未手动命名
  useEffect(() => {
    if (!taskNameEdited.current) {
      setTaskName(suggestTaskName(sql))
    }
  }, [sql])

  // 从侧栏选择实例进入时自动勾选该实例
  useEffect(() => {
    const raw = searchParams.get('instance')
    if (!raw) {
      return
    }
    const id = Number(raw)
    if (!instances.some((instance) => instance.value === id)) {
      return
    }
    setInstanceIds([id])
    const next = new URLSearchParams(searchParams)
    next.delete('instance')
    setSearchParams(next, { replace: true })
  }, [instances, searchParams, setSearchParams])

  useEffect(() => {
    const loadInstances = () => {
      fetchInstanceOptions()
        .then(setInstances)
        .catch(() => toast.error(tr('实例列表加载失败')))
    }
    loadInstances()
    window.addEventListener(INSTANCES_UPDATED_EVENT, loadInstances)
    return () => window.removeEventListener(INSTANCES_UPDATED_EVENT, loadInstances)
  }, [])

  // 实例变化后清空已选数据库并重新加载候选库
  useEffect(() => {
    setSelectedDbs(new Set())
    setDatabases([])
    if (instanceIds.length === 0) {
      pendingSelection.current = null
      return
    }

    let cancelled = false
    setDatabaseLoading(true)
    fetchDatabases(instanceIds)
      .then((result) => {
        if (!cancelled) {
          setDatabases(result)
          if (pendingSelection.current) {
            const available = new Set(result.map(databaseKey))
            setSelectedDbs(
              new Set(
                pendingSelection.current
                  .map((item) => `${item.instance_id}|${item.database_name}`)
                  .filter((key) => available.has(key)),
              ),
            )
            pendingSelection.current = null
          }
        }
      })
      .catch(() => {
        if (!cancelled) {
          toast.error(tr('数据库列表加载失败'))
        }
      })
      .finally(() => {
        if (!cancelled) {
          setDatabaseLoading(false)
        }
      })

    return () => {
      cancelled = true
    }
  }, [instanceIds])

  // 清除指定字段错误
  const clearError = useCallback((key: keyof FormErrors) => {
    setErrors((prev) => ({ ...prev, [key]: undefined }))
  }, [])

  // 切换目标实例
  function toggleInstance(id: number, checked: boolean) {
    pendingSelection.current = null
    setInstanceIds((prev) => (checked ? [...prev, id] : prev.filter((item) => item !== id)))
    clearError('instances')
  }

  // 切换数据库选择（弹窗内的草稿）
  function toggleDatabase(key: string, checked: boolean) {
    setDraftDbs((prev) => {
      const next = new Set(prev)
      if (checked) {
        next.add(key)
      } else {
        next.delete(key)
      }
      return next
    })
  }

  const filteredDatabases = databases.filter((database) => {
    const keyword = databaseSearch.trim().toLowerCase()
    if (!keyword) {
      return true
    }
    return `${database.instance_name} ${database.database_name}`.toLowerCase().includes(keyword)
  })

  // 全选当前筛选结果
  function selectAllVisible() {
    setDraftDbs((prev) => {
      const next = new Set(prev)
      for (const database of filteredDatabases) {
        next.add(databaseKey(database))
      }
      return next
    })
  }

  // 反选当前筛选结果
  function invertVisible() {
    setDraftDbs((prev) => {
      const next = new Set(prev)
      for (const database of filteredDatabases) {
        const key = databaseKey(database)
        if (next.has(key)) {
          next.delete(key)
        } else {
          next.add(key)
        }
      }
      return next
    })
  }

  // 打开数据库选择弹窗，编辑草稿选择
  function openDatabaseDialog() {
    setDraftDbs(new Set(selectedDbs))
    setDatabaseSearch('')
    setDbDialogOpen(true)
  }

  // 确认数据库选择
  function confirmDatabases() {
    setSelectedDbs(new Set(draftDbs))
    clearError('databases')
    setDbDialogOpen(false)
  }

  // 重置为初始状态
  function resetForm() {
    taskNameEdited.current = false
    setTaskName(suggestTaskName(''))
    setDescription('')
    setInstanceIds([])
    setMode('include')
    setSelectedDbs(new Set())
    setDatabaseSearch('')
    setSql('')
    setErrors({})
    setSelectedTemplate('')
    setDbDialogOpen(false)
    pendingSelection.current = null
  }

  // 应用模板中的实例、数据库、模式与 SQL
  function applyTemplate(id: string) {
    const template = templates.find((item) => String(item.id) === id)
    if (!template) {
      return
    }
    setSelectedTemplate(String(template.id))
    setDescription(template.values.description)
    setMode(template.values.mode)
    taskNameEdited.current = false
    setSql(template.values.sql)
    setErrors({})
    pendingSelection.current = template.values.selectedDbs
    setInstanceIds([...template.values.instanceIds])
    toast.success(tr('已加载模板「{name}」', { name: template.name }))
  }

  // 汇总当前表单为模板内容
  function currentValues(): QueryTemplateValues {
    const selected = [...selectedDbs].map((key) => {
      const index = key.indexOf('|')
      return {
        instance_id: Number(key.slice(0, index)),
        database_name: key.slice(index + 1),
      }
    })
    return {
      description: description.trim(),
      instanceIds: [...instanceIds],
      mode,
      selectedDbs: selected,
      sql,
    }
  }

  // 打开新建模板弹窗
  function openCreateTemplate() {
    setDialogMode('create')
    setTemplateName('')
    setTemplateColor(TEMPLATE_COLORS[0])
    setSyncValues(true)
    setSaveOpen(true)
  }

  // 打开编辑模板弹窗
  function openEditTemplate() {
    const template = templates.find((item) => String(item.id) === selectedTemplate)
    if (!template) {
      return
    }
    setDialogMode('edit')
    setTemplateName(template.name)
    setTemplateColor(template.color || TEMPLATE_COLORS[0])
    setSyncValues(true)
    setSaveOpen(true)
  }

  // 保存新建或编辑的模板
  async function saveTemplate() {
    const name = templateName.trim()
    if (!name) {
      toast.error(tr('请输入模板名称'))
      return
    }

    try {
      if (dialogMode === 'edit') {
        const original = templates.find((item) => String(item.id) === selectedTemplate)
        if (!original) {
          return
        }
        const saved = await updateQueryTemplate(original.id, {
          name,
          color: templateColor,
          values: syncValues ? currentValues() : original.values,
        })
        setTemplates(await fetchQueryTemplates())
        setSelectedTemplate(String(saved.id))
        setSaveOpen(false)
        toast.success(tr('模板已更新'))
        return
      }

      const saved = await createQueryTemplate({
        name,
        color: templateColor,
        values: currentValues(),
      })
      setTemplates(await fetchQueryTemplates())
      setSelectedTemplate(String(saved.id))
      setSaveOpen(false)
      toast.success(tr('模板已保存'))
    } catch (error) {
      toast.error(error instanceof Error ? error.message : tr('保存失败'))
    }
  }

  // 删除当前选中的模板
  async function deleteTemplate() {
    if (!selectedTemplate) {
      return
    }
    try {
      await deleteQueryTemplate(Number(selectedTemplate))
      setTemplates(await fetchQueryTemplates())
      setSelectedTemplate('')
      setDeleteOpen(false)
      toast.success(tr('模板已删除'))
    } catch (error) {
      toast.error(error instanceof Error ? error.message : tr('删除失败'))
    }
  }

  // 表单校验与提交，创建后立即执行并进入详情
  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (submitting) {
      return
    }

    const next: FormErrors = {}
    if (!taskName.trim()) {
      next.name = t('请输入任务名称')
    }
    if (instanceIds.length === 0) {
      next.instances = t('请选择目标实例')
    }
    if (selectedDbs.size === 0) {
      next.databases = t('请选择数据库')
    }
    if (!sql.trim()) {
      next.sql = t('请输入 SQL 语句')
    }
    setErrors(next)
    if (Object.keys(next).length > 0) {
      return
    }

    setSubmitting(true)
    try {
      const validation = await validateSQL(sql)
      if (!validation.valid) {
        setErrors({ sql: validation.error || t('SQL 校验失败') })
        return
      }

      const selected = [...selectedDbs].map((key) => {
        const index = key.indexOf('|')
        return {
          instance_id: Number(key.slice(0, index)),
          database_name: key.slice(index + 1),
        }
      })

      const task = await createQueryTask({
        task_name: taskName.trim(),
        description: description.trim(),
        instance_ids: instanceIds,
        database_mode: mode,
        selected_dbs: selected,
        sql_content: sql,
      })
      window.dispatchEvent(new Event(QUERY_TASKS_UPDATED_EVENT))

      try {
        await runQueryTask(task.id)
        toast.success(t('任务已创建并开始执行'))
      } catch (error) {
        toast.error(
          t('任务已创建，启动失败：{message}', {
            message: error instanceof Error ? error.message : t('请稍后重试'),
          }),
        )
      }
      navigate(`/query-task/detail/${task.id}?from=quick`)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t('创建任务失败'))
    } finally {
      setSubmitting(false)
    }
  }

  const activeTemplate = templates.find((item) => String(item.id) === selectedTemplate)

  return (
    <>
      <form onSubmit={(event) => void handleSubmit(event)}>
        {toolbarHost &&
          createPortal(
            <div className="flex flex-wrap items-center gap-1.5 border-border/60 sm:border-l sm:pl-3">
          <span className="mr-1 text-xs font-medium text-muted-foreground">{t('查询模板')}</span>
          <Select value={selectedTemplate || undefined} onValueChange={applyTemplate}>
            <SelectTrigger
              className={cn('h-8 w-48 rounded-lg border-border/80 bg-background text-[13px] shadow-none data-[size=default]:h-8', activeTemplate && '[&_svg]:text-current')}
              style={
                activeTemplate
                  ? {
                      backgroundColor: activeTemplate.color,
                      color: getContrastTextColor(activeTemplate.color),
                    }
                  : undefined
              }
            >
              <SelectValue placeholder={t('选择模板')} />
            </SelectTrigger>
            <SelectContent>
              {templates.map((template) => (
                <SelectItem
                  key={template.id}
                  value={String(template.id)}
                  className="my-0.5"
                  style={{
                    backgroundColor: template.color,
                    color: getContrastTextColor(template.color),
                  }}
                >
                  <span className="truncate">{template.name}</span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8 rounded-lg border-border/80 bg-background px-3 text-xs font-normal shadow-none"
            onClick={openCreateTemplate}
          >
            {t('存为模板')}
          </Button>
          {selectedTemplate && (
            <>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-8 rounded-lg px-2.5 text-xs font-normal text-muted-foreground hover:text-foreground"
                onClick={openEditTemplate}
              >
                <PencilIcon className="size-3.5" />
                {t('编辑模板')}
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                className="text-muted-foreground hover:text-destructive"
                title={t('删除')}
                onClick={() => setDeleteOpen(true)}
              >
                <Trash2Icon className="size-3.5" />
              </Button>
            </>
          )}
          </div>,
            toolbarHost,
          )}
        <div className="grid gap-4 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <Card>
          <CardHeader>
            <CardTitle className="text-sm font-semibold tracking-tight">{t('任务配置')}</CardTitle>
          </CardHeader>
          <CardContent>
            <FieldGroup>
              <Field data-invalid={!!errors.name}>
                <FieldLabel htmlFor="task-name">{t('任务名称')}</FieldLabel>
                <div className="flex items-center gap-2">
                  <Input
                    id="task-name"
                    value={taskName}
                    aria-invalid={!!errors.name}
                    onChange={(event) => {
                      taskNameEdited.current = true
                      setTaskName(event.target.value)
                      clearError('name')
                    }}
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    className="shrink-0 text-muted-foreground"
                    onClick={() => {
                      taskNameEdited.current = false
                      setTaskName(suggestTaskName(sql))
                    }}
                  >
                    <RefreshCwIcon />
                  </Button>
                </div>
                <FieldError>{errors.name}</FieldError>
              </Field>

              <Field>
                <FieldLabel htmlFor="task-description">{t('任务描述')}</FieldLabel>
                <Textarea
                  id="task-description"
                  rows={2}
                  value={description}
                  onChange={(event) => setDescription(event.target.value)}
                />
              </Field>

              <Field data-invalid={!!errors.instances}>
                <FieldLabel>{t('目标实例')}</FieldLabel>
                <div className="max-h-56 overflow-y-auto rounded-lg border border-border/70 bg-muted/20 p-1.5">
                  {instances.length === 0 && (
                    <div className="px-2 py-2 text-sm text-muted-foreground">{t('暂无实例')}</div>
                  )}
                  {instances.map((instance) => {
                    const id = `instance-${instance.value}`
                    const checked = instanceIds.includes(instance.value)
                    return (
                      <label
                        key={instance.value}
                        htmlFor={id}
                        className={cn(
                          'flex cursor-pointer items-center gap-2.5 rounded-md px-2.5 py-1.5 transition-colors hover:bg-accent/60',
                          checked && 'bg-accent/55',
                        )}
                      >
                        <Checkbox
                          id={id}
                          checked={instanceIds.includes(instance.value)}
                          onCheckedChange={(checked) => toggleInstance(instance.value, checked === true)}
                        />
                        <span className="truncate text-sm">{instance.label}</span>
                      </label>
                    )
                  })}
                </div>
                <FieldError>{errors.instances}</FieldError>
              </Field>

              <Field>
                <FieldLabel>{t('匹配模式')}</FieldLabel>
                <ToggleGroup
                  type="single"
                  variant="outline"
                  spacing={0}
                  value={mode}
                  onValueChange={(value) => {
                    if (value) {
                      setMode(value as 'include' | 'exclude')
                    }
                  }}
                >
                  <ToggleGroupItem value="include">{t('包含模式')}</ToggleGroupItem>
                  <ToggleGroupItem value="exclude">{t('排除模式')}</ToggleGroupItem>
                </ToggleGroup>
                <p className="text-xs text-muted-foreground">
                  {mode === 'include'
                    ? t('仅在选中的数据库中执行。')
                    : t('在所选实例的全部数据库中执行，排除选中的数据库。')}
                </p>
              </Field>

              <Field data-invalid={!!errors.databases}>
                <FieldLabel>{t('数据库')}</FieldLabel>
                <Button
                  type="button"
                  variant="outline"
                  className="h-9 w-full justify-between rounded-lg border-border bg-background/70 px-3 font-normal"
                  disabled={instanceIds.length === 0}
                  onClick={openDatabaseDialog}
                >
                  <span className="truncate">
                    {selectedDbs.size > 0
                      ? t('已选 {n} 个数据库', { n: selectedDbs.size })
                      : instanceIds.length === 0
                        ? t('请先选择实例')
                        : t('选择数据库')}
                  </span>
                  <ChevronDownIcon className="text-muted-foreground" />
                </Button>
                <FieldError>{errors.databases}</FieldError>
              </Field>
            </FieldGroup>
          </CardContent>
        </Card>

        <Card className="flex flex-col">
          <CardHeader>
            <CardTitle className="text-sm font-semibold tracking-tight">{t('SQL 语句')}</CardTitle>
            <CardAction>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="text-muted-foreground"
                onClick={() => {
                  setSql('')
                  clearError('sql')
                }}
              >
                {t('清空')}
              </Button>
            </CardAction>
          </CardHeader>
          <CardContent className="flex flex-1 flex-col gap-2">
            <div className="min-h-0 flex-1">
              <SqlEditor
                value={sql}
                height="100%"
                invalid={!!errors.sql}
                placeholder={t('请输入 SQL 语句，支持多条语句（以分号分隔）')}
                onChange={(value) => {
                  setSql(value)
                  clearError('sql')
                }}
              />
            </div>
            {errors.sql && <p className="text-sm text-destructive">{errors.sql}</p>}
          </CardContent>
          <CardFooter className="flex-wrap justify-between gap-2 bg-muted/25 px-4 py-3">
            <span className="text-xs text-muted-foreground">
              {instanceIds.length === 0
                ? t('未选择实例')
                : mode === 'include'
                  ? t('{n} 个实例 · 覆盖 {dbs} 个数据库', {
                      n: instanceIds.length,
                      dbs: selectedDbs.size,
                    })
                  : t('{n} 个实例 · 全部数据库（排除 {dbs} 个）', {
                      n: instanceIds.length,
                      dbs: selectedDbs.size,
                    })}
            </span>
            <div className="flex items-center gap-2">
              <Button type="button" variant="ghost" onClick={resetForm}>
                {t('重置')}
              </Button>
              <Button type="submit" className="rounded-lg shadow-sm" disabled={submitting}>
                {submitting ? <Loader2Icon className="animate-spin" /> : <PlayIcon />}
                {t('立即执行')}
              </Button>
            </div>
          </CardFooter>
        </Card>
        </div>
      </form>

      <Dialog open={saveOpen} onOpenChange={setSaveOpen}>
        <DialogContent className="sm:max-w-sm" aria-describedby={undefined}>
          <DialogHeader>
            <DialogTitle>{dialogMode === 'edit' ? t('编辑查询模板') : t('存为查询模板')}</DialogTitle>
          </DialogHeader>
          <Field>
            <FieldLabel htmlFor="template-name">{t('模板名称')}</FieldLabel>
            <Input
              id="template-name"
              value={templateName}
              onChange={(event) => setTemplateName(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault()
                  void saveTemplate()
                }
              }}
            />
          </Field>
          <Field>
            <FieldLabel>{t('模板颜色')}</FieldLabel>
            <div className="flex flex-wrap gap-2">
              {TEMPLATE_COLORS.map((color) => (
                <button
                  key={color}
                  type="button"
                  aria-label={t('选择颜色 {color}', { color })}
                  className={cn(
                    'size-6 cursor-pointer rounded-md border border-black/10 transition',
                    templateColor === color && 'ring-2 ring-ring ring-offset-2',
                  )}
                  style={{ backgroundColor: color }}
                  onClick={() => setTemplateColor(color)}
                />
              ))}
              <label
                className={cn(
                  'relative size-6 cursor-pointer overflow-hidden rounded-md border border-black/10 transition',
                  !TEMPLATE_COLORS.includes(templateColor) && 'ring-2 ring-ring ring-offset-2',
                )}
                style={{
                  background:
                    'conic-gradient(#f87171, #fbbf24, #34d399, #38bdf8, #a78bfa, #f87171)',
                }}
                title={t('自定义颜色')}
              >
                <input
                  type="color"
                  aria-label={t('自定义颜色')}
                  className="absolute inset-0 size-full cursor-pointer opacity-0"
                  value={templateColor}
                  onChange={(event) => setTemplateColor(event.target.value)}
                />
              </label>
            </div>
            <div
              className="flex items-center justify-between gap-2 rounded-md border px-3 py-1.5 text-sm"
              style={{
                backgroundColor: templateColor,
                color: getContrastTextColor(templateColor),
              }}
            >
              <span className="truncate">{templateName.trim() || t('模板名称')}</span>
            </div>
          </Field>
          {dialogMode === 'edit' && (
            <label
              htmlFor="template-sync-values"
              className="flex cursor-pointer items-center gap-2 text-sm"
            >
              <Checkbox
                id="template-sync-values"
                checked={syncValues}
                onCheckedChange={(checked) => setSyncValues(checked === true)}
              />
              {t('使用当前表单配置覆盖模板内容')}
            </label>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setSaveOpen(false)}>
              {t('取消')}
            </Button>
            <Button onClick={() => void saveTemplate()}>{t('保存')}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t('删除模板「{name}」？', { name: activeTemplate?.name ?? '' })}
            </AlertDialogTitle>
            <AlertDialogDescription>{t('删除后无法恢复。')}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('取消')}</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={deleteTemplate}>
              {t('删除')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Dialog open={dbDialogOpen} onOpenChange={setDbDialogOpen}>
        <DialogContent className="sm:max-w-lg" aria-describedby={undefined}>
          <DialogHeader>
            <DialogTitle>{t('选择数据库')}</DialogTitle>
          </DialogHeader>
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <SearchIcon className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                className="h-8 pl-8"
                placeholder={t('搜索数据库')}
                value={databaseSearch}
                onChange={(event) => setDatabaseSearch(event.target.value)}
              />
            </div>
            <Button
              variant="ghost"
              size="sm"
              disabled={filteredDatabases.length === 0}
              onClick={selectAllVisible}
            >
              {t('全选')}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              disabled={filteredDatabases.length === 0}
              onClick={invertVisible}
            >
              {t('反选')}
            </Button>
          </div>
          <div className="relative h-72 overflow-y-auto rounded-lg border p-1">
            {databaseLoading && (
              <div className="flex items-center gap-2 px-2 py-2 text-sm text-muted-foreground">
                <Loader2Icon className="size-4 animate-spin" />
                {t('加载中')}
              </div>
            )}
            {!databaseLoading && filteredDatabases.length === 0 && (
              <div className="px-2 py-2 text-sm text-muted-foreground">{t('暂无数据库')}</div>
            )}
            {!databaseLoading &&
              filteredDatabases.map((database) => {
                const key = databaseKey(database)
                const id = `db-dialog-${key}`
                return (
                  <label
                    key={key}
                    htmlFor={id}
                    className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1 hover:bg-accent/50"
                  >
                    <Checkbox
                      id={id}
                      checked={draftDbs.has(key)}
                      onCheckedChange={(checked) => toggleDatabase(key, checked === true)}
                    />
                    <span className="truncate text-sm">{database.database_name}</span>
                    <span className="ml-auto shrink-0 text-xs text-muted-foreground">
                      {database.instance_name}
                    </span>
                  </label>
                )
              })}
          </div>
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>
              {t('已选 {selected} / {total}', {
                selected: draftDbs.size,
                total: databases.length,
              })}
            </span>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDbDialogOpen(false)}>
              {t('取消')}
            </Button>
            <Button onClick={confirmDatabases}>{t('确定')}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
