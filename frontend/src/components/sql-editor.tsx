import { useRef, useState, type MouseEvent } from 'react'
import { useTheme } from 'next-themes'
import { sql } from '@codemirror/lang-sql'
import CodeMirror, { type ReactCodeMirrorRef } from '@uiw/react-codemirror'
import { CheckIcon, CodeIcon, CopyIcon } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useI18n } from '@/i18n'
import { cn } from '@/lib/utils'

interface SqlEditorProps {
  value: string
  onChange?: (value: string) => void
  readOnly?: boolean
  height?: string
  placeholder?: string
  invalid?: boolean
}

// SQL 编辑器：顶部工具栏、底部状态栏与语法高亮
export function SqlEditor({
  value,
  onChange,
  readOnly = false,
  height = '360px',
  placeholder,
  invalid = false,
}: SqlEditorProps) {
  const [copied, setCopied] = useState(false)
  const editorRef = useRef<ReactCodeMirrorRef>(null)
  const { resolvedTheme } = useTheme()
  const { t } = useI18n()
  const lineCount = value ? value.split('\n').length : 0
  const isEmpty = value.trim().length === 0
  const fill = height === '100%'

  // 点击编辑器空白区域时把焦点交还给 CodeMirror，并将光标移到文末
  function handleContentMouseDown(event: MouseEvent<HTMLDivElement>) {
    if (readOnly || (event.target as HTMLElement).closest('.cm-content')) {
      return
    }
    const view = editorRef.current?.view
    if (!view) {
      return
    }
    event.preventDefault()
    view.focus()
    view.dispatch({ selection: { anchor: view.state.doc.length } })
  }

  // 复制当前 SQL 内容
  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(value)
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch {
      toast.error(t('复制失败'))
    }
  }

  return (
    <div
      className={cn(
        'overflow-hidden rounded-lg border border-border/80 bg-background/50 shadow-xs transition-all focus-within:border-foreground/20 focus-within:ring-2 focus-within:ring-ring/15',
        fill && 'flex h-full min-h-0 flex-col',
        invalid && 'border-destructive ring-2 ring-destructive/10',
      )}
    >
      <div className="flex shrink-0 items-center justify-between border-b border-border/60 bg-muted/30 px-3 py-2">
        <span className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
          <CodeIcon className="size-3.5" />
          SQL
        </span>
        <div className="flex items-center gap-1">
          {lineCount > 0 && (
            <span className="text-[11px] text-muted-foreground">{t('{n} 行', { n: lineCount })}</span>
          )}
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon-xs"
                className="text-muted-foreground"
                onClick={() => void handleCopy()}
              >
                {copied ? <CheckIcon /> : <CopyIcon />}
              </Button>
            </TooltipTrigger>
            <TooltipContent>{t('复制 SQL')}</TooltipContent>
          </Tooltip>
        </div>
      </div>

      <div
        className={cn('relative', fill && 'min-h-0 flex-1')}
        onMouseDown={handleContentMouseDown}
      >
        <CodeMirror
          ref={editorRef}
          value={value}
          height={fill ? '100%' : height}
          placeholder={!readOnly ? t('在此输入 SQL') : undefined}
          theme={resolvedTheme === 'dark' ? 'dark' : 'none'}
          extensions={[sql()]}
          editable={!readOnly}
          readOnly={readOnly}
          basicSetup={{
            lineNumbers: true,
            foldGutter: false,
            highlightActiveLine: false,
          }}
          onChange={(next) => onChange?.(next)}
          className={cn(
            '[&_.cm-editor]:bg-transparent! [&_.cm-editor]:outline-none [&_.cm-editor.cm-focused]:outline-none',
            '[&_.cm-scroller]:font-mono [&_.cm-scroller]:text-[13px] [&_.cm-scroller]:leading-5',
            '[&_.cm-content]:px-2.5 [&_.cm-content]:py-2.5 [&_.cm-gutters]:border-r [&_.cm-gutters]:border-border/60 [&_.cm-gutters]:bg-transparent! [&_.cm-gutters]:text-muted-foreground/70',
            '[&_.cm-lineNumbers_.cm-gutterElement]:px-2.5',
            '[&_.cm-placeholder]:text-muted-foreground/60',
            // 空内容时隐藏行号，避免只剩一个孤立的「1」
            isEmpty && '[&_.cm-gutters]:hidden!',
            fill && '[&_.cm-editor]:h-full',
          )}
        />
      </div>

      <div className="flex shrink-0 items-center justify-between border-t border-border/60 bg-muted/20 px-3 py-1.5 text-[11px] text-muted-foreground">
        <span className="truncate">
          {readOnly ? t('只读 SQL') : placeholder || t('支持多条 SQL，以分号分隔')}
        </span>
        <span className="font-mono tracking-wide">SQL</span>
      </div>
    </div>
  )
}
