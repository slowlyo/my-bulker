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
	instances *service.InstanceService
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
		instances: service.NewInstanceServiceWithDB(db),
		templates: service.NewQueryTemplateService(db),
		tasks:     service.NewQueryTaskService(db),
		creator:   service.NewQueryTaskCreatorService(db),
		config:    service.NewConfigService(),
	}
	s.sdkServer = sdk.NewServer(&sdk.Implementation{
		Name:    "my-bulker",
		Version: version,
	}, &sdk.ServerOptions{
		Instructions: "Use these tools to manage database instances and sync their database lists, manage saved query templates, run batch SQL queries, and read structured results. Prefer template_id to reuse saved targets and SQL.",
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
		Name:        "get_instance",
		Description: "Get one configured MySQL instance's metadata and sync status without exposing its password.",
	}, s.getInstance)
	sdk.AddTool(s.sdkServer, &sdk.Tool{
		Name:        "test_instance_connection",
		Description: "Test a MySQL connection for an existing instance_id or explicit host/port/username/password.",
	}, s.testInstanceConnection)
	sdk.AddTool(s.sdkServer, &sdk.Tool{
		Name:        "create_instance",
		Description: "Create a MySQL instance and start an asynchronous database sync. Returns the new instance without password.",
	}, s.createInstance)
	sdk.AddTool(s.sdkServer, &sdk.Tool{
		Name:        "update_instance",
		Description: "Update an existing MySQL instance. Omit password to keep the stored password.",
	}, s.updateInstance)
	sdk.AddTool(s.sdkServer, &sdk.Tool{
		Name:        "delete_instances",
		Description: "Delete one or more instances and their cached database lists. Query task history is not deleted.",
	}, s.deleteInstances)
	sdk.AddTool(s.sdkServer, &sdk.Tool{
		Name:        "sync_instance_databases",
		Description: "Sync (refresh) the database list of the given instances from their MySQL servers. Call this after creating an instance or when list_databases looks stale.",
	}, s.syncInstanceDatabases)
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
		Name:        "create_query_template",
		Description: "Create a saved query template with target instances, database selection and SQL content.",
	}, s.createQueryTemplate)
	sdk.AddTool(s.sdkServer, &sdk.Tool{
		Name:        "update_query_template",
		Description: "Update a saved query template, replacing its targets, database selection and SQL content.",
	}, s.updateQueryTemplate)
	sdk.AddTool(s.sdkServer, &sdk.Tool{
		Name:        "delete_query_template",
		Description: "Delete a saved query template by ID.",
	}, s.deleteQueryTemplate)
	sdk.AddTool(s.sdkServer, &sdk.Tool{
		Name:        "run_batch_query",
		Description: "Create and run a batch SQL query task from a saved template and/or explicit SQL and targets. Waits briefly for completion.",
	}, s.runBatchQuery)
	sdk.AddTool(s.sdkServer, &sdk.Tool{
		Name:        "list_query_tasks",
		Description: "List batch query task history with optional task name, status and favorite filters.",
	}, s.listQueryTasks)
	sdk.AddTool(s.sdkServer, &sdk.Tool{
		Name:        "run_query_task",
		Description: "Re-run an existing batch query task, resetting previous results. Waits briefly for completion.",
	}, s.runQueryTask)
	sdk.AddTool(s.sdkServer, &sdk.Tool{
		Name:        "get_query_task",
		Description: "Get a batch task's current status, progress and failed execution summary. Use wait_seconds to poll for completion.",
	}, s.getQueryTask)
	sdk.AddTool(s.sdkServer, &sdk.Tool{
		Name:        "get_query_results",
		Description: "Read paginated result rows and failures for one or all SQL statements of a completed batch task.",
	}, s.getQueryResults)
	sdk.AddTool(s.sdkServer, &sdk.Tool{
		Name:        "delete_query_tasks",
		Description: "Delete batch query tasks together with their SQL records, execution records and result tables.",
	}, s.deleteQueryTasks)
	sdk.AddTool(s.sdkServer, &sdk.Tool{
		Name:        "validate_sql",
		Description: "Validate SQL statements without executing them, including the MCP read-only mode check.",
	}, s.validateSQL)
}

