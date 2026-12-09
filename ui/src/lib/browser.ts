// 在系统浏览器打开外链，桌面端优先走 Wails 运行时
export function openExternalLink(url: string) {
  const runtime = (window as unknown as { runtime?: { BrowserOpenURL?: (value: string) => void } })
    .runtime
  if (typeof runtime?.BrowserOpenURL === 'function') {
    runtime.BrowserOpenURL(url)
    return
  }
  const wailsInvoke = (window as unknown as { WailsInvoke?: (value: string) => void }).WailsInvoke
  if (typeof wailsInvoke === 'function') {
    wailsInvoke(`BO:${url}`)
    return
  }
  window.open(url, '_blank', 'noreferrer')
}
