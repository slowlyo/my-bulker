// 仅允许可信 GitHub 域名的 https 外链在新标签页打开
export function openExternalLink(url: string) {
  const target = new URL(url, window.location.origin)
  if (target.protocol !== 'https:' || target.hostname !== 'github.com') {
    return
  }
  const link = document.createElement('a')
  link.href = target.toString()
  link.target = '_blank'
  link.rel = 'noreferrer'
  link.click()
}
