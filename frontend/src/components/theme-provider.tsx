import type { ComponentProps } from 'react'
import { ThemeProvider as NextThemesProvider } from 'next-themes'

// 主题容器：切换 html 上的 .dark 类，默认跟随系统
export function ThemeProvider({ children, ...props }: ComponentProps<typeof NextThemesProvider>) {
  return (
    <NextThemesProvider
      attribute="class"
      defaultTheme="system"
      enableSystem
      disableTransitionOnChange
      {...props}
    >
      {children}
    </NextThemesProvider>
  )
}
