package service

import (
	"crypto/rand"
	"crypto/subtle"
	"encoding/hex"
	"errors"
	"strings"

	"my-bulker/internal/model"
)

const (
	MCPEnabledKey  = "mcp_enabled"
	MCPReadOnlyKey = "mcp_read_only"
	MCPTokenKey    = "mcp_token"
)

// MCPConfig MCP 服务配置
type MCPConfig struct {
	Enabled  bool   `json:"enabled"`
	ReadOnly bool   `json:"read_only"`
	Token    string `json:"token"`
	Path     string `json:"path"`
}

// GetMCPConfig 读取 MCP 配置，令牌缺失时自动生成并持久化
func (s *ConfigService) GetMCPConfig() (MCPConfig, error) {
	token, err := s.GetConfig(MCPTokenKey)
	if err != nil || strings.TrimSpace(token) == "" {
		token, err = generateMCPToken()
		if err != nil {
			return MCPConfig{}, err
		}
		if err := s.SetConfig(MCPTokenKey, token); err != nil {
			return MCPConfig{}, err
		}
	}
	return MCPConfig{
		Enabled:  s.getBoolConfig(MCPEnabledKey, false),
		ReadOnly: s.getBoolConfig(MCPReadOnlyKey, false),
		Token:    token,
		Path:     "/mcp",
	}, nil
}

// SetMCPConfig 保存 MCP 配置
func (s *ConfigService) SetMCPConfig(enabled, readOnly bool, token string) error {
	token = strings.TrimSpace(token)
	if token == "" {
		return errors.New("访问令牌不能为空")
	}
	enabledValue := boolConfigValue(enabled)
	readOnlyValue := boolConfigValue(readOnly)
	return s.BatchSetConfig([]model.Config{
		{CKey: MCPEnabledKey, CValue: enabledValue},
		{CKey: MCPReadOnlyKey, CValue: readOnlyValue},
		{CKey: MCPTokenKey, CValue: token},
	})
}

// CheckMCPAuth 校验 MCP 是否启用以及 Authorization Bearer 令牌是否匹配
func (s *ConfigService) CheckMCPAuth(authorization string) bool {
	config, err := s.GetMCPConfig()
	if err != nil || !config.Enabled {
		return false
	}
	token := strings.TrimSpace(strings.TrimPrefix(authorization, "Bearer "))
	if token == "" || len(token) != len(config.Token) {
		return false
	}
	return subtle.ConstantTimeCompare([]byte(token), []byte(config.Token)) == 1
}

// getBoolConfig 读取布尔配置，读取失败时使用默认值
func (s *ConfigService) getBoolConfig(key string, fallback bool) bool {
	value, err := s.GetConfig(key)
	if err != nil {
		return fallback
	}
	return value == "true" || value == "1"
}

// boolConfigValue 将布尔值转成配置表存储格式
func boolConfigValue(value bool) string {
	if value {
		return "true"
	}
	return "false"
}

// generateMCPToken 生成随机访问令牌
func generateMCPToken() (string, error) {
	buffer := make([]byte, 24)
	if _, err := rand.Read(buffer); err != nil {
		return "", err
	}
	return hex.EncodeToString(buffer), nil
}