type listInstancesArgs struct {
	Keyword string `json:"keyword,omitempty" jsonschema:"optional instance name keyword"`
}

type instanceInfo struct {
	ID            uint       `json:"id"`
	Name          string     `json:"name"`
	Host          string     `json:"host"`
	Port          int        `json:"port"`
	Version       string     `json:"version"`
	Remark        string     `json:"remark"`
	SyncInterval  int        `json:"sync_interval"`
	LastSyncAt    *time.Time `json:"last_sync_at,omitempty"`
	DatabaseCount int64      `json:"database_count"`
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
	counts, err := s.countDatabasesByInstance(ctx, instances)
	if err != nil {
		return nil, nil, err
	}
	items := make([]instanceInfo, 0, len(instances))
	for _, instance := range instances {
		items = append(items, instanceInfo{
			ID:            instance.ID,
			Name:          instance.Name,
			Host:          instance.Host,
			Port:          instance.Port,
			Version:       instance.Version,
			Remark:        instance.Remark,
			SyncInterval:  instance.SyncInterval,
			LastSyncAt:    instance.LastSyncAt,
			DatabaseCount: counts[instance.ID],
		})
	}
	return jsonResult(map[string]any{"instances": items})
}

// countDatabasesByInstance 批量统计每个实例下的数据库数量，避免逐条查询
func (s *Server) countDatabasesByInstance(ctx context.Context, instances []model.Instance) (map[uint]int64, error) {
	counts := make(map[uint]int64, len(instances))
	ids := make([]uint, 0, len(instances))
	for _, instance := range instances {
		ids = append(ids, instance.ID)
	}
	if len(ids) == 0 {
		return counts, nil
	}
	type countRow struct {
		InstanceID uint
		Total      int64
	}
	var rows []countRow
	if err := s.db.WithContext(ctx).Model(&model.Database{}).
		Select("instance_id, COUNT(*) AS total").
		Where("instance_id IN ?", ids).
		Group("instance_id").
		Scan(&rows).Error; err != nil {
		return nil, fmt.Errorf("统计实例数据库数量失败: %w", err)
	}
	for _, row := range rows {
		counts[row.InstanceID] = row.Total
	}
	return counts, nil
}

type getInstanceArgs struct {
	InstanceID uint `json:"instance_id" jsonschema:"instance ID returned by list_instances"`
}

type instanceDetail struct {
	ID            uint                 `json:"id"`
	Name          string               `json:"name"`
	Host          string               `json:"host"`
	Port          int                  `json:"port"`
	Username      string               `json:"username"`
	Version       string               `json:"version"`
	Params        model.InstanceParams `json:"params"`
	Remark        string               `json:"remark"`
	SyncInterval  int                  `json:"sync_interval"`
	LastSyncAt    *string              `json:"last_sync_at"`
	DatabaseCount int64                `json:"database_count"`
	CreatedAt     string               `json:"created_at"`
	UpdatedAt     string               `json:"updated_at"`
}

// getInstance 返回单个实例详情与同步状态，不暴露密码
func (s *Server) getInstance(ctx context.Context, _ *sdk.CallToolRequest, args *getInstanceArgs) (*sdk.CallToolResult, any, error) {
	if args.InstanceID == 0 {
		return nil, nil, errors.New("instance_id 不能为空")
	}
	detail, err := s.loadInstanceDetail(ctx, args.InstanceID)
	if err != nil {
		return nil, nil, err
	}
	return jsonResult(detail)
}

