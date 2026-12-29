package handler

import (
	"errors"
	"my-bulker/internal/model"
	"my-bulker/internal/pkg/database"
	"my-bulker/internal/pkg/response"
	"my-bulker/internal/service"
	"strconv"

	"github.com/gofiber/fiber/v2"
	"gorm.io/gorm"
)

// QueryTemplateHandler 查询模板处理器
type QueryTemplateHandler struct {
	service *service.QueryTemplateService
}

// NewQueryTemplateHandler 创建查询模板处理器
func NewQueryTemplateHandler() *QueryTemplateHandler {
	return &QueryTemplateHandler{
		service: service.NewQueryTemplateService(database.GetDB()),
	}
}

// List 查询模板列表
func (h *QueryTemplateHandler) List(c *fiber.Ctx) error {
	items, err := h.service.List(c.Context())
	if err != nil {
		return response.Internal(c, "获取查询模板列表失败")
	}
	return response.Success(c, items)
}

// Get 查询模板详情
func (h *QueryTemplateHandler) Get(c *fiber.Ctx) error {
	id, err := strconv.ParseUint(c.Params("id"), 10, 32)
	if err != nil {
		return response.Invalid(c, "无效的模板ID")
	}
	template, err := h.service.Get(c.Context(), uint(id))
	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return response.NotFound(c, "查询模板不存在")
		}
		return response.Internal(c, "获取查询模板失败")
	}
	return response.Success(c, template)
}

// Create 创建查询模板
func (h *QueryTemplateHandler) Create(c *fiber.Ctx) error {
	var payload model.QueryTemplatePayload
	if err := c.BodyParser(&payload); err != nil {
		return response.Invalid(c, "无效的请求参数")
	}
	template, err := h.service.Create(c.Context(), &payload)
	if err != nil {
		if errors.Is(err, service.ErrQueryTemplateNameExists) {
			return response.Error(c, response.CodeConflict, "模板名称已存在")
		}
		return response.Invalid(c, err.Error())
	}
	return response.Success(c, template)
}

// Update 更新查询模板
func (h *QueryTemplateHandler) Update(c *fiber.Ctx) error {
	id, err := strconv.ParseUint(c.Params("id"), 10, 32)
	if err != nil {
		return response.Invalid(c, "无效的模板ID")
	}
	var payload model.QueryTemplatePayload
	if err := c.BodyParser(&payload); err != nil {
		return response.Invalid(c, "无效的请求参数")
	}
	template, err := h.service.Update(c.Context(), uint(id), &payload)
	if err != nil {
		if errors.Is(err, service.ErrQueryTemplateNameExists) {
			return response.Error(c, response.CodeConflict, "模板名称已存在")
		}
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return response.NotFound(c, "查询模板不存在")
		}
		return response.Invalid(c, err.Error())
	}
	return response.Success(c, template)
}

// Delete 删除查询模板
func (h *QueryTemplateHandler) Delete(c *fiber.Ctx) error {
	id, err := strconv.ParseUint(c.Params("id"), 10, 32)
	if err != nil {
		return response.Invalid(c, "无效的模板ID")
	}
	if err := h.service.Delete(c.Context(), uint(id)); err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return response.NotFound(c, "查询模板不存在")
		}
		return response.Internal(c, "删除查询模板失败")
	}
	return response.Success(c, nil)
}

// Import 导入查询模板
func (h *QueryTemplateHandler) Import(c *fiber.Ctx) error {
	var req model.QueryTemplateImportRequest
	if err := c.BodyParser(&req); err != nil {
		return response.Invalid(c, "无效的请求参数")
	}
	summary, err := h.service.Import(c.Context(), req.Templates)
	if err != nil {
		return response.Internal(c, "导入查询模板失败")
	}
	return response.Success(c, summary)
}
