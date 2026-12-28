//go:build !windows

package service

import (
	"os"
	"path/filepath"
	"syscall"
)

// restartWithBinary 用新二进制替换当前进程，保持监听参数与环境变量不变。
func restartWithBinary(path string) error {
	abs, err := filepath.Abs(path)
	if err != nil {
		return err
	}
	args := append([]string{abs}, os.Args[1:]...)
	return syscall.Exec(abs, args, os.Environ())
}
