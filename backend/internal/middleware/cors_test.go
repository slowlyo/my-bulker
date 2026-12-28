package middleware

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/gofiber/fiber/v2"
)

// newCorsTestApp 构造仅挂载 CORS 中间件的最小测试应用。
func newCorsTestApp() *fiber.App {
	app := fiber.New()
	app.Use(CORS())
	app.Get("/ping", func(c *fiber.Ctx) error {
		return c.SendString("ok")
	})
	return app
}

// TestCORSAllowsSameAndLocalOrigins 验证同源与本地开发地址可获取 CORS 响应头。
func TestCORSAllowsSameAndLocalOrigins(t *testing.T) {
	app := newCorsTestApp()

	for _, origin := range []string{"https://example.com", "http://localhost:5173"} {
		request := httptest.NewRequest(http.MethodGet, "http://example.com/ping", nil)
		request.Header.Set("Origin", origin)
		response, err := app.Test(request, -1)
		if err != nil {
			t.Fatalf("request failed: %v", err)
		}
		if got := response.Header.Get("Access-Control-Allow-Origin"); got != origin {
			t.Fatalf("origin %q: expect allow header %q, got %q", origin, origin, got)
		}
	}
}

// TestCORSRejectsForeignOrigin 验证外部来源不会拿到跨域放行响应头。
func TestCORSRejectsForeignOrigin(t *testing.T) {
	app := newCorsTestApp()
	request := httptest.NewRequest(http.MethodGet, "http://example.com/ping", nil)
	request.Header.Set("Origin", "https://evil.example")
	response, err := app.Test(request, -1)
	if err != nil {
		t.Fatalf("request failed: %v", err)
	}
	if got := response.Header.Get("Access-Control-Allow-Origin"); got != "" {
		t.Fatalf("foreign origin should not be allowed, got %q", got)
	}
}
