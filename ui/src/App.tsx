import { MotionConfig } from 'motion/react'
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AppLayout } from '@/components/layout/app-layout'
import { Toaster } from '@/components/ui/sonner'
import QueryTaskPage from '@/pages/query-task'
import QueryTaskDetailPage from '@/pages/query-task-detail'

// 路由入口，Wails 环境用 hash 路由避免路径刷新问题
function App() {
  return (
    <MotionConfig reducedMotion="user">
      <HashRouter>
        <Routes>
          <Route element={<AppLayout />}>
            <Route index element={<Navigate to="/query-task" replace />} />
            <Route path="/query-task" element={<QueryTaskPage />} />
            <Route path="/query-task/detail/:id" element={<QueryTaskDetailPage />} />
            <Route path="/instance" element={<Navigate to="/query-task" replace />} />
            <Route path="/config" element={<Navigate to="/query-task" replace />} />
          </Route>
        </Routes>
        <Toaster position="top-center" />
      </HashRouter>
    </MotionConfig>
  )
}

export default App
