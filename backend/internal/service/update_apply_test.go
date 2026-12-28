package service

import (
	"archive/tar"
	"bytes"
	"compress/gzip"
	"context"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"
)

// makeUpdateArchive 构造包含 README 与主程序的发布包，模拟 GitHub Release 资产。
func makeUpdateArchive(t *testing.T, binary []byte) []byte {
	t.Helper()
	var buffer bytes.Buffer
	gzipWriter := gzip.NewWriter(&buffer)
	tarWriter := tar.NewWriter(gzipWriter)
	for name, content := range map[string][]byte{"README.md": []byte("readme"), "my-bulker": binary} {
		if err := tarWriter.WriteHeader(&tar.Header{Name: name, Mode: 0755, Size: int64(len(content))}); err != nil {
			t.Fatalf("write header failed: %v", err)
		}
		if _, err := tarWriter.Write(content); err != nil {
			t.Fatalf("write content failed: %v", err)
		}
	}
	if err := tarWriter.Close(); err != nil {
		t.Fatalf("close tar failed: %v", err)
	}
	if err := gzipWriter.Close(); err != nil {
		t.Fatalf("close gzip failed: %v", err)
	}
	return buffer.Bytes()
}

// TestDownloadAndReplaceBinary 验证下载发布包后能提取并替换目标二进制。
func TestDownloadAndReplaceBinary(t *testing.T) {
	binary := append([]byte("\x7fELF"), []byte("new-binary")...)
	archive := makeUpdateArchive(t, binary)
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		_, _ = w.Write(archive)
	}))
	defer server.Close()

	target := filepath.Join(t.TempDir(), "bin", "my-bulker")
	if err := os.MkdirAll(filepath.Dir(target), 0755); err != nil {
		t.Fatalf("mkdir failed: %v", err)
	}
	if err := os.WriteFile(target, []byte("old-binary"), 0755); err != nil {
		t.Fatalf("write old binary failed: %v", err)
	}

	if err := downloadAndReplaceBinary(context.Background(), server.URL, target); err != nil {
		t.Fatalf("replace failed: %v", err)
	}
	content, err := os.ReadFile(target)
	if err != nil {
		t.Fatalf("read target failed: %v", err)
	}
	if !bytes.Equal(content, binary) {
		t.Fatalf("unexpected binary content: %q", content)
	}
	info, err := os.Stat(target)
	if err != nil {
		t.Fatalf("stat failed: %v", err)
	}
	if info.Mode().Perm()&0111 == 0 {
		t.Fatalf("binary is not executable: %v", info.Mode())
	}
}

// TestDownloadAndReplaceBinaryRejectsInvalidELF 验证损坏包不会覆盖现有二进制。
func TestDownloadAndReplaceBinaryRejectsInvalidELF(t *testing.T) {
	archive := makeUpdateArchive(t, []byte("not-elf"))
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		_, _ = w.Write(archive)
	}))
	defer server.Close()

	target := filepath.Join(t.TempDir(), "bin", "my-bulker")
	if err := os.MkdirAll(filepath.Dir(target), 0755); err != nil {
		t.Fatalf("mkdir failed: %v", err)
	}
	if err := os.WriteFile(target, []byte("old-binary"), 0755); err != nil {
		t.Fatalf("write old binary failed: %v", err)
	}

	if err := downloadAndReplaceBinary(context.Background(), server.URL, target); err == nil {
		t.Fatal("expected invalid elf error")
	}
	content, err := os.ReadFile(target)
	if err != nil {
		t.Fatalf("read target failed: %v", err)
	}
	if string(content) != "old-binary" {
		t.Fatalf("existing binary was modified: %q", content)
	}
}
