package main

import "embed"

// 嵌入前端构建产物供服务端静态文件服务使用。
//
//go:embed all:web/dist
var frontendFS embed.FS
