package service

import (
	"archive/tar"
	"compress/gzip"
	"context"
	"errors"
	"fmt"
	"io"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"time"

	"my-bulker/internal/pkg/appmeta"
)

const (
	// 容器内更新后的二进制放在数据卷中，容器重建后仍可复用
	containerBinaryPath = "data/bin/my-bulker"
	maxUpdateArchive    = 128 << 20
)

// 下载安装包可能明显慢于版本检测，单独放宽超时
var updateDownloadClient = &http.Client{Timeout: 5 * time.Minute}

// ApplyContainerUpdate 下载并替换容器数据卷中的二进制，随后重启进程生效。
func (s *UpdateService) ApplyContainerUpdate(ctx context.Context) error {
	if runtime.GOOS != "linux" || appmeta.RuntimeModeName() != "container" {
		return errors.New("仅容器运行方式支持一键更新")
	}

	s.applyMu.Lock()
	defer s.applyMu.Unlock()

	info, err := s.Check(ctx)
	if err != nil {
		return err
	}
	if !info.UpdateAvailable {
		return errors.New("当前已是最新版本")
	}
	if info.Recommended == nil || !strings.HasSuffix(info.Recommended.Name, ".tar.gz") {
		return errors.New("当前环境没有匹配的安装包")
	}

	if err := downloadAndReplaceBinary(ctx, info.Recommended.DownloadURL, containerBinaryPath); err != nil {
		return err
	}

	go func() {
		// 留出时间让接口响应返回前端
		time.Sleep(time.Second)
		if err := restartWithBinary(containerBinaryPath); err != nil {
			log.Printf("ERROR: container update restart failed: %v", err)
		}
	}()
	return nil
}

// downloadAndReplaceBinary 下载发布包并原子替换目标路径上的服务端二进制。
func downloadAndReplaceBinary(ctx context.Context, url, target string) error {
	request, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return fmt.Errorf("创建更新下载请求失败: %w", err)
	}
	request.Header.Set("User-Agent", "my-bulker-updater")

	response, err := updateDownloadClient.Do(request)
	if err != nil {
		return errors.New("更新包下载失败，请检查网络后重试")
	}
	defer response.Body.Close()
	if response.StatusCode < http.StatusOK || response.StatusCode >= http.StatusMultipleChoices {
		return errors.New("更新包下载失败，请检查网络后重试")
	}

	targetDir := filepath.Dir(target)
	if err := os.MkdirAll(targetDir, 0755); err != nil {
		return fmt.Errorf("创建更新目录失败: %w", err)
	}

	gzipReader, err := gzip.NewReader(io.LimitReader(response.Body, maxUpdateArchive))
	if err != nil {
		return errors.New("更新包无法解析")
	}
	defer gzipReader.Close()

	tarReader := tar.NewReader(gzipReader)
	for {
		header, err := tarReader.Next()
		if err == io.EOF {
			break
		}
		if err != nil {
			return errors.New("更新包无法解析")
		}
		// 只取发布包内的主程序，忽略 README 等附加文件
		if header.Typeflag != tar.TypeReg || filepath.Base(header.Name) != "my-bulker" {
			continue
		}
		return replaceBinary(tarReader, targetDir, target)
	}
	return errors.New("更新包中未找到主程序")
}

// replaceBinary 把安装包中的主程序写入临时文件并校验后替换目标二进制。
func replaceBinary(source io.Reader, targetDir, target string) error {
	temp, err := os.CreateTemp(targetDir, ".my-bulker-*")
	if err != nil {
		return fmt.Errorf("创建临时文件失败: %w", err)
	}
	tempName := temp.Name()
	defer func() {
		_ = temp.Close()
		_ = os.Remove(tempName)
	}()

	if _, err := io.Copy(temp, source); err != nil {
		return errors.New("更新包写入失败")
	}
	if err := temp.Sync(); err != nil {
		return fmt.Errorf("更新文件写入失败: %w", err)
	}
	if err := temp.Close(); err != nil {
		return fmt.Errorf("更新文件写入失败: %w", err)
	}
	if err := os.Chmod(tempName, 0755); err != nil {
		return fmt.Errorf("设置更新文件权限失败: %w", err)
	}

	// 检查 ELF 头，避免网络异常时把损坏文件替换上去
	file, err := os.Open(tempName)
	if err != nil {
		return fmt.Errorf("校验更新文件失败: %w", err)
	}
	header := make([]byte, 4)
	_, readErr := io.ReadFull(file, header)
	_ = file.Close()
	if readErr != nil || string(header) != "\x7fELF" {
		return errors.New("更新包格式不正确")
	}

	if err := os.Rename(tempName, target); err != nil {
		return fmt.Errorf("替换程序失败: %w", err)
	}
	return nil
}
