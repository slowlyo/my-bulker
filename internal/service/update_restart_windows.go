//go:build windows

package service

import "errors"

// restartWithBinary 在 Windows 上不提供容器自更新重启。
func restartWithBinary(string) error {
	return errors.New("当前平台不支持一键更新")
}
