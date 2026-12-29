package handler

import (
	"my-bulker/internal/pkg/response"
	"my-bulker/internal/service"
	"strings"

	"github.com/gofiber/fiber/v2"
)

// MCPConfigHandler MCP 配置读取与保存
type MCPConfigHandler struct {
	service *service.ConfigService
}

// NewMCPConfigHandler 创建 MCP 配置处理器
func NewMCPConfigHandler() *MCPConfigHandler {
	return &MCPConfigHandler{service: service.NewConfigService()}
}

// Get 读取 MCP 服务配置
func (h *MCPConfigHandler) Get(c *fiber.Ctx) error {
	config, err := h.service.GetMCPConfig()
	if err != nil {
		return response.Internal(c, "获取 MCP 配置失败")
	}
	return response.Success(c, config)
}

// Update 保存 MCP 服务配置
func (h *MCPConfigHandler) Update(c *fiber.Ctx) error {
	var req struct {
		Enabled  bool   `json:"enabled"`
		ReadOnly bool   `json:"read_only"`
		Token    string `json:"token"`
	}
	if err := c.BodyParser(&req); err != nil {
		return response.Invalid(c, "无效的请求参数")
	}
	if strings.TrimSpace(req.Token) == "" {
		return response.Invalid(c, "访问令牌不能为空")
	}
	if err := h.service.SetMCPConfig(req.Enabled, req.ReadOnly, req.Token); err != nil {
		return response.Internal(c, "保存 MCP 配置失败")
	}
	config, err := h.service.GetMCPConfig()
	if err != nil {
		return response.Internal(c, "获取 MCP 配置失败")
	}
	return response.Success(c, config)
}
