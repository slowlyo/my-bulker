package mcp

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"my-bulker/internal/model"
	"my-bulker/internal/pkg/sql_parse"
	"my-bulker/internal/service"
	"strings"
	"time"

	sdk "github.com/modelcontextprotocol/go-sdk/mcp"
	"gorm.io/gorm"
)

const (
	defaultWaitSeconds = 30
	maxWaitSeconds     = 120
	defaultResultLimit = 100
	maxResultLimit     = 500
)

// Server 聚合 my-bulker 的 MCP 工具
type Server struct {
	db        *gorm.DB
	templates *service.QueryTemplateService
	tasks     *service.QueryTaskService
	creator   *service.QueryTaskCreatorService
	config    *service.ConfigService
	sdkServer *sdk.Server
}

// NewServer 创建 MCP 服务并注册所有工具
func NewServer(db *gorm.DB, version string) *Server {
	s := &Server{
		db:        db,
		templates: service.NewQueryTemplateService(db),
		tasks:     service.NewQueryTaskService(db),
		creator:   service.NewQueryTaskCreatorService(db),
		config:    service.NewConfigService(),
	}
	s.sdkServer = sdk.NewServer(&sdk.Implementation{
		Name:    "my-bulker",
		Version: version,
	}, &sdk.ServerOptions{
		Instructions: "Use these tools to list database instances and query templates, run batch SQL queries, and read structured results. Prefer template_id to reuse saved targets and SQL.",
	})
	s.registerTools()
	return s
}

// SDK 返回底层 MCP Server，供 Streamable HTTP 处理器使用
func (s *Server) SDK() *sdk.Server {
	return s.sdkServer
}

// registerTools 注册实例、模板、批量执行和结果查询工具
func (s *Server) registerTools() {
	sdk.AddTool(s.sdkServer, &sdk.Tool{
		Name:        "list_instances",
		Description: "List configured MySQL instances without credentials. Use this first to discover instance IDs for batch queries.",
	}, s.listInstances)
	sdk.AddTool(s.sdkServer, &sdk.Tool{
		Name:        "list_databases",
		Description: "List databases under the given instance IDs, optionally filtered by database name.",
	}, s.listDatabases)
	sdk.AddTool(s.sdkServer, &sdk.Tool{
		Name:        "list_query_templates",
		Description: "List saved query templates with their target summary and SQL preview.",
	}, s.listQueryTemplates)
	sdk.AddTool(s.sdkServer, &sdk.Tool{
		Name:        "get_query_template",
		Description: "Get full details of a saved query template, including target instances, databases and SQL content.",
	}, s.getQueryTemplate)
	sdk.AddTool(s.sdkServer, &sdk.Tool{
		Name:        "run_batch_query",
		Description: "Create and run a batch SQL query task from a saved template and/or explicit SQL and targets. Waits briefly for completion.",
	}, s.runBatchQuery)
	sdk.AddTool(s.sdkServer, &sdk.Tool{
		Name:        "get_query_task",
		Description: "Get a batch task's current status, progress and failed execution summary. Use wait_seconds to poll for completion.",
	}, s.getQueryTask)
	sdk.AddTool(s.sdkServer, &sdk.Tool{
		Name:        "get_query_results",
		Description: "Read paginated result rows and failures for one or all SQL statements of a completed batch task.",
	}, s.getQueryResults)
}

type listInstancesArgs struct {
	Keyword string `json:"keyword,omitempty" jsonschema:"optional instance name keyword"`
}

type instanceInfo struct {
	ID      uint   `json:"id"`
	Name    string `json:"name"`
	Host    string `json:"host"`
	Port    int    `json:"port"`
	Version string `json:"version"`
	Remark  string `json:"remark"`
}

