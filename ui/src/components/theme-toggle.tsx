import { CheckIcon, MonitorIcon, MoonIcon, SunIcon } from 'lucide-react'
import { useTheme } from 'next-themes'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useI18n } from '@/i18n'

// 主题切换：跟随系统时按实际渲染结果给出日月图标
export function ThemeToggle({ collapsed = false }: { collapsed?: boolean }) {
  const { theme, setTheme, resolvedTheme } = useTheme()
  const { t } = useI18n()
  const current = theme ?? 'system'
  const Icon =
    current === 'system' ? MonitorIcon : resolvedTheme === 'dark' ? MoonIcon : SunIcon
  const options = [
    { value: 'light', label: t('浅色'), icon: SunIcon },
    { value: 'dark', label: t('深色'), icon: MoonIcon },
    { value: 'system', label: t('跟随系统'), icon: MonitorIcon },
  ]

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size={collapsed ? 'icon' : 'icon-sm'}
          title={t('切换主题')}
          className="text-muted-foreground hover:text-foreground"
        >
          <Icon />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" side={collapsed ? 'right' : 'top'} className="w-36">
        {options.map((option) => (
          <DropdownMenuItem key={option.value} onSelect={() => setTheme(option.value)}>
            <option.icon />
            {option.label}
            {current === option.value && <CheckIcon className="ml-auto" />}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