// loadInstanceDetail 读取实例元数据并补充数据库数量
func (s *Server) loadInstanceDetail(ctx context.Context, instanceID uint) (*instanceDetail, error) {
	var instance model.Instance
	if err := s.db.WithContext(ctx).First(&instance, instanceID).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, fmt.Errorf("实例 %d 不存在", instanceID)
		}
		return nil, fmt.Errorf("查询实例失败: %w", err)
	}
	var databaseCount int64
	if err := s.db.WithContext(ctx).Model(&model.Database{}).Where("instance_id = ?", instanceID).Count(&databaseCount).Error; err != nil {
		return nil, fmt.Errorf("统计实例数据库数量失败: %w", err)
	}
	var lastSyncAt *string
	if instance.LastSyncAt != nil {
		formatted := instance.LastSyncAt.Format(time.RFC3339)
		lastSyncAt = &formatted
	}
	return &instanceDetail{
		ID:            instance.ID,
		Name:          instance.Name,
		Host:          instance.Host,
		Port:          instance.Port,
		Username:      instance.Username,
		Version:       instance.Version,
		Params:        instance.Params,
		Remark:        instance.Remark,
		SyncInterval:  instance.SyncInterval,
		LastSyncAt:    lastSyncAt,
		DatabaseCount: databaseCount,
		CreatedAt:     instance.CreatedAt.Format(time.RFC3339),
		UpdatedAt:     instance.UpdatedAt.Format(time.RFC3339),
	}, nil
}

type testConnectionArgs struct {
	InstanceID uint                `json:"instance_id,omitempty" jsonschema:"existing instance ID; omit to test explicit connection fields"`
	Host       string              `json:"host,omitempty" jsonschema:"MySQL host when instance_id is omitted"`
	Port       int                 `json:"port,omitempty" jsonschema:"MySQL port when instance_id is omitted"`
	Username   string              `json:"username,omitempty" jsonschema:"MySQL username when instance_id is omitted"`
	Password   string              `json:"password,omitempty" jsonschema:"MySQL password when instance_id is omitted"`
	Params     []map[string]string `json:"params,omitempty" jsonschema:"optional extra DSN parameters"`
}

// testInstanceConnection 测试已有实例或显式连接参数的 MySQL 连通性
func (s *Server) testInstanceConnection(ctx context.Context, _ *sdk.CallToolRequest, args *testConnectionArgs) (*sdk.CallToolResult, any, error) {
	host, port, username, password := strings.TrimSpace(args.Host), args.Port, strings.TrimSpace(args.Username), args.Password
	params := model.InstanceParams(args.Params)
	if args.InstanceID > 0 {
		var instance model.Instance
		if err := s.db.WithContext(ctx).First(&instance, args.InstanceID).Error; err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				return nil, nil, fmt.Errorf("实例 %d 不存在", args.InstanceID)
			}
			return nil, nil, fmt.Errorf("查询实例失败: %w", err)
		}
		host, port, username, password, params = instance.Host, instance.Port, instance.Username, instance.Password, instance.Params
	} else {
		if host == "" || port <= 0 || username == "" || password == "" {
			return nil, nil, errors.New("请提供 instance_id，或提供完整的 host、port、username、password")
		}
	}
	if err := s.instances.TestConnection(host, port, username, password, params); err != nil {
		return nil, nil, fmt.Errorf("连接测试失败: %w", err)
	}
	return jsonResult(map[string]any{"ok": true, "message": "连接成功"})
}

type saveInstanceArgs struct {
	InstanceID   uint                `json:"instance_id,omitempty" jsonschema:"instance ID; required for update_instance"`
	Name         string              `json:"name" jsonschema:"instance display name"`
	Host         string              `json:"host" jsonschema:"MySQL host"`
	Port         int                 `json:"port" jsonschema:"MySQL port"`
	Username     string              `json:"username" jsonschema:"MySQL username"`
	Password     string              `json:"password,omitempty" jsonschema:"MySQL password; required on create, omit on update to keep existing"`
	Params       []map[string]string `json:"params,omitempty" jsonschema:"optional extra DSN parameters"`
	Remark       string              `json:"remark,omitempty" jsonschema:"optional remark"`
	SyncInterval int                 `json:"sync_interval,omitempty" jsonschema:"auto sync interval in minutes, 0 disables schedule sync"`
}

