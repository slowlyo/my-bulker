package appmeta

import "testing"

// TestDisplayVersion 验证版本注入为空时回退默认版本。
func TestDisplayVersion(t *testing.T) {
	original := Version
	t.Cleanup(func() {
		Version = original
	})

	Version = "v1.2.3"
	if got := DisplayVersion(); got != "v1.2.3" {
		t.Fatalf("unexpected injected version: %q", got)
	}
	Version = ""
	if got := DisplayVersion(); got != defaultVersion {
		t.Fatalf("unexpected fallback version: %q", got)
	}
}

// TestRuntimeModeName 验证容器环境仅覆盖服务端运行标识。
func TestRuntimeModeName(t *testing.T) {
	t.Setenv("MY_BULKER_CONTAINER", "")
	if got := RuntimeModeName(); got != RuntimeMode {
		t.Fatalf("unexpected default runtime mode: %q", got)
	}
	t.Setenv("MY_BULKER_CONTAINER", "1")
	if got := RuntimeModeName(); got != "container" {
		t.Fatalf("unexpected container runtime mode: %q", got)
	}
}
