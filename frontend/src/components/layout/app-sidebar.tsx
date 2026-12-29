import { useCallback, useEffect, useState } from 'react'
import { motion } from 'motion/react'
import {
  ChevronRightIcon,
  DatabaseIcon,
  HistoryIcon,
  PlusIcon,
  SearchIcon,
  SettingsIcon,
  StarIcon,
  XIcon,
} from 'lucide-react'
import { Link, useLocation } from 'react-router-dom'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInput,
  SidebarMenu,
  SidebarMenuAction,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSkeleton,
  SidebarRail,
  useSidebar,
} from '@/components/ui/sidebar'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { ConfigDialog } from '@/components/config/config-dialog'
import { InstanceSidebarGroup } from '@/components/instance/instance-sidebar-group'
import { LanguageToggle } from '@/components/language-toggle'
import { ThemeToggle } from '@/components/theme-toggle'
import { useI18n } from '@/i18n'
import { cn } from '@/lib/utils'
import {
  fetchRecentQueryTasks,
  QUERY_TASKS_UPDATED_EVENT,
  toggleFavorite,
  type QueryTaskSummary,
} from '@/services/query-task'

// 任务状态对应的圆点颜色，执行中额外加脉冲
const STATUS_DOTS: Record<number, string> = {
  0: 'bg-muted-foreground/40',
  1: 'bg-sky-500 animate-pulse',
  2: 'bg-emerald-500',
  3: 'bg-destructive',
}

const TASK_LIMIT = 5

// 将 ISO 时间显示为月/日，按当前语言格式化
function formatDate(value: string, intlLocale: string) {
  const date = new Date(value)
  return Number.isNaN(date.getTime())
    ? ''
    : date.toLocaleDateString(intlLocale, { month: '2-digit', day: '2-digit' })
}