// createInstance 创建实例并异步同步其数据库列表
func (s *Server) createInstance(ctx context.Context, _ *sdk.CallToolRequest, args *saveInstanceArgs) (*sdk.CallToolResult, any, error) {
	if err := validateInstanceFields(args.Name, args.Host, args.Port, args.Username, args.Password, true); err != nil {
		return nil, nil, err
	}
	instance, err := s.instances.Create(&model.CreateInstanceRequest{
		Name:         args.Name,
		Host:         args.Host,
		Port:         args.Port,
		Username:     args.Username,
		Password:     args.Password,
		Params:       model.InstanceParams(args.Params),
		Remark:       args.Remark,
		SyncInterval: args.SyncInterval,
	})
	if err != nil {
		if errors.Is(err, service.ErrInstanceNameExists) {
			return nil, nil, errors.New("实例名称已存在")
		}
		return nil, nil, fmt.Errorf("创建实例失败: %w", err)
	}
	detail, err := s.loadInstanceDetail(ctx, instance.ID)
	if err != nil {
		return nil, nil, err
	}
	return jsonResult(detail)
}

// updateInstance 更新实例配置，密码留空时沿用原密码
func (s *Server) updateInstance(ctx context.Context, _ *sdk.CallToolRequest, args *saveInstanceArgs) (*sdk.CallToolResult, any, error) {
	if args.InstanceID == 0 {
		return nil, nil, errors.New("instance_id 不能为空")
	}
	if err := validateInstanceFields(args.Name, args.Host, args.Port, args.Username, args.Password, false); err != nil {
		return nil, nil, err
	}
	_, err := s.instances.Update(args.InstanceID, &model.UpdateInstanceRequest{
		Name:         args.Name,
		Host:         args.Host,
		Port:         args.Port,
		Username:     args.Username,
		Password:     args.Password,
		Params:       model.InstanceParams(args.Params),
		Remark:       args.Remark,
		SyncInterval: args.SyncInterval,
	})
	if err != nil {
		if errors.Is(err, service.ErrInstanceNameExists) {
			return nil, nil, errors.New("实例名称已存在")
		}
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, nil, fmt.Errorf("实例 %d 不存在", args.InstanceID)
		}
		return nil, nil, fmt.Errorf("更新实例失败: %w", err)
	}
	detail, err := s.loadInstanceDetail(ctx, args.InstanceID)
	if err != nil {
		return nil, nil, err
	}
	return jsonResult(detail)
}

// validateInstanceFields 校验实例必填字段与端口范围
func validateInstanceFields(name, host string, port int, username, password string, requirePassword bool) error {
	if strings.TrimSpace(name) == "" {
		return errors.New("name 不能为空")
	}
	if strings.TrimSpace(host) == "" {
		return errors.New("host 不能为空")
	}
	if port <= 0 || port > 65535 {
		return errors.New("port 必须是 1-65535 之间的端口")
	}
	if strings.TrimSpace(username) == "" {
		return errors.New("username 不能为空")
	}
	if requirePassword && password == "" {
		return errors.New("password 不能为空")
	}
	return nil
}

type deleteInstancesArgs struct {
	InstanceIDs []uint `json:"instance_ids" jsonschema:"instance IDs to delete"`
}

// deleteInstances 批量删除实例及其缓存的数据库列表
func (s *Server) deleteInstances(ctx context.Context, _ *sdk.CallToolRequest, args *deleteInstancesArgs) (*sdk.CallToolResult, any, error) {
	ids := uniqueUintIDs(args.InstanceIDs)
	if len(ids) == 0 {
		return nil, nil, errors.New("instance_ids 不能为空")
	}
	var instances []model.Instance
	if err := s.db.WithContext(ctx).Where("id IN ?", ids).Find(&instances).Error; err != nil {
		return nil, nil, fmt.Errorf("查询实例失败: %w", err)
	}
	if err := ensureInstancesExist(ids, instances); err != nil {
		return nil, nil, err
	}
	if err := s.instances.BatchDelete(ids); err != nil {
		return nil, nil, fmt.Errorf("删除实例失败: %w", err)
	}
	return jsonResult(map[string]any{"deleted_instance_ids": ids})
}

type syncDatabasesArgs struct {
	InstanceIDs []uint `json:"instance_ids" jsonschema:"instance IDs whose database lists should be synced"`
}

