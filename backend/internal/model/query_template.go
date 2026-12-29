package model

import (
	"database/sql/driver"
	"encoding/json"
	"time"
)

// UintSlice 以 JSON 数组形式保存在文本字段中的整数列表
type UintSlice []uint

// Value 序列化为 JSON 文本
func (s UintSlice) Value() (driver.Value, error) {
	return json.Marshal(s)
}

// Scan 从数据库文本还原整数列表
func (s *UintSlice) Scan(value interface{}) error {
	if value == nil {
		*s = nil
		return nil
	}
	if bytes, ok := value.([]byte); ok {
		return json.Unmarshal(bytes, s)
	}
	if text, ok := value.(string); ok {
		return json.Unmarshal([]byte(text), s)
	}
	return nil
}

// QueryTemplate 查询模板，保存目标实例、数据库选择与 SQL 内容
type QueryTemplate struct {
	ID           uint          `gorm:"primarykey;column:id" json:"id"`
	CreatedAt    time.Time     `gorm:"column:created_at" json:"created_at"`
	UpdatedAt    time.Time     `gorm:"column:updated_at" json:"updated_at"`
	Name         string        `gorm:"size:100;not null;uniqueIndex;column:name;comment:模板名称" json:"name"`
	Color        string        `gorm:"size:20;column:color;comment:模板颜色" json:"color"`
	Description  string        `gorm:"size:500;column:description;comment:模板描述" json:"description"`
	InstanceIDs  UintSlice     `gorm:"type:text;column:instance_ids;comment:目标实例ID列表" json:"instance_ids"`
	DatabaseMode string        `gorm:"size:20;not null;column:database_mode;comment:数据库选择模式" json:"database_mode"`
	SelectedDBs  TaskDatabases `gorm:"type:text;column:selected_dbs;comment:选中的数据库列表" json:"selected_dbs"`
	SQLContent   string        `gorm:"type:text;column:sql_content;comment:SQL语句内容" json:"sql_content"`
}

// TableName 指定表名
func (QueryTemplate) TableName() string {
	return "query_templates"
}

// QueryTemplatePayload 创建或更新查询模板请求
type QueryTemplatePayload struct {
	Name         string        `json:"name"`
	Color        string        `json:"color"`
	Description  string        `json:"description"`
	InstanceIDs  UintSlice     `json:"instance_ids"`
	DatabaseMode string        `json:"database_mode"`
	SelectedDBs  TaskDatabases `json:"selected_dbs"`
	SQLContent   string        `json:"sql_content"`
}

// QueryTemplateImportRequest 导入查询模板请求
type QueryTemplateImportRequest struct {
	Templates []QueryTemplatePayload `json:"templates"`
}
