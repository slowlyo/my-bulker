import { useCallback, useEffect, useState } from 'react'
import { ExternalLinkIcon, Loader2Icon, RefreshCwIcon } from 'lucide-react'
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
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useI18n } from '@/i18n'
import { openExternalLink } from '@/lib/browser'
import {
  applyContainerUpdate,
  checkUpdate,
  fetchServerVersion,
  type UpdateInfo,
} from '@/services/config'

const REPOSITORY_URL = 'https://github.com/slowlyo/my-bulker'
const UPDATE_RESTART_TIMEOUT = 60000

// 发布资产大小转成易读的 MB
function formatSize(size: number) {
  return `${(size / 1024 / 1024).toFixed(1)} MB`
}

// 全局页脚：开源项目入口与版本更新
export function AppFooter() {
  const { t } = useI18n()
  const [info, setInfo] = useState<UpdateInfo>()
  const [error, setError] = useState('')
  const [checking, setChecking] = useState(false)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [applying, setApplying] = useState(false)

  // 检查更新；挂载时静默检查，手动检查时给出提示
  const loadUpdate = useCallback(async (notify = false) => {
    setChecking(true)
    setError('')
    try {
      const result = await checkUpdate()
      setInfo(result)
      if (notify) {
        toast.success(
          result.update_available
            ? t('发现新版本 {version}', { version: result.latest_version })
            : t('当前已是最新版本'),
        )
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : t('检查更新失败')
      setError(message)
      if (notify) {
        toast.error(message)
      }
    } finally {
      setChecking(false)
    }
  }, [])

  useEffect(() => {
    void loadUpdate()
  }, [loadUpdate])

  // 容器内一键更新：下载完成后轮询运行版本，确认新进程已就绪再刷新页面
  async function handleApplyUpdate() {
    if (!info || applying) {
      return
    }
    const targetVersion = info.latest_version
    setConfirmOpen(false)
    setApplying(true)
    try {
      await applyContainerUpdate()
      const deadline = Date.now() + UPDATE_RESTART_TIMEOUT
      while (Date.now() < deadline) {
        await new Promise((resolve) => setTimeout(resolve, 1500))
        try {
          const current = await fetchServerVersion()
          if (current.version === targetVersion) {
            toast.success(t('更新成功，即将刷新页面'))
            window.setTimeout(() => window.location.reload(), 800)
            return
          }
        } catch {
          // 重启期间服务短暂不可用，继续轮询
        }
      }
      throw new Error(t('等待服务重启超时'))
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('更新失败'))
      setApplying(false)
    }
  }

  return (
    <footer className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t px-4 py-2 text-xs text-muted-foreground">
      <div className="flex items-center gap-3">
        <span>Powered by Slowlyo</span>
        <span className="text-border">|</span>
        <a
          className="inline-flex items-center gap-1 transition-colors hover:text-foreground"
          href={REPOSITORY_URL}
          target="_blank"
          rel="noreferrer"
          onClick={(event) => {
            event.preventDefault()
            openExternalLink(REPOSITORY_URL)
          }}
        >
          my-bulker
          <ExternalLinkIcon className="size-3.5" />
        </a>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <span>{t('版本 {version}', { version: info?.current_version ?? __APP_VERSION__ })}</span>
        {info && (
          <Badge variant="outline" className="font-normal">
            {info.runtime_mode === 'container' ? t('容器') : t('服务端')}
          </Badge>
        )}
        {error && <span className="text-destructive">{error}</span>}
        {!error && info?.update_available && (
          <>
            <span className="text-emerald-600 dark:text-emerald-400">
              {t('发现新版本 {version}', { version: info.latest_version })}
            </span>
            {info.runtime_mode === 'container' ? (
              <Button
                size="xs"
                disabled={applying}
                onClick={() => setConfirmOpen(true)}
              >
                {applying ? <Loader2Icon className="animate-spin" /> : <RefreshCwIcon />}
                {applying ? t('正在更新') : t('一键更新')}
              </Button>
            ) : info.recommended_asset ? (
              <Button size="xs" asChild>
                <a
                  href={info.recommended_asset.download_url}
                  target="_blank"
                  rel="noreferrer"
                  onClick={(event) => {
                    event.preventDefault()
                    openExternalLink(info.recommended_asset!.download_url)
                  }}
                >
                  {info.recommended_asset.size > 0
                    ? t('下载 {size}', { size: formatSize(info.recommended_asset.size) })
                    : t('下载')}
                </a>
              </Button>
            ) : (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button size="xs" variant="outline">
                    {t('选择安装包')}
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-64">
                  {info.assets.map((asset) => (
                    <DropdownMenuItem
                      key={asset.name}
                      onSelect={() => openExternalLink(asset.download_url)}
                    >
                      <span className="truncate">{asset.name}</span>
                      {asset.size > 0 && (
                        <span className="ml-auto shrink-0 text-muted-foreground">
                          {formatSize(asset.size)}
                        </span>
                      )}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
            )}
            <a
              className="inline-flex items-center gap-1 underline-offset-4 hover:text-foreground hover:underline"
              href={info.release_url}
              target="_blank"
              rel="noreferrer"
              onClick={(event) => {
                event.preventDefault()
                openExternalLink(info.release_url)
              }}
            >
              {t('发布页')}
            </a>
          </>
        )}
        {!error && info && !info.update_available && <span>{t('已是最新')}</span>}
        <Button variant="outline" size="xs" disabled={checking} onClick={() => void loadUpdate(true)}>
          {checking ? <Loader2Icon className="animate-spin" /> : <RefreshCwIcon />}
          {t('检查更新')}
        </Button>
      </div>

      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('更新到 {version}？', { version: info?.latest_version ?? '' })}</AlertDialogTitle>
            <AlertDialogDescription>
              {t('更新会重启服务，正在执行的任务可能中断。')}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('取消')}</AlertDialogCancel>
            <AlertDialogAction onClick={(event) => {
              event.preventDefault()
              void handleApplyUpdate()
            }}>
              {t('立即更新')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </footer>
  )
}