// syncInstanceDatabases 从远程 MySQL 同步实例数据库列表并返回最新结果
func (s *Server) syncInstanceDatabases(ctx context.Context, _ *sdk.CallToolRequest, args *syncDatabasesArgs) (*sdk.CallToolResult, any, error) {
	ids := uniqueUintIDs(args.InstanceIDs)
	if len(ids) == 0 {
		return nil, nil, errors.New("instance_ids 不能为空，请先调用 list_instances 获取实例 ID")
	}
	var instances []model.Instance
	if err := s.db.WithContext(ctx).Where("id IN ?", ids).Find(&instances).Error; err != nil {
		return nil, nil, fmt.Errorf("查询实例失败: %w", err)
	}
	if err := ensureInstancesExist(ids, instances); err != nil {
		return nil, nil, err
	}
	if err := s.instances.SyncDatabases(ids); err != nil {
		return nil, nil, fmt.Errorf("同步数据库失败: %w", err)
	}
	databases, err := s.loadDatabaseInfos(ctx, ids, "")
	if err != nil {
		return nil, nil, err
	}
	return jsonResult(map[string]any{
		"synced_instance_ids": ids,
		"databases":           databases,
	})
}

// uniqueUintIDs 去重并保持入参顺序
func uniqueUintIDs(ids []uint) []uint {
	result := make([]uint, 0, len(ids))
	seen := make(map[uint]bool, len(ids))
	for _, id := range ids {
		if id == 0 || seen[id] {
			continue
		}
		seen[id] = true
		result = append(result, id)
	}
	return result
}

// ensureInstancesExist 校验请求中的实例 ID 是否全部存在
func ensureInstancesExist(ids []uint, instances []model.Instance) error {
	found := make(map[uint]bool, len(instances))
	for _, instance := range instances {
		found[instance.ID] = true
	}
	var missing []uint
	for _, id := range ids {
		if !found[id] {
			missing = append(missing, id)
		}
	}
	if len(missing) > 0 {
		return fmt.Errorf("实例不存在: %v", missing)
	}
	return nil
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
	items, err := s.loadDatabaseInfos(ctx, args.InstanceIDs, args.Keyword)
	if err != nil {
		return nil, nil, err
	}
	return jsonResult(map[string]any{"databases": items})
}