// listInstances 返回实例基础信息，不暴露账号密码和连接参数
func (s *Server) listInstances(ctx context.Context, _ *sdk.CallToolRequest, args *listInstancesArgs) (*sdk.CallToolResult, any, error) {
	query := s.db.WithContext(ctx).Model(&model.Instance{})
	if keyword := strings.TrimSpace(args.Keyword); keyword != "" {
		query = query.Where("name LIKE ?", "%"+keyword+"%")
	}
	var instances []model.Instance
	if err := query.Order("name ASC").Find(&instances).Error; err != nil {
		return nil, nil, fmt.Errorf("查询实例列表失败: %w", err)
	}
	items := make([]instanceInfo, 0, len(instances))
	for _, instance := range instances {
		items = append(items, instanceInfo{
			ID:      instance.ID,
			Name:    instance.Name,
			Host:    instance.Host,
			Port:    instance.Port,
			Version: instance.Version,
			Remark:  instance.Remark,
		})
	}
	return jsonResult(map[string]any{"instances": items})
}

type listDatabasesArgs struct {
	InstanceIDs []uint `json:"instance_ids" jsonschema:"instance IDs to list databases for"`
	Keyword     string `json:"keyword,omitempty" jsonschema:"optional database name keyword"`
}

type databaseInfo struct {
	InstanceID   uint   `json:"instance_id"`
	InstanceName string `json:"instance_name"`
	DatabaseName string `json:"database_name"`
}

// listDatabases 返回指定实例下的数据库列表
func (s *Server) listDatabases(ctx context.Context, _ *sdk.CallToolRequest, args *listDatabasesArgs) (*sdk.CallToolResult, any, error) {
	if len(args.InstanceIDs) == 0 {
		return nil, nil, errors.New("instance_ids 不能为空，请先调用 list_instances 获取实例 ID")
	}
	query := s.db.WithContext(ctx).Model(&model.Database{}).Where("instance_id IN ?", args.InstanceIDs)
	if keyword := strings.TrimSpace(args.Keyword); keyword != "" {
		query = query.Where("name LIKE ?", "%"+keyword+"%")
	}
	var databases []model.Database
	if err := query.Order("instance_id ASC, name ASC").Find(&databases).Error; err != nil {
		return nil, nil, fmt.Errorf("查询数据库列表失败: %w", err)
	}
	var instances []model.Instance
	if err := s.db.WithContext(ctx).Model(&model.Instance{}).Where("id IN ?", args.InstanceIDs).Find(&instances).Error; err != nil {
		return nil, nil, fmt.Errorf("查询实例信息失败: %w", err)
	}
	instanceNames := make(map[uint]string, len(instances))
	for _, instance := range instances {
		instanceNames[instance.ID] = instance.Name
	}
	items := make([]databaseInfo, 0, len(databases))
	for _, database := range databases {
		items = append(items, databaseInfo{
			InstanceID:   database.InstanceID,
			InstanceName: instanceNames[database.InstanceID],
			DatabaseName: database.Name,
		})
	}
	return jsonResult(map[string]any{"databases": items})
}

type listTemplatesArgs struct {
	Keyword string `json:"keyword,omitempty" jsonschema:"optional template name or description keyword"`
}

type templateSummary struct {
	ID            uint      `json:"id"`
	Name          string    `json:"name"`
	Color         string    `json:"color"`
	Description   string    `json:"description"`
	InstanceCount int       `json:"instance_count"`
	DatabaseMode  string    `json:"database_mode"`
	DatabaseCount int       `json:"database_count"`
	SQLPreview    string    `json:"sql_preview"`
	UpdatedAt     time.Time `json:"updated_at"`
}

// listQueryTemplates 返回模板摘要列表
func (s *Server) listQueryTemplates(ctx context.Context, _ *sdk.CallToolRequest, args *listTemplatesArgs) (*sdk.CallToolResult, any, error) {
	templates, err := s.templates.List(ctx)
	if err != nil {
		return nil, nil, fmt.Errorf("查询模板列表失败: %w", err)
	}
	keyword := strings.ToLower(strings.TrimSpace(args.Keyword))
	items := make([]templateSummary, 0, len(templates))
	for _, template := range templates {
		if keyword != "" && !strings.Contains(strings.ToLower(template.Name+" "+template.Description), keyword) {
			continue
		}
		items = append(items, templateSummary{
			ID:            template.ID,
			Name:          template.Name,
			Color:         template.Color,
			Description:   template.Description,
			InstanceCount: len(template.InstanceIDs),
			DatabaseMode:  template.DatabaseMode,
			DatabaseCount: len(template.SelectedDBs),
			SQLPreview:    previewSQL(template.SQLContent),
			UpdatedAt:     template.UpdatedAt,
		})
	}
	return jsonResult(map[string]any{"templates": items})
}

