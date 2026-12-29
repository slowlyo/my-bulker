package service

import (
	"encoding/base64"
	"encoding/json"
	"my-bulker/internal/model"
)

// SQLResultData 单条 SQL 的分页结果集
type SQLResultData struct {
	Total  int64                    `json:"total"`
	Items  []map[string]interface{} `json:"items"`
	Schema string                   `json:"schema"`
}

// GetSQLResult 分页查询结果表，并按 schema 还原字段名
func (s *QueryTaskService) GetSQLResult(sqlID uint, offset, limit int, orderBy, order string, filters map[string]string) (*SQLResultData, error) {
	if offset < 0 {
		offset = 0
	}
	if limit < 1 || limit > 1000 {
		limit = 20
	}
	var sqlRec model.QueryTaskSQL
	if err := s.db.First(&sqlRec, sqlID).Error; err != nil {
		return nil, err
	}

	query := s.db.Table(sqlRec.ResultTableName)
	for key, value := range filters {
		if value != "" {
			query = query.Where("`"+encodeResultColumn(key)+"` LIKE ?", "%"+value+"%")
		}
	}
	if orderBy != "" && (order == "ascend" || order == "descend") {
		orderStr := "ASC"
		if order == "descend" {
			orderStr = "DESC"
		}
		query = query.Order("`" + encodeResultColumn(orderBy) + "` " + orderStr)
	}

	var total int64
	if err := query.Count(&total).Error; err != nil {
		return nil, err
	}
	var rows []map[string]interface{}
	if err := query.Offset(offset).Limit(limit).Find(&rows).Error; err != nil {
		return nil, err
	}
	if rows == nil {
		rows = []map[string]interface{}{}
	}

	var schemaObj model.TableSchema
	_ = json.Unmarshal([]byte(sqlRec.ResultTableSchema), &schemaObj)
	columnMap := make(map[string]string, len(schemaObj.Fields))
	for _, field := range schemaObj.Fields {
		columnMap[encodeResultColumn(field.Name)] = field.Name
	}
	for i := range rows {
		for key, value := range rows[i] {
			if original, ok := columnMap[key]; ok {
				rows[i][original] = value
				if original != key {
					delete(rows[i], key)
				}
			}
		}
	}

	return &SQLResultData{
		Total:  total,
		Items:  rows,
		Schema: sqlRec.ResultTableSchema,
	}, nil
}

// encodeResultColumn 将结果表字段名编码为实际数据库列名
func encodeResultColumn(name string) string {
	return base64.RawURLEncoding.EncodeToString([]byte(name))
}
