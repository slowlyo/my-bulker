import type { CSSProperties } from 'react'
import { motion } from 'motion/react'
import { Outlet, useLocation } from 'react-router-dom'
import { SidebarInset, SidebarProvider, SidebarTrigger } from '@/components/ui/sidebar'
import { TooltipProvider } from '@/components/ui/tooltip'
import { AppFooter } from './app-footer'
import { AppSidebar } from './app-sidebar'

// 应用骨架：侧边栏 + 路由内容区 + 页脚
export function AppLayout() {
  const { pathname } = useLocation()

  return (
    <TooltipProvider>
      <SidebarProvider style={{ '--sidebar-width': '15rem' } as CSSProperties}>
        <AppSidebar />
        <SidebarInset>
          <div className="flex items-center gap-2 px-2 pt-2 md:hidden">
            <SidebarTrigger />
          </div>
          <div className="flex flex-1 flex-col gap-4 p-4 md:p-6">
            <motion.div
              key={pathname}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.28, ease: 'easeOut' }}
              className="flex flex-1 flex-col gap-4"
            >
              <Outlet />
            </motion.div>
          </div>
          <AppFooter />
        </SidebarInset>
      </SidebarProvider>
    </TooltipProvider>
  )
}