type getTemplateArgs struct {
	TemplateID uint `json:"template_id" jsonschema:"query template ID returned by list_query_templates"`
}

// getQueryTemplate 返回模板完整内容
func (s *Server) getQueryTemplate(ctx context.Context, _ *sdk.CallToolRequest, args *getTemplateArgs) (*sdk.CallToolResult, any, error) {
	if args.TemplateID == 0 {
		return nil, nil, errors.New("template_id 不能为空")
	}
	template, err := s.templates.Get(ctx, args.TemplateID)
	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, nil, fmt.Errorf("查询模板 %d 不存在", args.TemplateID)
		}
		return nil, nil, fmt.Errorf("获取查询模板失败: %w", err)
	}
	return jsonResult(template)
}

type targetDatabase struct {
	InstanceID   uint   `json:"instance_id"`
	DatabaseName string `json:"database_name"`
}

type runBatchQueryArgs struct {
	TemplateID   uint             `json:"template_id,omitempty" jsonschema:"saved query template ID; optional when sql and targets are provided"`
	SQL          string           `json:"sql,omitempty" jsonschema:"SQL content to execute; required without template_id and overrides template SQL when provided"`
	InstanceIDs  []uint           `json:"instance_ids,omitempty" jsonschema:"target instance IDs; overrides template instances when provided"`
	DatabaseMode string           `json:"database_mode,omitempty" jsonschema:"database selection mode: include or exclude; overrides template mode when provided"`
	SelectedDBs  []targetDatabase `json:"selected_dbs,omitempty" jsonschema:"selected target databases; overrides template selected databases when provided"`
	TaskName     string           `json:"task_name,omitempty" jsonschema:"optional task name; server generates one when omitted"`
	Description  string           `json:"description,omitempty" jsonschema:"optional task description"`
	WaitSeconds  int              `json:"wait_seconds,omitempty" jsonschema:"seconds to wait for completion, default 30, max 120"`
}

// runBatchQuery 根据模板或显式参数创建并执行批量查询任务
func (s *Server) runBatchQuery(ctx context.Context, _ *sdk.CallToolRequest, args *runBatchQueryArgs) (*sdk.CallToolResult, any, error) {
	req := &model.CreateQueryTaskRequest{}
	if args.TemplateID > 0 {
		template, err := s.templates.Get(ctx, args.TemplateID)
		if err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				return nil, nil, fmt.Errorf("查询模板 %d 不存在", args.TemplateID)
			}
			return nil, nil, fmt.Errorf("读取查询模板失败: %w", err)
		}
		req.InstanceIDs = append([]uint(nil), template.InstanceIDs...)
		req.DatabaseMode = template.DatabaseMode
		req.SelectedDBs = append(model.TaskDatabases(nil), template.SelectedDBs...)
		req.SQLContent = template.SQLContent
		req.Description = template.Description
	}
	if strings.TrimSpace(args.SQL) != "" {
		req.SQLContent = args.SQL
	}
	if len(args.InstanceIDs) > 0 {
		req.InstanceIDs = args.InstanceIDs
	}
	if strings.TrimSpace(args.DatabaseMode) != "" {
		req.DatabaseMode = strings.TrimSpace(args.DatabaseMode)
	}
	if len(args.SelectedDBs) > 0 {
		dbs := make(model.TaskDatabases, 0, len(args.SelectedDBs))
		for _, db := range args.SelectedDBs {
			dbs = append(dbs, model.TaskDatabase{InstanceID: db.InstanceID, DatabaseName: db.DatabaseName})
		}
		req.SelectedDBs = dbs
	}
	req.TaskName = strings.TrimSpace(args.TaskName)
	if req.TaskName == "" {
		req.TaskName = fmt.Sprintf("MCP_%s", time.Now().Format("20060102_150405.000000000"))
	}
	if args.Description != "" {
		req.Description = args.Description
	}

	if strings.TrimSpace(req.SQLContent) == "" {
		return nil, nil, errors.New("请提供 sql 或有效的 template_id")
	}
	if len(req.InstanceIDs) == 0 {
		return nil, nil, errors.New("请提供目标实例 instance_ids")
	}
	if req.DatabaseMode == "" {
		req.DatabaseMode = "include"
	}
	if req.DatabaseMode != "include" && req.DatabaseMode != "exclude" {
		return nil, nil, errors.New("database_mode 必须是 include 或 exclude")
	}
	if len(req.SelectedDBs) == 0 {
		return nil, nil, errors.New("请提供 selected_dbs 或使用包含目标数据库的模板")
	}
	config, err := s.config.GetMCPConfig()
	if err != nil {
		return nil, nil, fmt.Errorf("读取 MCP 配置失败: %w", err)
	}
	if err := validateSQLContent(req.SQLContent, config.ReadOnly); err != nil {
		return nil, nil, err
	}

	task, err := s.creator.Create(ctx, req)
	if err != nil {
		return nil, nil, fmt.Errorf("创建任务失败: %w", err)
	}
	if err := service.StartQueryTask(s.db, task.ID); err != nil {
		return nil, nil, fmt.Errorf("启动任务失败: %w", err)
	}
	waitSeconds := args.WaitSeconds
	if waitSeconds <= 0 {
		waitSeconds = defaultWaitSeconds
	}
	if waitSeconds > maxWaitSeconds {
		waitSeconds = maxWaitSeconds
	}
	summary, err := s.waitTaskSummary(ctx, task.ID, time.Duration(waitSeconds)*time.Second)
	if err != nil {
		return nil, nil, err
	}
	return jsonResult(summary)
}

