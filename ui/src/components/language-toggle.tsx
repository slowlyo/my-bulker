import { CheckIcon, LanguagesIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { LOCALE_OPTIONS, useI18n } from '@/i18n'

// 语言切换：语言名称用各自母语展示，避免用户找不到自己的语言
export function LanguageToggle({ collapsed = false }: { collapsed?: boolean }) {
  const { locale, setLocale, t } = useI18n()

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size={collapsed ? 'icon' : 'icon-sm'}
          title={t('切换语言')}
          className="text-muted-foreground hover:text-foreground"
        >
          <LanguagesIcon />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        side={collapsed ? 'right' : 'top'}
        className="max-h-80 w-40 overflow-y-auto"
      >
        {LOCALE_OPTIONS.map((option) => (
          <DropdownMenuItem key={option.value} onSelect={() => setLocale(option.value)}>
            {option.label}
            {locale === option.value && <CheckIcon className="ml-auto" />}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
