package main

import (
	"io/fs"
	"testing"

	"my-bulker/internal/bootstrap"
)

// TestFrontendDistEmbedded 验证前端嵌入目录与静态服务路径一致，避免更新后白屏。
func TestFrontendDistEmbedded(t *testing.T) {
	if _, err := fs.Sub(frontendFS, bootstrap.FrontendDistDir); err != nil {
		t.Fatalf("embedded frontend dir %q not found: %v", bootstrap.FrontendDistDir, err)
	}
	if _, err := fs.Stat(frontendFS, bootstrap.FrontendDistDir+"/index.html"); err != nil {
		t.Fatalf("embedded frontend index missing: %v", err)
	}
}
