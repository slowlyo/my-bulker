package handler

import (
	"my-bulker/internal/mcp"
	"my-bulker/internal/pkg/appmeta"
	"my-bulker/internal/pkg/database"
	"my-bulker/internal/service"
	"net/http"

	"github.com/gofiber/fiber/v2"
	"github.com/gofiber/fiber/v2/middleware/adaptor"
	sdk "github.com/modelcontextprotocol/go-sdk/mcp"
)

// MCPHandler 暴露 Streamable HTTP MCP 服务并进行 Bearer 令牌鉴权
type MCPHandler struct {
	config  *service.ConfigService
	handler fiber.Handler
}

// NewMCPHandler 创建 MCP 服务处理器
func NewMCPHandler() *MCPHandler {
	server := mcp.NewServer(database.GetDB(), appmeta.DisplayVersion())
	streamable := sdk.NewStreamableHTTPHandler(func(*http.Request) *sdk.Server {
		return server.SDK()
	}, nil)
	return &MCPHandler{
		config:  service.NewConfigService(),
		handler: adaptor.HTTPHandler(streamable),
	}
}

// Serve 校验 MCP 启用状态与令牌后转发到 Streamable HTTP 处理器
func (h *MCPHandler) Serve(c *fiber.Ctx) error {
	config, err := h.config.GetMCPConfig()
	if err != nil || !config.Enabled {
		return c.SendStatus(fiber.StatusNotFound)
	}
	if !h.config.CheckMCPAuth(c.Get("Authorization")) {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{
			"jsonrpc": "2.0",
			"error": fiber.Map{
				"code":    -32001,
				"message": "Unauthorized: invalid MCP token",
			},
			"id": nil,
		})
	}
	return h.handler(c)
}
