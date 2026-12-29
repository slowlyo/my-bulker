import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import {
  ChevronRightIcon,
  DatabaseIcon,
  Loader2Icon,
  MoreHorizontalIcon,
  PlusIcon,
} from 'lucide-react'
import { useLocation, useNavigate } from 'react-router-dom'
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
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import {
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuAction,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSkeleton,
} from '@/components/ui/sidebar'
import { InstanceFormDialog } from '@/components/instance/instance-form-dialog'
import { useI18n } from '@/i18n'
import {
  DEFAULT_GROUP_ID,
  loadInstanceGroups,
  saveInstanceGroups,
  type InstanceGroupState,
} from '@/lib/instance-groups'
import { cn } from '@/lib/utils'
import {
  deleteInstance,
  exportInstances,
  fetchInstancePassword,
  fetchInstances,
  importInstances,
  INSTANCES_UPDATED_EVENT,
  syncDatabases,
  type Instance,
} from '@/services/instance'

const INSTANCE_LIMIT = 100
const INSTANCE_DRAG_TYPE = 'application/x-instance'
const GROUP_DRAG_TYPE = 'application/x-group'

type CopyKind = 'url' | 'urlPassword' | 'jdbc' | 'jdbcCredentials' | 'hostPort' | 'password'

const COPY_OPTIONS: Array<{ kind: CopyKind; label: string }> = [
  { kind: 'url', label: '连接 URL' },
  { kind: 'urlPassword', label: '连接 URL（含密码）' },
  { kind: 'jdbc', label: 'JDBC URL' },
  { kind: 'jdbcCredentials', label: 'JDBC URL（含账号密码）' },
  { kind: 'hostPort', label: '主机:端口' },
  { kind: 'password', label: '密码（原文）' },
]

