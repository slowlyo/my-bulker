import { useCallback, useEffect, useState } from 'react'
import { ExternalLinkIcon, Loader2Icon, RefreshCwIcon } from 'lucide-react'
import { toast } from 'sonner'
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
import { checkUpdate, type UpdateInfo } from '@/services/config'

const REPOSITORY_URL = 'https://github.com/slowlyo/my-bulker'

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
            {info.runtime_mode === 'desktop' ? t('桌面版') : t('服务端')}
          </Badge>
        )}
        {error && <span className="text-destructive">{error}</span>}
        {!error && info?.update_available && (
          <>
            <span className="text-emerald-600 dark:text-emerald-400">
              {t('发现新版本 {version}', { version: info.latest_version })}
            </span>
            {info.recommended_asset ? (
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
                  {t('下载 {size}', { size: formatSize(info.recommended_asset.size) })}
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
                      <span className="ml-auto shrink-0 text-muted-foreground">
                        {formatSize(asset.size)}
                      </span>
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
    </footer>
  )
}