// 应用侧边栏：新建查询入口、最近查询与实例管理
export function AppSidebar() {
  const [tasks, setTasks] = useState<QueryTaskSummary[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')
  const [favoritesOnly, setFavoritesOnly] = useState(false)
  const [configOpen, setConfigOpen] = useState(false)
  const location = useLocation()
  const { t, intlLocale } = useI18n()
  const { state, isMobile, toggleSidebar } = useSidebar()
  // 移动端侧栏以抽屉呈现，只有桌面端折叠时才收成图标栏
  const collapsed = state === 'collapsed' && !isMobile

  // 拉取最近或收藏的查询任务
  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const result = await fetchRecentQueryTasks(TASK_LIMIT, favoritesOnly)
      setTasks(result.items)
    } catch {
      setError(t('任务加载失败'))
    } finally {
      setLoading(false)
    }
  }, [favoritesOnly])

  useEffect(() => {
    void load()
  }, [load])

  // 查询任务变更后同步刷新侧栏
  useEffect(() => {
    const handler = () => void load()
    window.addEventListener(QUERY_TASKS_UPDATED_EVENT, handler)
    return () => window.removeEventListener(QUERY_TASKS_UPDATED_EVENT, handler)
  }, [load])

  // 切换任务收藏状态，相当于置顶常用任务
  async function handleToggleFavorite(task: QueryTaskSummary) {
    try {
      await toggleFavorite(task.id)
      toast.success(t(task.is_favorite ? '已取消收藏' : '已收藏'))
      window.dispatchEvent(new Event(QUERY_TASKS_UPDATED_EVENT))
    } catch {
      toast.error(t('操作失败'))
    }
  }

  const keyword = search.trim().toLowerCase()
  const visibleTasks = keyword
    ? tasks.filter((task) => task.task_name.toLowerCase().includes(keyword))
    : tasks

  return (
    <Sidebar variant="inset" collapsible="icon">
      <SidebarHeader className={cn('gap-0 border-b border-sidebar-border/60 px-3 pt-3.5 pb-3', collapsed && 'items-center px-1.5')}>
        {collapsed ? (
          <button
            type="button"
            title={t('展开侧栏')}
            onClick={toggleSidebar}
            className="flex size-9 cursor-pointer items-center justify-center rounded-lg transition-colors hover:bg-sidebar-accent"
          >
            <img src="/mysql.png" alt="" className="size-7 object-contain" />
          </button>
        ) : (
          <Link
            to="/query-task"
            className="flex items-center gap-2.5 rounded-lg p-1 ring-sidebar-ring transition-colors outline-hidden hover:bg-sidebar-accent/60 focus-visible:ring-2"
          >
            <img src="/mysql.png" alt="" className="size-7 shrink-0 object-contain" />
            <span className="min-w-0 flex-1 truncate text-sm font-semibold tracking-tight">
              My Bulker
            </span>
          </Link>
        )}
      </SidebarHeader>
      <SidebarContent>
        {collapsed ? (
          <SidebarMenu className="items-center gap-1 px-2 pt-1">
            <SidebarMenuItem>
              <SidebarMenuButton asChild tooltip={t('新建查询')} className="justify-center">
                <Link to="/query-task">
                  <PlusIcon />
                </Link>
              </SidebarMenuButton>
            </SidebarMenuItem>
            <SidebarMenuItem>
              <SidebarMenuButton tooltip={t('最近查询')} onClick={toggleSidebar}>
                <HistoryIcon />
              </SidebarMenuButton>
            </SidebarMenuItem>
            <SidebarMenuItem>
              <SidebarMenuButton tooltip={t('实例')} onClick={toggleSidebar}>
                <DatabaseIcon />
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        ) : (
          <>
            <div className="flex flex-col gap-2 px-3 py-2">
              <Button asChild size="sm" className="h-9 justify-center gap-1.5 rounded-lg shadow-sm">
                <Link to="/query-task">
                  <PlusIcon className="size-4" />
                  {t('新建查询')}
                </Link>
              </Button>
              <div className="relative">
                <SearchIcon className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
                <SidebarInput
                  className="h-9 rounded-lg border-sidebar-border bg-background/70 pl-8 pr-8 text-[13px] shadow-xs focus-visible:border-foreground/25 focus-visible:ring-2 focus-visible:ring-ring/25"
                  placeholder={t('搜索任务或实例')}
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  onKeyDown={(event) => {
                    // 搜索框内按 Esc 直接清空，避免逐字删除
                    if (event.key === 'Escape') {
                      setSearch('')
                    }
                  }}
                />
                {search && (
                  <button
                    type="button"
                    title={t('清空搜索')}
                    onClick={() => setSearch('')}
                    className="absolute top-1/2 right-1.5 flex size-5 -translate-y-1/2 cursor-pointer items-center justify-center rounded-sm text-muted-foreground transition-colors hover:bg-sidebar-accent hover:text-foreground"
                  >
                    <XIcon className="size-3.5" />
                  </button>
                )}
              </div>
            </div>

            {loading && (
              <SidebarGroup>
                <SidebarGroupLabel>
                  <span className="invisible">{t('最近')}</span>
                </SidebarGroupLabel>
                <SidebarGroupContent>
                  <SidebarMenu>
                    {Array.from({ length: TASK_LIMIT }, (_, index) => (
                      <SidebarMenuItem key={index}>
                        <SidebarMenuSkeleton showIcon />
                      </SidebarMenuItem>
                    ))}
                  </SidebarMenu>
                </SidebarGroupContent>
              </SidebarGroup>
            )}

            {!loading && error && (
              <div className="px-3 py-2 text-xs text-muted-foreground">
                {error}
                <button
                  type="button"
                  className="ml-1 underline underline-offset-2 hover:text-foreground"
                  onClick={() => void load()}
                >
                  {t('重试')}
                </button>
              </div>
            )}

            {!loading && !error && (
              <SidebarGroup className="mt-1 border-t border-sidebar-border/60 pt-3">
                <SidebarGroupLabel className="sticky top-0 z-10 h-7 justify-between bg-sidebar px-2">
                  <ToggleGroup
                    type="single"
                    variant="outline"
                    size="sm"
                    spacing={0}
                    className="rounded-md border-sidebar-border"
                    value={favoritesOnly ? 'favorites' : 'recent'}
                    onValueChange={(value) => {
                      if (value) {
                        setFavoritesOnly(value === 'favorites')
                      }
                    }}
                  >
                    <ToggleGroupItem value="recent" className="h-6 px-2 text-[11px]">
                      {t('最近')}
                    </ToggleGroupItem>
                    <ToggleGroupItem value="favorites" className="h-6 px-2 text-[11px]">
                      {t('收藏')}
                    </ToggleGroupItem>
                  </ToggleGroup>
                  <Link
                    to="/query-task?tab=history"
                    className="inline-flex items-center gap-0.5 rounded px-1 py-0.5 text-[11px] text-muted-foreground transition-colors hover:bg-sidebar-accent hover:text-foreground"
                  >
                    {t('全部')}
                    <ChevronRightIcon className="size-3" />
                  </Link>
                </SidebarGroupLabel>
                <SidebarGroupContent>
                  <SidebarMenu className="gap-0.5">
                    {visibleTasks.map((task, index) => (
                      <motion.li
                        key={task.id}
                        data-slot="sidebar-menu-item"
                        data-sidebar="menu-item"
                        className="group/menu-item relative"
                        initial={{ opacity: 0, x: -8 }}
                        animate={{ opacity: 1, x: 0 }}
                        transition={{
                          duration: 0.2,
                          delay: Math.min(index * 0.03, 0.15),
                          ease: 'easeOut',
                        }}
                      >
                        <SidebarMenuButton
                          asChild
                          isActive={location.pathname === `/query-task/detail/${task.id}`}
                          className="h-auto items-start gap-2 rounded-lg py-1.5 data-active:ring-1 data-active:ring-foreground/8"
                        >
                          <Link to={`/query-task/detail/${task.id}`} title={task.task_name}>
                            <span
                              className={cn(
                                'mt-1.5 size-1.5 shrink-0 rounded-full',
                                STATUS_DOTS[task.status] ?? STATUS_DOTS[0],
                              )}
                            />
                            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                              <span className="truncate text-[13px] leading-5 font-medium">{task.task_name}</span>
                              <span className="truncate text-[11px] tabular-nums text-muted-foreground/85">
                                {t('{date} · {n} 个库', { date: formatDate(task.created_at, intlLocale), n: task.total_dbs })}
                              </span>
                            </div>
                          </Link>
                        </SidebarMenuButton>
                        <SidebarMenuAction
                          showOnHover
                          title={task.is_favorite ? t('取消收藏') : t('收藏')}
                          className={cn(
                            task.is_favorite && 'text-amber-500 hover:text-amber-500 md:opacity-100',
                          )}
                          onClick={() => void handleToggleFavorite(task)}
                        >
                          <StarIcon className={cn(task.is_favorite && 'fill-current')} />
                        </SidebarMenuAction>
                      </motion.li>
                    ))}
                    {visibleTasks.length === 0 && (
                      <div className="mx-2 my-1 flex flex-col items-center gap-1 rounded-lg border border-dashed border-sidebar-border px-2 py-4 text-[11px] text-muted-foreground">
                        <HistoryIcon className="size-4 opacity-50" />
                        {keyword ? t('无匹配任务') : favoritesOnly ? t('暂无收藏任务') : t('暂无查询记录')}
                      </div>
                    )}
                  </SidebarMenu>
                </SidebarGroupContent>
              </SidebarGroup>
            )}

            <InstanceSidebarGroup search={search} />
          </>
        )}
      </SidebarContent>
      <SidebarFooter className={cn('border-t border-sidebar-border/60 bg-sidebar/50 p-2', collapsed && 'px-2')}>
        {collapsed ? (
          <SidebarMenu className="items-center gap-1">
            <SidebarMenuItem>
              <SidebarMenuButton tooltip={t('配置')} onClick={() => setConfigOpen(true)}>
                <SettingsIcon />
              </SidebarMenuButton>
            </SidebarMenuItem>
            <SidebarMenuItem className="flex justify-center">
              <LanguageToggle collapsed />
            </SidebarMenuItem>
            <SidebarMenuItem className="flex justify-center">
              <ThemeToggle collapsed />
            </SidebarMenuItem>
          </SidebarMenu>
        ) : (
          <div className="flex items-center gap-1">
            <Button
              variant="ghost"
              size="sm"
              className="flex-1 justify-start gap-2 text-muted-foreground hover:text-foreground"
              onClick={() => setConfigOpen(true)}
            >
              <SettingsIcon className="size-4" />
              {t('配置')}
            </Button>
            <LanguageToggle />
            <ThemeToggle />
          </div>
        )}
      </SidebarFooter>
      <SidebarRail />
      <ConfigDialog open={configOpen} onOpenChange={setConfigOpen} />
    </Sidebar>
  )
}
