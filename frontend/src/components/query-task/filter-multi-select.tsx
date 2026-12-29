import { useId, useMemo, useState } from 'react'
import { ChevronDownIcon, SearchIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { useI18n } from '@/i18n'
import { cn } from '@/lib/utils'

export interface FilterOption {
  value: string
  label: string
}

interface MultiSelectFilterProps {
  allLabel: string
  options: FilterOption[]
  selected: string[]
  onChange: (values: string[]) => void
  searchable?: boolean
  searchPlaceholder?: string
  emptyLabel?: string
  className?: string
  contentClassName?: string
}

// 下拉多选筛选器，支持可选搜索与单项清空
export function MultiSelectFilter({
  allLabel,
  options,
  selected,
  onChange,
  searchable = false,
  searchPlaceholder,
  emptyLabel,
  className,
  contentClassName,
}: MultiSelectFilterProps) {
  const { t } = useI18n()
  const idPrefix = useId()
  const [open, setOpen] = useState(false)
  const [keyword, setKeyword] = useState('')

  const filteredOptions = useMemo(() => {
    const value = keyword.trim().toLowerCase()
    if (!searchable || !value) {
      return options
    }
    return options.filter((option) =>
      `${option.label} ${option.value}`.toLowerCase().includes(value),
    )
  }, [keyword, options, searchable])

  const selectedLabels = selected
    .map((value) => options.find((option) => option.value === value)?.label)
    .filter((label): label is string => !!label)
  const triggerLabel =
    selectedLabels.length === 0
      ? allLabel
      : selectedLabels.length === 1
        ? selectedLabels[0]
        : `${selectedLabels[0]} +${selectedLabels.length - 1}`

  // 切换单个选项，保持当前下拉打开
  function toggleOption(value: string) {
    onChange(selected.includes(value) ? selected.filter((item) => item !== value) : [...selected, value])
  }

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (!next) {
          setKeyword('')
        }
      }}
    >
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          className={cn(
            'h-8 w-32 justify-between rounded-lg border-border/80 bg-background px-2.5 text-sm font-normal shadow-none',
            selected.length > 0 && 'border-foreground/20',
            className,
          )}
        >
          <span className="truncate">{triggerLabel}</span>
          <ChevronDownIcon className="size-3.5 opacity-60" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className={contentClassName}>
        {searchable && (
          <div className="relative mb-1.5">
            <SearchIcon className="pointer-events-none absolute top-1/2 left-2 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={keyword}
              onChange={(event) => setKeyword(event.target.value)}
              placeholder={searchPlaceholder}
              className="h-8 rounded-md border-border/70 bg-background pr-2 pl-7 text-xs shadow-none"
              autoFocus
            />
          </div>
        )}
        <div className="max-h-64 overflow-y-auto">
          {filteredOptions.length === 0 ? (
            <div className="px-2 py-2 text-center text-xs text-muted-foreground">{emptyLabel}</div>
          ) : (
            filteredOptions.map((option) => {
              const id = `${idPrefix}-${option.value}`
              const checked = selected.includes(option.value)
              return (
                <label
                  key={option.value}
                  htmlFor={id}
                  className={cn(
                    'flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm transition-colors hover:bg-accent/70',
                    checked && 'bg-accent/50',
                  )}
                >
                  <Checkbox
                    id={id}
                    checked={checked}
                    onCheckedChange={() => toggleOption(option.value)}
                  />
                  <span className="truncate">{option.label}</span>
                </label>
              )
            })
          )}
        </div>
        {selected.length > 0 && (
          <div className="mt-1 border-t border-border/60 px-2 pt-2">
            <button
              type="button"
              className="cursor-pointer text-xs text-muted-foreground transition-colors hover:text-foreground"
              onClick={() => onChange([])}
            >
              {t('清空')}
            </button>
          </div>
        )}
      </PopoverContent>
    </Popover>
  )
}