type getTaskArgs struct {
	TaskID      uint `json:"task_id" jsonschema:"batch task ID returned by run_batch_query"`
	WaitSeconds int  `json:"wait_seconds,omitempty" jsonschema:"optional seconds to wait for completion, max 120"`
}

// getQueryTask 查询任务状态，支持短暂等待完成
func (s *Server) getQueryTask(ctx context.Context, _ *sdk.CallToolRequest, args *getTaskArgs) (*sdk.CallToolResult, any, error) {
	if args.TaskID == 0 {
		return nil, nil, errors.New("task_id 不能为空")
	}
	waitSeconds := args.WaitSeconds
	if waitSeconds < 0 {
		waitSeconds = 0
	}
	if waitSeconds > maxWaitSeconds {
		waitSeconds = maxWaitSeconds
	}
	summary, err := s.waitTaskSummary(ctx, args.TaskID, time.Duration(waitSeconds)*time.Second)
	if err != nil {
		return nil, nil, err
	}
	return jsonResult(summary)
}

type getResultsArgs struct {
	TaskID   uint `json:"task_id" jsonschema:"batch task ID"`
	SQLOrder int  `json:"sql_order,omitempty" jsonschema:"optional SQL order number; omit to return all SQL statements"`
	Offset   int  `json:"offset,omitempty" jsonschema:"row offset for each result set, default 0"`
	Limit    int  `json:"limit,omitempty" jsonschema:"max rows per result set, default 100, max 500"`
}

type resultSQL struct {
	SQLID      uint                     `json:"sql_id"`
	SQLOrder   int                      `json:"sql_order"`
	SQLContent string                   `json:"sql_content"`
	Total      int64                    `json:"total"`
	Offset     int                      `json:"offset"`
	Limit      int                      `json:"limit"`
	Truncated  bool                     `json:"truncated"`
	Columns    []string                 `json:"columns"`
	Rows       []map[string]interface{} `json:"rows"`
	Failures   []executionFailure       `json:"failures,omitempty"`
	Error      string                   `json:"error,omitempty"`
}

