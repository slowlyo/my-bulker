package mcp

import (
	"context"
	"encoding/json"
	"strings"
	"testing"

	"my-bulker/internal/model"

	"github.com/glebarez/sqlite"
	sdk "github.com/modelcontextprotocol/go-sdk/mcp"
	"gorm.io/gorm"
	"gorm.io/gorm/logger"
)

// newMCPTestDB 创建带测试数据的 MCP 服务数据库
func newMCPTestDB(t *testing.T) *gorm.DB {
	t.Helper()
	db, err := gorm.Open(sqlite.Open(":memory:"), &gorm.Config{Logger: logger.Discard})
	if err != nil {
		t.Fatalf("open sqlite failed: %v", err)
	}
	if err := db.AutoMigrate(&model.Instance{}, &model.Database{}, &model.QueryTemplate{}); err != nil {
		t.Fatalf("migrate failed: %v", err)
	}
	instances := []model.Instance{
		{Name: "gold-dev", Host: "127.0.0.1", Port: 3306, Username: "root", Password: "secret"},
		{Name: "erp-prod", Host: "10.0.0.2", Port: 3306, Username: "root", Password: "secret2"},
	}
	if err := db.Create(&instances).Error; err != nil {
		t.Fatalf("seed instances failed: %v", err)
	}
	databases := []model.Database{
		{InstanceID: instances[0].ID, Name: "gold"},
		{InstanceID: instances[0].ID, Name: "gold_log"},
		{InstanceID: instances[1].ID, Name: "erp"},
	}
	if err := db.Create(&databases).Error; err != nil {
		t.Fatalf("seed databases failed: %v", err)
	}
	templates := []model.QueryTemplate{
		{
			Name:         "统计任务",
			Color:        "#dcfce7",
			Description:  "测试模板",
			InstanceIDs:  model.UintSlice{instances[0].ID},
			DatabaseMode: "include",
			SelectedDBs:  model.TaskDatabases{{InstanceID: instances[0].ID, DatabaseName: "gold"}},
			SQLContent:   "SELECT COUNT(*) AS total FROM users",
		},
	}
	if err := db.Create(&templates).Error; err != nil {
		t.Fatalf("seed templates failed: %v", err)
	}
	return db
}

// connectTestMCP 通过内存传输连接测试 MCP 客户端
func connectTestMCP(t *testing.T, db *gorm.DB) *sdk.ClientSession {
	t.Helper()
	server := NewServer(db, "v-test")
	serverTransport, clientTransport := sdk.NewInMemoryTransports()
	ctx := context.Background()
	serverSession, err := server.SDK().Connect(ctx, serverTransport, nil)
	if err != nil {
		t.Fatalf("connect server failed: %v", err)
	}
	t.Cleanup(func() { _ = serverSession.Close() })
	client := sdk.NewClient(&sdk.Implementation{Name: "test-client", Version: "v1"}, nil)
	session, err := client.Connect(ctx, clientTransport, nil)
	if err != nil {
		t.Fatalf("connect client failed: %v", err)
	}
	t.Cleanup(func() { _ = session.Close() })
	return session
}

// TestMCPListToolsAndResources 验证工具注册、实例与模板查询返回
func TestMCPListToolsAndResources(t *testing.T) {
	db := newMCPTestDB(t)
	session := connectTestMCP(t, db)
	ctx := context.Background()

	tools, err := session.ListTools(ctx, nil)
	if err != nil {
		t.Fatalf("list tools failed: %v", err)
	}
	if len(tools.Tools) < 7 {
		t.Fatalf("expected at least 7 tools, got %d", len(tools.Tools))
	}

	result, err := session.CallTool(ctx, &sdk.CallToolParams{
		Name:      "list_instances",
		Arguments: map[string]any{"keyword": "gold"},
	})
	if err != nil || result.IsError {
		t.Fatalf("list_instances failed: err=%v result=%+v", err, result)
	}
	text := result.Content[0].(*sdk.TextContent).Text
	if !strings.Contains(text, "gold-dev") || strings.Contains(text, "secret") {
		t.Fatalf("unexpected list_instances payload: %s", text)
	}

	result, err = session.CallTool(ctx, &sdk.CallToolParams{
		Name:      "list_query_templates",
		Arguments: map[string]any{},
	})
	if err != nil || result.IsError {
		t.Fatalf("list_query_templates failed: err=%v result=%+v", err, result)
	}
	text = result.Content[0].(*sdk.TextContent).Text
	if !strings.Contains(text, "统计任务") || !strings.Contains(text, "SELECT COUNT") {
		t.Fatalf("unexpected list_query_templates payload: %s", text)
	}

	result, err = session.CallTool(ctx, &sdk.CallToolParams{
		Name:      "get_query_template",
		Arguments: map[string]any{"template_id": 1},
	})
	if err != nil || result.IsError {
		t.Fatalf("get_query_template failed: err=%v result=%+v", err, result)
	}
	var payload map[string]any
	if err := json.Unmarshal([]byte(result.Content[0].(*sdk.TextContent).Text), &payload); err != nil {
		t.Fatalf("decode template failed: %v", err)
	}
	if payload["sql_content"] != "SELECT COUNT(*) AS total FROM users" {
		t.Fatalf("unexpected template payload: %+v", payload)
	}
}

// TestValidateSQLContentReadOnly 验证只读模式仅放行查询类 SQL
func TestValidateSQLContentReadOnly(t *testing.T) {
	if err := validateSQLContent("SELECT 1; SHOW TABLES", true); err != nil {
		t.Fatalf("expected read-only SQL accepted, got %v", err)
	}
	if err := validateSQLContent("UPDATE users SET name = 'a'", true); err == nil {
		t.Fatal("expected write SQL rejected in read-only mode")
	}
	if err := validateSQLContent("UPDATE users SET name = 'a'", false); err != nil {
		t.Fatalf("expected write SQL accepted outside read-only mode, got %v", err)
	}
	if err := validateSQLContent("SELECT 'unclosed", false); err == nil {
		t.Fatal("expected invalid SQL rejected")
	}
}
