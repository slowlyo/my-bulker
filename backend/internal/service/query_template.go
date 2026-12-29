package service

import (
	"context"
	"errors"
	"fmt"
	"my-bulker/internal/model"
	"strings"

	"gorm.io/gorm"
)

var ErrQueryTemplateNameExists = errors.New("模板名称已存在")

// QueryTemplateService 查询模板的增删改查与批量导入
type QueryTemplateService struct {
	db *gorm.DB
}

// NewQueryTemplateService 创建查询模板服务
func NewQueryTemplateService(db *gorm.DB) *QueryTemplateService {
	return &QueryTemplateService{db: db}
}

// List 按创建时间倒序返回全部查询模板
func (s *QueryTemplateService) List(ctx context.Context) ([]model.QueryTemplate, error) {
	var templates []model.QueryTemplate
	if err := s.db.WithContext(ctx).Order("created_at DESC").Find(&templates).Error; err != nil {
		return nil, err
	}
	return templates, nil
}

// Get 读取单个查询模板
func (s *QueryTemplateService) Get(ctx context.Context, id uint) (*model.QueryTemplate, error) {
	var template model.QueryTemplate
	if err := s.db.WithContext(ctx).First(&template, id).Error; err != nil {
		return nil, err
	}
	return &template, nil
}

// Create 创建查询模板，名称唯一
func (s *QueryTemplateService) Create(ctx context.Context, payload *model.QueryTemplatePayload) (*model.QueryTemplate, error) {
	normalized, err := normalizeTemplatePayload(payload)
	if err != nil {
		return nil, err
	}
	if s.nameExists(normalized.Name, 0) {
		return nil, ErrQueryTemplateNameExists
	}
	template := &model.QueryTemplate{
		Name:         normalized.Name,
		Color:        normalized.Color,
		Description:  strings.TrimSpace(normalized.Description),
		InstanceIDs:  normalized.InstanceIDs,
		DatabaseMode: normalized.DatabaseMode,
		SelectedDBs:  normalized.SelectedDBs,
		SQLContent:   strings.TrimSpace(normalized.SQLContent),
	}
	if err := s.db.WithContext(ctx).Create(template).Error; err != nil {
		return nil, err
	}
	return template, nil
}

// Update 更新查询模板，名称冲突时返回 ErrQueryTemplateNameExists
func (s *QueryTemplateService) Update(ctx context.Context, id uint, payload *model.QueryTemplatePayload) (*model.QueryTemplate, error) {
	normalized, err := normalizeTemplatePayload(payload)
	if err != nil {
		return nil, err
	}
	var template model.QueryTemplate
	if err := s.db.WithContext(ctx).First(&template, id).Error; err != nil {
		return nil, err
	}
	if s.nameExists(normalized.Name, id) {
		return nil, ErrQueryTemplateNameExists
	}
	template.Name = normalized.Name
	template.Color = normalized.Color
	template.Description = strings.TrimSpace(normalized.Description)
	template.InstanceIDs = normalized.InstanceIDs
	template.DatabaseMode = normalized.DatabaseMode
	template.SelectedDBs = normalized.SelectedDBs
	template.SQLContent = strings.TrimSpace(normalized.SQLContent)
	if err := s.db.WithContext(ctx).Save(&template).Error; err != nil {
		return nil, err
	}
	return &template, nil
}

// Delete 删除查询模板
func (s *QueryTemplateService) Delete(ctx context.Context, id uint) error {
	result := s.db.WithContext(ctx).Delete(&model.QueryTemplate{}, id)
	if result.Error != nil {
		return result.Error
	}
	if result.RowsAffected == 0 {
		return gorm.ErrRecordNotFound
	}
	return nil
}

// Import 导入模板，按名称跳过已存在项
func (s *QueryTemplateService) Import(ctx context.Context, payloads []model.QueryTemplatePayload) (*model.ImportSummary, error) {
	summary := &model.ImportSummary{}
	for i := range payloads {
		normalized, err := normalizeTemplatePayload(&payloads[i])
		if err != nil {
			summary.Failed++
			summary.Errors = append(summary.Errors, fmt.Sprintf("模板 %d 校验失败: %v", i+1, err))
			continue
		}
		if s.nameExists(normalized.Name, 0) {
			summary.Skipped++
			continue
		}
		if _, err := s.Create(ctx, normalized); err != nil {
			if errors.Is(err, ErrQueryTemplateNameExists) {
				summary.Skipped++
				continue
			}
			summary.Failed++
			summary.Errors = append(summary.Errors, fmt.Sprintf("创建模板 %s 失败: %v", normalized.Name, err))
			continue
		}
		summary.Succeeded++
	}
	return summary, nil
}

// nameExists 检查模板名称是否已被占用
func (s *QueryTemplateService) nameExists(name string, excludeID uint) bool {
	var count int64
	query := s.db.Model(&model.QueryTemplate{}).Where("name = ?", name)
	if excludeID > 0 {
		query = query.Where("id <> ?", excludeID)
	}
	query.Count(&count)
	return count > 0
}

// normalizeTemplatePayload 清理空白并补齐非法或缺失字段的默认值
func normalizeTemplatePayload(payload *model.QueryTemplatePayload) (*model.QueryTemplatePayload, error) {
	name := strings.TrimSpace(payload.Name)
	if name == "" {
		return nil, errors.New("模板名称不能为空")
	}
	mode := strings.TrimSpace(payload.DatabaseMode)
	if mode == "" {
		mode = "include"
	}
	if mode != "include" && mode != "exclude" {
		return nil, errors.New("数据库选择模式必须是 include 或 exclude")
	}
	color := strings.TrimSpace(payload.Color)
	if color == "" {
		color = "#f3f4f6"
	}
	instanceIDs := payload.InstanceIDs
	if instanceIDs == nil {
		instanceIDs = model.UintSlice{}
	}
	selectedDBs := payload.SelectedDBs
	if selectedDBs == nil {
		selectedDBs = model.TaskDatabases{}
	}
	return &model.QueryTemplatePayload{
		Name:         name,
		Color:        color,
		Description:  payload.Description,
		InstanceIDs:  instanceIDs,
		DatabaseMode: mode,
		SelectedDBs:  selectedDBs,
		SQLContent:   payload.SQLContent,
	}, nil
}