// loadDatabaseInfos 查询实例下的数据库并补充实例名称
func (s *Server) loadDatabaseInfos(ctx context.Context, instanceIDs []uint, keyword string) ([]databaseInfo, error) {
	query := s.db.WithContext(ctx).Model(&model.Database{}).Where("instance_id IN ?", instanceIDs)
	if keyword = strings.TrimSpace(keyword); keyword != "" {
		query = query.Where("name LIKE ?", "%"+keyword+"%")
	}
	var databases []model.Database
	if err := query.Order("instance_id ASC, name ASC").Find(&databases).Error; err != nil {
		return nil, fmt.Errorf("查询数据库列表失败: %w", err)
	}
	var instances []model.Instance
	if err := s.db.WithContext(ctx).Model(&model.Instance{}).Where("id IN ?", instanceIDs).Find(&instances).Error; err != nil {
		return nil, fmt.Errorf("查询实例信息失败: %w", err)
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
	return items, nil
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

type createTemplateArgs struct {
	Name         string           `json:"name" jsonschema:"template name, must be unique"`
	Color        string           `json:"color,omitempty" jsonschema:"optional template color"`
	Description  string           `json:"description,omitempty" jsonschema:"optional template description"`
	InstanceIDs  []uint           `json:"instance_ids" jsonschema:"target instance IDs"`
	DatabaseMode string           `json:"database_mode,omitempty" jsonschema:"database selection mode: include or exclude, default include"`
	SelectedDBs  []targetDatabase `json:"selected_dbs" jsonschema:"selected target databases"`
	SQLContent   string           `json:"sql_content" jsonschema:"SQL content to execute"`
}

type updateTemplateArgs struct {
	TemplateID   uint             `json:"template_id" jsonschema:"template ID returned by list_query_templates"`
	Name         string           `json:"name" jsonschema:"template name, must be unique"`
	Color        string           `json:"color,omitempty" jsonschema:"optional template color"`
	Description  string           `json:"description,omitempty" jsonschema:"optional template description"`
	InstanceIDs  []uint           `json:"instance_ids" jsonschema:"target instance IDs"`
	DatabaseMode string           `json:"database_mode,omitempty" jsonschema:"database selection mode: include or exclude, default include"`
	SelectedDBs  []targetDatabase `json:"selected_dbs" jsonschema:"selected target databases"`
	SQLContent   string           `json:"sql_content" jsonschema:"SQL content to execute"`
}

type deleteTemplateArgs struct {
	TemplateID uint `json:"template_id" jsonschema:"template ID to delete"`
}

// toTemplatePayload 将 MCP 入参转换为查询模板保存结构
func toTemplatePayload(name, color, description string, instanceIDs []uint, databaseMode string, selectedDBs []targetDatabase, sqlContent string) *model.QueryTemplatePayload {
	dbs := make(model.TaskDatabases, 0, len(selectedDBs))
	for _, db := range selectedDBs {
		dbs = append(dbs, model.TaskDatabase{InstanceID: db.InstanceID, DatabaseName: db.DatabaseName})
	}
	instances := model.UintSlice(instanceIDs)
	if instances == nil {
		instances = model.UintSlice{}
	}
	return &model.QueryTemplatePayload{
		Name:         name,
		Color:        color,
		Description:  description,
		InstanceIDs:  instances,
		DatabaseMode: databaseMode,
		SelectedDBs:  dbs,
		SQLContent:   sqlContent,
	}
}

// createQueryTemplate 创建查询模板
func (s *Server) createQueryTemplate(ctx context.Context, _ *sdk.CallToolRequest, args *createTemplateArgs) (*sdk.CallToolResult, any, error) {
	template, err := s.templates.Create(ctx, toTemplatePayload(args.Name, args.Color, args.Description, args.InstanceIDs, args.DatabaseMode, args.SelectedDBs, args.SQLContent))
	if err != nil {
		if errors.Is(err, service.ErrQueryTemplateNameExists) {
			return nil, nil, errors.New("模板名称已存在")
		}
		return nil, nil, fmt.Errorf("创建查询模板失败: %w", err)
	}
	return jsonResult(template)
}

// updateQueryTemplate 更新已有查询模板
func (s *Server) updateQueryTemplate(ctx context.Context, _ *sdk.CallToolRequest, args *updateTemplateArgs) (*sdk.CallToolResult, any, error) {
	if args.TemplateID == 0 {
		return nil, nil, errors.New("template_id 不能为空")
	}
	template, err := s.templates.Update(ctx, args.TemplateID, toTemplatePayload(args.Name, args.Color, args.Description, args.InstanceIDs, args.DatabaseMode, args.SelectedDBs, args.SQLContent))
	if err != nil {
		if errors.Is(err, service.ErrQueryTemplateNameExists) {
			return nil, nil, errors.New("模板名称已存在")
		}
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, nil, fmt.Errorf("查询模板 %d 不存在", args.TemplateID)
		}
		return nil, nil, fmt.Errorf("更新查询模板失败: %w", err)
	}
	return jsonResult(template)
}

// deleteQueryTemplate 删除查询模板
func (s *Server) deleteQueryTemplate(ctx context.Context, _ *sdk.CallToolRequest, args *deleteTemplateArgs) (*sdk.CallToolResult, any, error) {
	if args.TemplateID == 0 {
		return nil, nil, errors.New("template_id 不能为空")
	}
	if err := s.templates.Delete(ctx, args.TemplateID); err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, nil, fmt.Errorf("查询模板 %d 不存在", args.TemplateID)
		}
		return nil, nil, fmt.Errorf("删除查询模板失败: %w", err)
	}
	return jsonResult(map[string]any{"deleted_template_id": args.TemplateID})
}

