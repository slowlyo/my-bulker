export interface ParsedConnection {
  host: string
  port: number
  username: string
  password: string
  database: string
  params: Array<{ key: string; value: string }>
}

// 解析 MySQL 连接 URL 或 user:pass@tcp(host:port)/db 形式的 DSN
export function parseConnectionUrl(input: string): ParsedConnection | null {
  const raw = input.trim()
  if (!raw) {
    return null
  }

  try {
    const url = new URL(raw.replace(/^jdbc:/i, ''))
    if (!['mysql:', 'mysql2:', 'mariadb:'].includes(url.protocol)) {
      return null
    }

    let username = decodeURIComponent(url.username)
    let password = decodeURIComponent(url.password)
    const params: Array<{ key: string; value: string }> = []
    for (const [key, value] of url.searchParams.entries()) {
      const name = key.toLowerCase()
      // JDBC 习惯把账号密码放在查询参数里，它们不是连接参数
      if (name === 'user' || name === 'username') {
        username = username || value
      } else if (name === 'password') {
        password = password || value
      } else {
        params.push({ key, value })
      }
    }

    return {
      host: url.hostname.replace(/^\[|\]$/g, ''),
      port: url.port ? Number(url.port) : 3306,
      username,
      password,
      database: decodeURIComponent(url.pathname.replace(/^\//, '')),
      params,
    }
  } catch {
    // 继续尝试 DSN 格式
  }

  const matched = raw.match(
    /^([^:@/]+)(?::([^@/]*))?@tcp\(([^:)]+):(\d+)\)\/([^?]*)(?:\?(.*))?$/,
  )
  if (!matched) {
    return null
  }

  const [, username, password, host, port, database, search] = matched
  return {
    host,
    port: Number(port),
    username,
    password: password ?? '',
    database,
    params: [...new URLSearchParams(search ?? '').entries()].map(([key, value]) => ({
      key,
      value,
    })),
  }
}
