package middleware

import (
	"net/url"

	"github.com/gofiber/fiber/v2"
)

// isAllowedOrigin 仅放行同源与本地开发地址的跨域请求。
func isAllowedOrigin(origin, hostname string) bool {
	parsed, err := url.Parse(origin)
	if err != nil || parsed.Host == "" {
		return false
	}
	originHost := parsed.Hostname()
	return originHost == hostname || originHost == "localhost" || originHost == "127.0.0.1"
}

// CORS 中间件配置
func CORS() fiber.Handler {
	return func(c *fiber.Ctx) error {
		origin := c.Get("Origin")
		if origin != "" && isAllowedOrigin(origin, c.Hostname()) {
			c.Set("Access-Control-Allow-Origin", origin)
			c.Set("Vary", "Origin")
			c.Set("Access-Control-Allow-Methods", "GET,POST,PUT,DELETE,OPTIONS")
			c.Set("Access-Control-Allow-Headers", "Content-Type,Authorization,X-Lang")
		}

		if c.Method() == "OPTIONS" {
			return c.SendStatus(fiber.StatusNoContent)
		}

		return c.Next()
	}
}