type listTasksArgs struct {
	TaskName   string `json:"task_name,omitempty" jsonschema:"optional task name keyword"`
	Statuses   []int8 `json:"statuses,omitempty" jsonschema:"optional status filter: 0 pending, 1 running, 2 completed, 3 failed"`
	IsFavorite *bool  `json:"is_favorite,omitempty" jsonschema:"optional favorite filter"`
	Page       int    `json:"page,omitempty" jsonschema:"page number, default 1"`
	PageSize   int    `json:"page_size,omitempty" jsonschema:"page size, default 10, max 100"`
}

// listQueryTasks 分页返回历史批量查询任务
func (s *Server) listQueryTasks(ctx context.Context, _ *sdk.CallToolRequest, args *listTasksArgs) (*sdk.CallToolResult, any, error) {
	req := &model.QueryTaskListRequest{
		Pagination: model.Pagination{Page: args.Page, PageSize: args.PageSize},
		TaskName:   strings.TrimSpace(args.TaskName),
		Statuses:   args.Statuses,
		IsFavorite: args.IsFavorite,
	}
	req.Pagination.ValidateAndSetDefaults()
	req.Sorting.ValidateAndSetDefaults()
	list, err := s.tasks.List(ctx, req)
	if err != nil {
		return nil, nil, fmt.Errorf("查询任务列表失败: %w", err)
	}
	return jsonResult(list)
}

type runTaskArgs struct {
	TaskID      uint `json:"task_id" jsonschema:"existing batch task ID to re-run"`
	WaitSeconds int  `json:"wait_seconds,omitempty" jsonschema:"seconds to wait for completion, default 30, max 120"`
}

// runQueryTask 重新执行已有批量查询任务并短暂等待
func (s *Server) runQueryTask(ctx context.Context, _ *sdk.CallToolRequest, args *runTaskArgs) (*sdk.CallToolResult, any, error) {
	if args.TaskID == 0 {
		return nil, nil, errors.New("task_id 不能为空")
	}
	current, err := s.loadTaskSummary(ctx, args.TaskID)
	if err != nil {
		return nil, nil, err
	}
	if current.Status == 1 {
		return nil, nil, fmt.Errorf("任务 %d 正在执行中，请先调用 get_query_task", args.TaskID)
	}
	if err := service.StartQueryTask(s.db, args.TaskID); err != nil {
		return nil, nil, fmt.Errorf("启动任务失败: %w", err)
	}
	waitSeconds := args.WaitSeconds
	if waitSeconds <= 0 {
		waitSeconds = defaultWaitSeconds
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

type deleteTasksArgs struct {
	TaskIDs []uint `json:"task_ids" jsonschema:"batch task IDs to delete"`
}

// deleteQueryTasks 批量删除任务及其 SQL、执行记录和结果表
func (s *Server) deleteQueryTasks(ctx context.Context, _ *sdk.CallToolRequest, args *deleteTasksArgs) (*sdk.CallToolResult, any, error) {
	ids := uniqueUintIDs(args.TaskIDs)
	if len(ids) == 0 {
		return nil, nil, errors.New("task_ids 不能为空")
	}
	if err := s.tasks.BatchDeleteTasks(ctx, ids); err != nil {
		return nil, nil, fmt.Errorf("删除任务失败: %w", err)
	}
	return jsonResult(map[string]any{"deleted_task_ids": ids})
}

type validateSQLArgs struct {
	SQL string `json:"sql" jsonschema:"SQL content to validate"`
}

// validateSQL 按批量执行同样规则校验 SQL，不实际执行
func (s *Server) validateSQL(_ context.Context, _ *sdk.CallToolRequest, args *validateSQLArgs) (*sdk.CallToolResult, any, error) {
	if strings.TrimSpace(args.SQL) == "" {
		return nil, nil, errors.New("sql 不能为空")
	}
	config, err := s.config.GetMCPConfig()
	if err != nil {
		return nil, nil, fmt.Errorf("读取 MCP 配置失败: %w", err)
	}
	if err := validateSQLContent(args.SQL, config.ReadOnly); err != nil {
		return jsonResult(map[string]any{
			"valid": false,
			"error": err.Error(),
		})
	}
	return jsonResult(map[string]any{"valid": true})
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
