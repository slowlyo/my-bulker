import { useState } from 'react'
import { motion } from 'motion/react'
import { useSearchParams } from 'react-router-dom'
import { QuickQueryForm } from '@/components/query-task/quick-query-form'
import { TaskHistory } from '@/components/query-task/task-history'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useI18n } from '@/i18n'

// 查询页：快速查询与历史任务两个页签，模板工具条与页签同行
export default function QueryTaskPage() {
  const { t } = useI18n()
  const [searchParams, setSearchParams] = useSearchParams()
  const [toolbarHost, setToolbarHost] = useState<HTMLDivElement | null>(null)
  const tab = searchParams.get('tab') === 'history' ? 'history' : 'quick'

  return (
    <div className="flex flex-1 flex-col gap-4">
      <Tabs
        value={tab}
        onValueChange={(value) =>
          setSearchParams(value === 'history' ? { tab: 'history' } : {}, { replace: true })
        }
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/50 pb-3">
          <TabsList>
            <TabsTrigger value="quick">{t('快速查询')}</TabsTrigger>
            <TabsTrigger value="history">{t('历史任务')}</TabsTrigger>
          </TabsList>
          <div ref={setToolbarHost} className="flex flex-wrap items-center gap-2" />
        </div>
        <TabsContent value="quick" className="mt-4">
          <motion.div
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.22, ease: 'easeOut' }}
            className="flex flex-1 flex-col gap-4"
          >
            <QuickQueryForm toolbarHost={toolbarHost} />
          </motion.div>
        </TabsContent>
        <TabsContent value="history" className="mt-4">
          <motion.div
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.22, ease: 'easeOut' }}
            className="flex flex-1 flex-col gap-4"
          >
            <TaskHistory />
          </motion.div>
        </TabsContent>
      </Tabs>
    </div>
  )
}
