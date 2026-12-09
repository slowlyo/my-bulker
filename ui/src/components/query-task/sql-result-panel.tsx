import { useEffect, useState } from 'react'
import { CodeIcon } from 'lucide-react'
import { useI18n } from '@/i18n'
import { Button } from '@/components/ui/button'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { SqlEditor } from '@/components/sql-editor'
import type { QueryTaskSQLGroup } from '@/services/query-task'
import { ResultTable } from './result-table'

interface SqlResultPanelProps {
  sqls: QueryTaskSQLGroup[]
  refreshToken: number
}

// 查询结果面板：按 SQL 切换结果表
export function SqlResultPanel({ sqls, refreshToken }: SqlResultPanelProps) {
  const { t } = useI18n()
  const [activeId, setActiveId] = useState(sqls[0] ? String(sqls[0].id) : '')
  const [showSql, setShowSql] = useState(false)
  const activeSql = sqls.find((sql) => String(sql.id) === activeId) ?? sqls[0]

  // SQL 列表刷新后，若当前选中项已不存在则回退到第一条
  useEffect(() => {
    if (sqls.length > 0 && !sqls.some((sql) => String(sql.id) === activeId)) {
      setActiveId(String(sqls[0].id))
    }
  }, [sqls, activeId])

  if (!activeSql) {
    return (
      <div className="flex h-40 items-center justify-center rounded-lg border text-sm text-muted-foreground">
        {t('暂无 SQL 执行结果')}
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Tabs value={activeId} onValueChange={setActiveId}>
          <TabsList>
            {sqls.map((sql) => (
              <TabsTrigger key={sql.id} value={String(sql.id)}>
                SQL #{sql.sql_order}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
        <Button variant="outline" size="sm" onClick={() => setShowSql((value) => !value)}>
          <CodeIcon />
          {showSql ? t('隐藏 SQL') : t('查看 SQL')}
        </Button>
      </div>

      {showSql && <SqlEditor value={activeSql.sql_content} height="180px" readOnly />}

      <ResultTable
        key={activeSql.id}
        sqlId={activeSql.id}
        sqlOrder={activeSql.sql_order}
        refreshToken={refreshToken}
      />
    </div>
  )
}