// getQueryResults 返回已完成任务的各 SQL 结果集和失败明细
func (s *Server) getQueryResults(ctx context.Context, _ *sdk.CallToolRequest, args *getResultsArgs) (*sdk.CallToolResult, any, error) {
	if args.TaskID == 0 {
		return nil, nil, errors.New("task_id 不能为空")
	}
	var task model.QueryTask
	if err := s.db.WithContext(ctx).First(&task, args.TaskID).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, nil, fmt.Errorf("任务 %d 不存在", args.TaskID)
		}
		return nil, nil, fmt.Errorf("查询任务失败: %w", err)
	}
	if task.Status != 2 && task.Status != 3 {
		return nil, nil, fmt.Errorf("任务尚未完成，当前状态为 %s，请先调用 get_query_task", statusLabel(task.Status))
	}
	offset := args.Offset
	if offset < 0 {
		offset = 0
	}
	limit := args.Limit
	if limit <= 0 {
		limit = defaultResultLimit
	}
	if limit > maxResultLimit {
		limit = maxResultLimit
	}
	query := s.db.WithContext(ctx).Where("task_id = ?", args.TaskID)
	if args.SQLOrder > 0 {
		query = query.Where("sql_order = ?", args.SQLOrder)
	}
	var sqls []model.QueryTaskSQL
	if err := query.Order("sql_order ASC").Find(&sqls).Error; err != nil {
		return nil, nil, fmt.Errorf("查询任务 SQL 失败: %w", err)
	}
	results := make([]resultSQL, 0, len(sqls))
	for _, sql := range sqls {
		item := resultSQL{
			SQLID:      sql.ID,
			SQLOrder:   sql.SQLOrder,
			SQLContent: sql.SQLContent,
			Offset:     offset,
			Limit:      limit,
			Columns:    []string{},
			Rows:       []map[string]interface{}{},
		}
		data, err := s.tasks.GetSQLResult(sql.ID, offset, limit, "", "", nil)
		if err != nil {
			item.Error = err.Error()
		} else {
			item.Total = data.Total
			item.Rows = data.Items
			item.Truncated = int64(offset+len(data.Items)) < data.Total
			var schema model.TableSchema
			if jsonErr := json.Unmarshal([]byte(data.Schema), &schema); jsonErr == nil {
				for _, field := range schema.Fields {
					item.Columns = append(item.Columns, field.Name)
				}
			}
		}
		item.Failures = s.listSQLFailures(ctx, args.TaskID, sql.SQLOrder, sql.ID)
		results = append(results, item)
	}
	return jsonResult(map[string]any{
		"task_id": args.TaskID,
		"status":  statusLabel(task.Status),
		"sqls":    results,
	})
}

type executionFailure struct {
	SQLOrder     int    `json:"sql_order"`
	InstanceID   uint   `json:"instance_id"`
	DatabaseName string `json:"database_name"`
	ErrorMessage string `json:"error_message"`
}

// listSQLFailures 返回某条 SQL 的失败执行记录，最多 20 条
func (s *Server) listSQLFailures(ctx context.Context, taskID uint, sqlOrder int, sqlID uint) []executionFailure {
	var executions []model.QueryTaskExecution
	query := s.db.WithContext(ctx).Where("task_id = ? AND status = 3", taskID)
	if sqlID > 0 {
		query = query.Where("sql_id = ?", sqlID)
	}
	if err := query.Order("id ASC").Limit(20).Find(&executions).Error; err != nil {
		return nil
	}
	failures := make([]executionFailure, 0, len(executions))
	for _, execution := range executions {
		failures = append(failures, executionFailure{
			SQLOrder:     sqlOrder,
			InstanceID:   execution.InstanceID,
			DatabaseName: execution.DatabaseName,
			ErrorMessage: execution.ErrorMessage,
		})
	}
	return failures
}

type taskSummary struct {
	ID            uint               `json:"id"`
	TaskName      string             `json:"task_name"`
	Description   string             `json:"description"`
	Status        int8               `json:"status"`
	StatusLabel   string             `json:"status_label"`
	TotalDBs      int                `json:"total_dbs"`
	CompletedDBs  int                `json:"completed_dbs"`
	FailedDBs     int                `json:"failed_dbs"`
	TotalSQLs     int                `json:"total_sqls"`
	CompletedSQLs int                `json:"completed_sqls"`
	FailedSQLs    int                `json:"failed_sqls"`
	CreatedAt     time.Time          `json:"created_at"`
	StartedAt     *time.Time         `json:"started_at,omitempty"`
	CompletedAt   *time.Time         `json:"completed_at,omitempty"`
	Failures      []executionFailure `json:"failures,omitempty"`
}

