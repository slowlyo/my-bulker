package handler

import (
	"net/http"
	"net/http/httptest"
	"reflect"
	"testing"

	"my-bulker/internal/model"

	"github.com/gofiber/fiber/v2"
)

// TestParseListFilters 验证多选状态与 SQL 类型参数同时支持重复参数和逗号分隔。
func TestParseListFilters(t *testing.T) {
	app := fiber.New()
	var captured model.QueryTaskListRequest
	app.Get("/tasks", func(c *fiber.Ctx) error {
		parseListFilters(c, &captured)
		return c.SendStatus(fiber.StatusOK)
	})

	request := httptest.NewRequest(http.MethodGet, "/tasks?status=0&status=2,3&status=9&sql_type=select,update&sql_type=DROP&sql_type=", nil)
	if _, err := app.Test(request, -1); err != nil {
		t.Fatalf("request failed: %v", err)
	}

	if !reflect.DeepEqual(captured.Statuses, []int8{0, 2, 3}) {
		t.Fatalf("unexpected statuses: %v", captured.Statuses)
	}
	if !reflect.DeepEqual(captured.SQLTypes, []string{"SELECT", "UPDATE", "DROP"}) {
		t.Fatalf("unexpected sql types: %v", captured.SQLTypes)
	}
}