// 侧边栏实例管理：分组、拖拽排序、增删改、同步、导入导出与连接信息复制
export function InstanceSidebarGroup({ search }: { search: string }) {
  const navigate = useNavigate()
  const { pathname, search: locationSearch } = useLocation()
  const { t } = useI18n()
  const [items, setItems] = useState<Instance[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [groupState, setGroupState] = useState<InstanceGroupState>(loadInstanceGroups)
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({})
  const [groupDialog, setGroupDialog] = useState<{
    open: boolean
    mode: 'create' | 'rename'
    id?: string
    name: string
  }>({ open: false, mode: 'create', name: '' })
  const [deleteGroupId, setDeleteGroupId] = useState<string | null>(null)
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<Instance | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<Instance | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [importing, setImporting] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [syncingId, setSyncingId] = useState<number | null>(null)
  const [copyingId, setCopyingId] = useState<number | null>(null)
  const [importErrors, setImportErrors] = useState<string[]>([])
  const [importErrorsOpen, setImportErrorsOpen] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  // 加载实例列表
  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const result = await fetchInstances({ page: 1, pageSize: INSTANCE_LIMIT })
      setItems(result.items)
    } catch {
      setError('实例加载失败')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  // 路由切换时收起侧栏打开的弹窗
  useEffect(() => {
    setFormOpen(false)
    setEditing(null)
    setDeleteTarget(null)
    setImportErrorsOpen(false)
  }, [pathname])

  // 更新分组信息并持久化
  function updateGroups(next: InstanceGroupState) {
    setGroupState(next)
    saveInstanceGroups(next)
  }

  // 按保存顺序排列实例，新实例排在末尾
  const orderedItems = useMemo(() => {
    const byId = new Map(items.map((item) => [item.id, item]))
    const ordered = groupState.order
      .map((id) => byId.get(id))
      .filter((item): item is Instance => !!item)
    const known = new Set(ordered.map((item) => item.id))
    return [...ordered, ...items.filter((item) => !known.has(item.id))]
  }, [items, groupState.order])

  const keyword = search.trim().toLowerCase()
  const activeInstanceId = Number(new URLSearchParams(locationSearch).get('instance')) || null
  const visibleItems = keyword
    ? orderedItems.filter(
        (item) =>
          item.name.toLowerCase().includes(keyword) || item.version.toLowerCase().includes(keyword),
      )
    : orderedItems

  // 将实例移动到指定分组，可选插入到某个实例之前
  function moveInstance(instanceId: number, groupId: string, beforeId?: number) {
    const order = orderedItems.map((item) => item.id).filter((id) => id !== instanceId)
    const index = beforeId === undefined ? -1 : order.indexOf(beforeId)
    if (index >= 0) {
      order.splice(index, 0, instanceId)
    } else {
      order.push(instanceId)
    }
    updateGroups({
      ...groupState,
      order,
      assignments: { ...groupState.assignments, [instanceId]: groupId },
    })
  }

  // 调整分组顺序
  function moveGroup(groupId: string, beforeGroupId?: string) {
    const moved = groupState.groups.find((group) => group.id === groupId)
    if (!moved) {
      return
    }
    const groups = groupState.groups.filter((group) => group.id !== groupId)
    const target = groups.find((group) => group.id === beforeGroupId)
    if (target) {
      groups.splice(groups.indexOf(target), 0, moved)
    } else {
      groups.push(moved)
    }
    updateGroups({ ...groupState, groups })
  }

  // 新建或重命名分组
  function submitGroupDialog() {
    const name = groupDialog.name.trim()
    if (!name) {
      toast.error(t('请输入分组名称'))
      return
    }
    if (groupDialog.mode === 'create') {
      updateGroups({
        ...groupState,
        groups: [...groupState.groups, { id: `group-${Date.now()}`, name }],
      })
    } else if (groupDialog.id) {
      updateGroups({
        ...groupState,
        groups: groupState.groups.map((group) =>
          group.id === groupDialog.id ? { ...group, name } : group,
        ),
      })
    }
    setGroupDialog({ open: false, mode: 'create', name: '' })
  }

  // 删除分组，组内实例回到默认分组
  function confirmDeleteGroup() {
    if (!deleteGroupId) {
      return
    }
    const assignments = { ...groupState.assignments }
    for (const [id, groupId] of Object.entries(assignments)) {
      if (groupId === deleteGroupId) {
        assignments[Number(id)] = DEFAULT_GROUP_ID
      }
    }
    updateGroups({
      ...groupState,
      groups: groupState.groups.filter((group) => group.id !== deleteGroupId),
      assignments,
    })
    setDeleteGroupId(null)
  }

  // 打开新增或编辑表单
  function openForm(instance: Instance | null) {
    setEditing(instance)
    setFormOpen(true)
  }

  // 复制连接信息，涉及密码的选项按需调接口
  async function copyConnection(item: Instance, kind: CopyKind) {
    const option = COPY_OPTIONS.find((entry) => entry.kind === kind)
    setCopyingId(item.id)
    try {
      const hostPort = `${item.host}:${item.port}`
      const user = encodeURIComponent(item.username)
      let text = ''

      if (kind === 'url') {
        text = `mysql://${user}@${hostPort}`
      } else if (kind === 'jdbc') {
        text = `jdbc:mysql://${hostPort}`
      } else if (kind === 'hostPort') {
        text = hostPort
      } else {
        const { password } = await fetchInstancePassword(item.id)
        if (!password) {
          toast.warning(t('该实例未配置密码'))
          return
        }
        if (kind === 'password') {
          text = password
        } else if (kind === 'urlPassword') {
          text = `mysql://${user}:${encodeURIComponent(password)}@${hostPort}`
        } else {
          const query = new URLSearchParams({ user: item.username, password })
          text = `jdbc:mysql://${hostPort}?${query.toString()}`
        }
      }

      await navigator.clipboard.writeText(text)
      toast.success(
        t('已复制 {name} 的{label}', {
          name: item.name,
          label: option ? t(option.label) : t('连接信息'),
        }),
      )
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('复制失败'))
    } finally {
      setCopyingId(null)
    }
  }

  // 同步单个实例的数据库
  async function handleSync(item: Instance) {
    setSyncingId(item.id)
    try {
      await syncDatabases([item.id])
      toast.success(t('同步完成'))
      void load()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('同步失败'))
    } finally {
      setSyncingId(null)
    }
  }

  // 导出全部实例配置
  async function handleExport() {
    setExporting(true)
    try {
      const data = await exportInstances([])
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `instances_export_${new Date().toISOString().slice(0, 10)}.json`
      document.body.appendChild(link)
      link.click()
      link.remove()
      URL.revokeObjectURL(url)
      toast.success(t('导出成功'))
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('导出失败'))
    } finally {
      setExporting(false)
    }
  }

  // 导入实例配置并展示结果摘要
  async function handleImport(file: File) {
    setImporting(true)
    try {
      const summary = await importInstances(file)
      toast.success(t('导入完成'), {
        description: t('成功 {succeeded} · 失败 {failed} · 跳过 {skipped}', {
          succeeded: summary.succeeded,
          failed: summary.failed,
          skipped: summary.skipped,
        }),
      })
      if (summary.errors.length > 0) {
        setImportErrors(summary.errors)
        setImportErrorsOpen(true)
      }
      void load()
      window.dispatchEvent(new Event(INSTANCES_UPDATED_EVENT))
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('导入失败'))
    } finally {
      setImporting(false)
    }
  }

  // 删除实例
  async function confirmDelete() {
    if (!deleteTarget) {
      return
    }
    setDeleting(true)
    try {
      await deleteInstance(deleteTarget.id)
      toast.success(t('删除成功'))
      setDeleteTarget(null)
      void load()
      window.dispatchEvent(new Event(INSTANCES_UPDATED_EVENT))
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('删除失败'))
    } finally {
      setDeleting(false)
    }
  }

  // 处理拖到分组区域：移动实例或调整分组顺序
  function handleGroupDrop(event: DragEvent, groupId: string) {
    event.preventDefault()
    const instanceId = event.dataTransfer.getData(INSTANCE_DRAG_TYPE)
    if (instanceId) {
      moveInstance(Number(instanceId), groupId)
      return
    }
    const sourceGroupId = event.dataTransfer.getData(GROUP_DRAG_TYPE)
    if (sourceGroupId && sourceGroupId !== groupId) {
      moveGroup(sourceGroupId, groupId)
    }
  }

  return (
    <>
      <SidebarGroup className="mt-1 border-t border-sidebar-border/60 pt-3">
        <SidebarGroupLabel className="sticky top-0 z-10 h-7 justify-between bg-sidebar px-2">
          {t('实例')}
          <span className="flex items-center gap-0.5">
            <Button
              variant="ghost"
              size="icon-xs"
              className="text-muted-foreground hover:text-foreground"
              title={t('新增实例')}
              onClick={() => openForm(null)}
            >
              <PlusIcon />
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon-xs"
                  className="text-muted-foreground hover:text-foreground"
                  title={t('更多操作')}
                >
                  <MoreHorizontalIcon />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-40">
                <DropdownMenuItem
                  onSelect={() => setGroupDialog({ open: true, mode: 'create', name: '' })}
                >
                  {t('新建分组')}
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem disabled={importing} onSelect={() => fileRef.current?.click()}>
                  {t('导入配置')}
                </DropdownMenuItem>
                <DropdownMenuItem disabled={exporting} onSelect={() => void handleExport()}>
                  {t('导出全部配置')}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </span>
        </SidebarGroupLabel>
        <SidebarGroupContent>
          {loading &&
            Array.from({ length: 3 }, (_, index) => (
              <SidebarMenu key={index}>
                <SidebarMenuItem>
                  <SidebarMenuSkeleton showIcon />
                </SidebarMenuItem>
              </SidebarMenu>
            ))}

          {!loading && error && (
            <div className="px-2 py-1 text-xs text-muted-foreground">
              {t(error)}
              <button
                type="button"
                className="ml-1 underline underline-offset-2 hover:text-foreground"
                onClick={() => void load()}
              >
                {t('重试')}
              </button>
            </div>
          )}

          {!loading &&
            !error &&
            groupState.groups.map((group) => {
              const groupItems = visibleItems.filter(
                (item) => (groupState.assignments[item.id] ?? DEFAULT_GROUP_ID) === group.id,
              )
              const isCollapsed = !!collapsed[group.id]
              return (
                <div
                  key={group.id}
                  onDragOver={(event) => event.preventDefault()}
                  onDrop={(event) => handleGroupDrop(event, group.id)}
                >
                  <div
                    draggable
                    onDragStart={(event) => {
                      event.dataTransfer.setData(GROUP_DRAG_TYPE, group.id)
                      event.dataTransfer.effectAllowed = 'move'
                    }}
                    className="group/group-row flex h-7 cursor-grab items-center gap-1 rounded-md px-1.5 text-xs text-muted-foreground transition-colors hover:bg-sidebar-accent hover:text-sidebar-foreground"
                  >
                    <button
                      type="button"
                      className="flex size-5 cursor-pointer items-center justify-center rounded-sm hover:bg-sidebar-accent"
                      onClick={() =>
                        setCollapsed((prev) => ({ ...prev, [group.id]: !prev[group.id] }))
                      }
                    >
                      <ChevronRightIcon
                        className={cn(
                          'size-3.5 transition-transform duration-200',
                          !isCollapsed && 'rotate-90',
                        )}
                      />
                    </button>
                    <span className="truncate font-medium">
                      {group.id === DEFAULT_GROUP_ID && group.name === '默认分组'
                        ? t('默认分组')
                        : group.name}
                    </span>
                    <span className="ml-auto rounded-full bg-sidebar-accent px-1.5 py-0.5 text-[10px] tabular-nums group-hover/group-row:bg-background/70">
                      {groupItems.length}
                    </span>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <button
                          type="button"
                          className="flex size-5 items-center justify-center rounded-sm opacity-0 transition-opacity group-hover/group-row:opacity-100 hover:bg-sidebar-accent focus-visible:opacity-100"
                          onClick={(event) => event.stopPropagation()}
                        >
                          <MoreHorizontalIcon className="size-3.5" />
                        </button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="w-32">
                        <DropdownMenuItem
                          onSelect={() =>
                            setGroupDialog({
                              open: true,
                              mode: 'rename',
                              id: group.id,
                              name: group.name,
                            })
                          }
                        >
                          {t('重命名')}
                        </DropdownMenuItem>
                        {group.id !== DEFAULT_GROUP_ID && (
                          <DropdownMenuItem
                            variant="destructive"
                            onSelect={() => setDeleteGroupId(group.id)}
                          >
                            {t('删除分组')}
                          </DropdownMenuItem>
                        )}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>

                  <AnimatePresence initial={false}>
                    {!isCollapsed && (
                      <motion.div
                        key={`${group.id}-items`}
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: 'auto', opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        transition={{ duration: 0.18, ease: 'easeOut' }}
                        className="overflow-hidden"
                      >
                        <SidebarMenu className="relative ml-2.5 w-auto! min-w-0 gap-0.5 border-l border-sidebar-border/70 pl-2">
                      {groupItems.map((item) => (
                        <SidebarMenuItem
                          key={item.id}
                          className="relative before:absolute before:top-1/2 before:-left-2 before:h-px before:w-2 before:bg-sidebar-border/70"
                          draggable
                          onDragStart={(event) => {
                            event.dataTransfer.setData(INSTANCE_DRAG_TYPE, String(item.id))
                            event.dataTransfer.effectAllowed = 'move'
                          }}
                          onDragOver={(event) => event.preventDefault()}
                          onDrop={(event) => {
                            event.preventDefault()
                            event.stopPropagation()
                            const instanceId = event.dataTransfer.getData(INSTANCE_DRAG_TYPE)
                            if (instanceId && Number(instanceId) !== item.id) {
                              moveInstance(Number(instanceId), group.id, item.id)
                            }
                          }}
                        >
                          <SidebarMenuButton
                            title={item.name}
                            isActive={activeInstanceId === item.id}
                            onClick={() => navigate(`/query-task?instance=${item.id}`)}
                          >
                            <DatabaseIcon className="text-muted-foreground" />
                            <span className="truncate">{item.name}</span>
                          </SidebarMenuButton>
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <SidebarMenuAction
                                showOnHover
                                title={t('实例操作')}
                              >
                                {copyingId === item.id || syncingId === item.id ? (
                                  <Loader2Icon className="animate-spin" />
                                ) : (
                                  <MoreHorizontalIcon />
                                )}
                              </SidebarMenuAction>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="start" side="right" className="w-44">
                              <DropdownMenuItem
                                onSelect={() => navigate(`/query-task?instance=${item.id}`)}
                              >
                                {t('用它新建查询')}
                              </DropdownMenuItem>
                              <DropdownMenuItem
                                disabled={syncingId === item.id}
                                onSelect={() => void handleSync(item)}
                              >
                                {t('同步数据库')}
                              </DropdownMenuItem>
                              <DropdownMenuSub>
                                <DropdownMenuSubTrigger>{t('复制连接信息')}</DropdownMenuSubTrigger>
                                <DropdownMenuSubContent className="w-48">
                                  {COPY_OPTIONS.map((option) => (
                                    <DropdownMenuItem
                                      key={option.kind}
                                      onSelect={() => void copyConnection(item, option.kind)}
                                    >
                                      {t(option.label)}
                                    </DropdownMenuItem>
                                  ))}
                                </DropdownMenuSubContent>
                              </DropdownMenuSub>
                              <DropdownMenuSeparator />
                              <DropdownMenuItem onSelect={() => openForm(item)}>
                                {t('编辑')}
                              </DropdownMenuItem>
                              <DropdownMenuItem
                                variant="destructive"
                                onSelect={() => setDeleteTarget(item)}
                              >
                                {t('删除')}
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </SidebarMenuItem>
                      ))}
                      {groupItems.length === 0 && !keyword && (
                        <div className="my-1 flex flex-col items-center gap-1 rounded-lg border border-dashed border-sidebar-border px-2 py-3 text-[11px] text-muted-foreground">
                          <DatabaseIcon className="size-3.5 opacity-50" />
                          {t('拖入实例')}
                        </div>
                      )}
                        </SidebarMenu>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              )
            })}

          {!loading && !error && visibleItems.length === 0 && (
            <div className="mx-2 my-1 flex flex-col items-center gap-1 rounded-lg border border-dashed border-sidebar-border px-2 py-4 text-[11px] text-muted-foreground">
              <DatabaseIcon className="size-4 opacity-50" />
              {keyword ? t('无匹配实例') : t('暂无实例')}
            </div>
          )}
        </SidebarGroupContent>
      </SidebarGroup>

      <input
        ref={fileRef}
        type="file"
        accept=".json,application/json"
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0]
          event.target.value = ''
          if (file) {
            void handleImport(file)
          }
        }}
      />

      <InstanceFormDialog
        open={formOpen}
        instance={editing}
        onOpenChange={(open) => {
          setFormOpen(open)
          if (!open) {
            setEditing(null)
          }
        }}
        onSaved={() => {
          void load()
          window.dispatchEvent(new Event(INSTANCES_UPDATED_EVENT))
        }}
      />

      <Dialog
        open={groupDialog.open}
        onOpenChange={(open) => setGroupDialog((prev) => ({ ...prev, open }))}
      >
        <DialogContent className="sm:max-w-sm" aria-describedby={undefined}>
          <DialogHeader>
            <DialogTitle>
              {groupDialog.mode === 'create' ? t('新建分组') : t('重命名分组')}
            </DialogTitle>
          </DialogHeader>
          <Input
            value={groupDialog.name}
            placeholder={t('分组名称')}
            onChange={(event) => setGroupDialog((prev) => ({ ...prev, name: event.target.value }))}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault()
                submitGroupDialog()
              }
            }}
          />
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setGroupDialog((prev) => ({ ...prev, open: false }))}
            >
              {t('取消')}
            </Button>
            <Button onClick={submitGroupDialog}>{t('保存')}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog
        open={!!deleteGroupId}
        onOpenChange={(open) => {
          if (!open) {
            setDeleteGroupId(null)
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('删除该分组？')}</AlertDialogTitle>
            <AlertDialogDescription>
              {t('组内实例会回到默认分组，不会被删除。')}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('取消')}</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={confirmDeleteGroup}>
              {t('删除')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={!!deleteTarget}
        onOpenChange={(open) => {
          if (!open) {
            setDeleteTarget(null)
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t('删除实例「{name}」？', { name: deleteTarget?.name ?? '' })}
            </AlertDialogTitle>
            <AlertDialogDescription>{t('删除后无法恢复，请谨慎操作。')}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>{t('取消')}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={deleting}
              onClick={(event) => {
                event.preventDefault()
                void confirmDelete()
              }}
            >
              {deleting && <Loader2Icon className="animate-spin" />}
              {t('删除')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Dialog open={importErrorsOpen} onOpenChange={setImportErrorsOpen}>
        <DialogContent className="sm:max-w-md" aria-describedby={undefined}>
          <DialogHeader>
            <DialogTitle>{t('导入结果')}</DialogTitle>
          </DialogHeader>
          <div className="max-h-64 overflow-y-auto rounded-md border p-3 text-xs">
            <ul className="flex flex-col gap-1.5">
              {importErrors.map((message, index) => (
                <li key={index} className="text-muted-foreground">
                  {message}
                </li>
              ))}
            </ul>
          </div>
          <DialogFooter>
            <Button onClick={() => setImportErrorsOpen(false)}>{t('关闭')}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