// waitTaskSummary 轮询任务直到完成或等待超时
func (s *Server) waitTaskSummary(ctx context.Context, taskID uint, wait time.Duration) (*taskSummary, error) {
	deadline := time.Now().Add(wait)
	for {
		summary, err := s.loadTaskSummary(ctx, taskID)
		if err != nil {
			return nil, err
		}
		if summary.Status == 2 || summary.Status == 3 || wait <= 0 || time.Now().After(deadline) {
			return summary, nil
		}
		select {
		case <-ctx.Done():
			return summary, ctx.Err()
		case <-time.After(500 * time.Millisecond):
		}
	}
}

// loadTaskSummary 读取任务进度与失败摘要
func (s *Server) loadTaskSummary(ctx context.Context, taskID uint) (*taskSummary, error) {
	var task model.QueryTask
	if err := s.db.WithContext(ctx).First(&task, taskID).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, fmt.Errorf("任务 %d 不存在", taskID)
		}
		return nil, fmt.Errorf("查询任务失败: %w", err)
	}
	summary := &taskSummary{
		ID:            task.ID,
		TaskName:      task.TaskName,
		Description:   task.Description,
		Status:        task.Status,
		StatusLabel:   statusLabel(task.Status),
		TotalDBs:      task.TotalDBs,
		CompletedDBs:  task.CompletedDBs,
		FailedDBs:     task.FailedDBs,
		TotalSQLs:     task.TotalSQLs,
		CompletedSQLs: task.CompletedSQLs,
		FailedSQLs:    task.FailedSQLs,
		CreatedAt:     task.CreatedAt,
		StartedAt:     task.StartedAt,
		CompletedAt:   task.CompletedAt,
	}
	if task.Status == 3 || task.FailedDBs > 0 || task.FailedSQLs > 0 {
		summary.Failures = s.listSQLFailures(ctx, task.ID, 0, 0)
	}
	return summary, nil
}

// statusLabel 返回任务状态的稳定英文标识，便于 Agent 判断
func statusLabel(status int8) string {
	switch status {
	case 0:
		return "pending"
	case 1:
		return "running"
	case 2:
		return "completed"
	case 3:
		return "failed"
	default:
		return "unknown"
	}
}

// validateSQLContent 拆分并校验 SQL；只读模式下限制语句类型
func validateSQLContent(content string, readOnly bool) error {
	statements, err := sql_parse.SplitSQLStatements(content)
	if err != nil {
		return fmt.Errorf("SQL 校验失败: %w", err)
	}
	if len(statements) == 0 {
		return errors.New("SQL 不能为空")
	}
	for _, statement := range statements {
		if err := sql_parse.ValidateStatement(statement); err != nil {
			return fmt.Errorf("SQL 校验失败: %w", err)
		}
		if !readOnly {
			continue
		}
		statementType := strings.ToUpper(sql_parse.DetectStatementType(statement))
		switch statementType {
		case "SELECT", "SHOW", "DESC", "DESCRIBE", "EXPLAIN", "WITH":
		default:
			return fmt.Errorf("只读模式不允许执行 %s 语句", statementType)
		}
	}
	return nil
}

// previewSQL 截取 SQL 摘要用于模板列表
func previewSQL(sql string) string {
	compacted := strings.Join(strings.Fields(sql), " ")
	runes := []rune(compacted)
	if len(runes) <= 160 {
		return compacted
	}
	return string(runes[:160]) + "..."
}

// jsonResult 将结构化结果序列化为 MCP 文本结果
func jsonResult(value any) (*sdk.CallToolResult, any, error) {
	content, err := json.Marshal(value)
	if err != nil {
		return nil, nil, err
	}
	return &sdk.CallToolResult{
		Content: []sdk.Content{&sdk.TextContent{Text: string(content)}},
	}, nil, nil
}
