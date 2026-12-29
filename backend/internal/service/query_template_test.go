package service

import (
	"context"
	"errors"
	"testing"

	"my-bulker/internal/model"

	"github.com/glebarez/sqlite"
	"gorm.io/gorm"
	"gorm.io/gorm/logger"
)

// newTemplateTestService 创建使用内存数据库的模板服务
func newTemplateTestService(t *testing.T) *QueryTemplateService {
	t.Helper()
	db, err := gorm.Open(sqlite.Open(":memory:"), &gorm.Config{Logger: logger.Discard})
	if err != nil {
		t.Fatalf("open sqlite failed: %v", err)
	}
	if err := db.AutoMigrate(&model.QueryTemplate{}); err != nil {
		t.Fatalf("migrate failed: %v", err)
	}
	return NewQueryTemplateService(db)
}

// TestQueryTemplateCRUD 验证模板创建、重名校验、更新与删除
func TestQueryTemplateCRUD(t *testing.T) {
	service := newTemplateTestService(t)
	ctx := context.Background()
	payload := &model.QueryTemplatePayload{
		Name:         "清理任务",
		Color:        "#dcfce7",
		Description:  "测试模板",
		InstanceIDs:  model.UintSlice{1, 2},
		DatabaseMode: "include",
		SelectedDBs:  model.TaskDatabases{{InstanceID: 1, DatabaseName: "demo"}},
		SQLContent:   "SELECT 1",
	}
	created, err := service.Create(ctx, payload)
	if err != nil {
		t.Fatalf("create failed: %v", err)
	}
	if created.ID == 0 || created.Name != "清理任务" {
		t.Fatalf("unexpected created template: %+v", created)
	}
	if _, err := service.Create(ctx, payload); !errors.Is(err, ErrQueryTemplateNameExists) {
		t.Fatalf("expected duplicate name error, got %v", err)
	}

	payload.Description = "更新描述"
	updated, err := service.Update(ctx, created.ID, payload)
	if err != nil {
		t.Fatalf("update failed: %v", err)
	}
	if updated.Description != "更新描述" {
		t.Fatalf("unexpected updated description: %q", updated.Description)
	}

	list, err := service.List(ctx)
	if err != nil || len(list) != 1 {
		t.Fatalf("unexpected list: len=%d err=%v", len(list), err)
	}
	if err := service.Delete(ctx, created.ID); err != nil {
		t.Fatalf("delete failed: %v", err)
	}
}

// TestQueryTemplateImportSkipsExisting 验证导入按名称跳过重复模板
func TestQueryTemplateImportSkipsExisting(t *testing.T) {
	service := newTemplateTestService(t)
	ctx := context.Background()
	if _, err := service.Create(ctx, &model.QueryTemplatePayload{Name: "已有模板"}); err != nil {
		t.Fatalf("create failed: %v", err)
	}
	summary, err := service.Import(ctx, []model.QueryTemplatePayload{
		{Name: "已有模板"},
		{Name: "新模板", SQLContent: "SELECT 1"},
		{Name: "新模板", SQLContent: "SELECT 2"},
	})
	if err != nil {
		t.Fatalf("import failed: %v", err)
	}
	if summary.Succeeded != 1 || summary.Skipped != 2 || summary.Failed != 0 {
		t.Fatalf("unexpected import summary: %+v", summary)
	}
}
