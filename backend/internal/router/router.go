package router

import (
	"my-bulker/internal/handler"
	"my-bulker/internal/middleware"

	"github.com/gofiber/fiber/v2"
)

// Register 注册所有路由
func Register(app *fiber.App) {
	// 初始化处理器
	health := handler.NewHealth()
	instanceHandler := handler.NewInstanceHandler()
	databaseHandler := handler.NewDatabaseHandler()
	queryTaskHandler := handler.NewQueryTaskHandler()
	sqlHandler := handler.NewSQLHandler()
	configHandler := handler.NewConfigHandler()
	updateHandler := handler.NewUpdateHandler()
	queryTemplateHandler := handler.NewQueryTemplateHandler()
	mcpConfigHandler := handler.NewMCPConfigHandler()
	mcpHandler := handler.NewMCPHandler()

	// 全局中间件
	app.Use(middleware.CORS())

	// 健康检查路由
	app.Get("/health", health.Check)
	// MCP Streamable HTTP 接入入口
	app.All("/mcp", mcpHandler.Serve)

	// API 路由组
	api := app.Group("/api")
	{
		// 实例管理
		instances := api.Group("/instances")
		{
			instances.Post("/export", instanceHandler.ExportInstances)         // 导出实例配置
			instances.Post("/import", instanceHandler.ImportInstances)         // 导入实例配置
			instances.Get("/options", instanceHandler.Options)                 // 获取实例选项
			instances.Get("/:id/password", instanceHandler.GetPassword)        // 获取实例密码
			instances.Post("/test-connection", instanceHandler.TestConnection) // 测试连接
			instances.Post("/sync-databases", instanceHandler.SyncDatabases)   // 同步数据库
			instances.Delete("/batch", instanceHandler.BatchDelete)            // 批量删除实例
			instances.Post("", instanceHandler.Create)                         // 创建实例
			instances.Put("/:id", instanceHandler.Update)                      // 更新实例
			instances.Delete("/:id", instanceHandler.Delete)                   // 删除实例
			instances.Get("/:id", instanceHandler.Get)                         // 获取实例
			instances.Get("", instanceHandler.List)                            // 获取实例列表
		}

		// 查询模板管理
		queryTemplates := api.Group("/query-templates")
		{
			queryTemplates.Get("", queryTemplateHandler.List)
			queryTemplates.Post("/import", queryTemplateHandler.Import)
			queryTemplates.Post("", queryTemplateHandler.Create)
			queryTemplates.Get("/:id", queryTemplateHandler.Get)
			queryTemplates.Put("/:id", queryTemplateHandler.Update)
			queryTemplates.Delete("/:id", queryTemplateHandler.Delete)
		}

		// 数据库管理
		databases := api.Group("/databases")
		{
			databases.Post("/batch-list", databaseHandler.BatchList) // 批量查询数据库
		}

		// 查询任务管理
		queryTasks := api.Group("/query-tasks")
		{
			queryTasks.Post("", queryTaskHandler.Create)                                   // 创建查询任务
			queryTasks.Delete("", queryTaskHandler.BatchDeleteTasks)                       // 批量删除任务
			queryTasks.Get("", queryTaskHandler.List)                                      // 获取查询任务列表
			queryTasks.Get("/:id", queryTaskHandler.Get)                                   // 获取查询任务详情
			queryTasks.Post("/:id/toggle-favorite", queryTaskHandler.ToggleFavoriteStatus) // 切换常用状态
			queryTasks.Get("/:taskId/sqls", queryTaskHandler.GetSQLs)                      // 获取查询任务SQL语句列表
			queryTasks.Get(":taskId/sqls/executions", queryTaskHandler.GetSQLExecutions)   // 获取SQL执行明细
			queryTasks.Post(":id/run", queryTaskHandler.Run)                               // 运行查询任务
			queryTasks.Get("/sqls/:sqlId/results", queryTaskHandler.GetSQLResult)          // 查询SQL结果表
			queryTasks.Get("/sqls/:sqlId/export", queryTaskHandler.ExportSQLResult)        // 导出SQL结果表
			queryTasks.Get(":taskId/execution-stats", queryTaskHandler.GetExecutionStats)  // 查询任务执行统计
		}

		api.Post("/sql/validate", sqlHandler.Validate) // SQL合法性校验

		// 配置管理
		api.Get("/configs/get", configHandler.GetConfig)              // 获取配置
		api.Post("/configs/set", configHandler.SetConfig)             // 保存配置
		api.Post("/configs/save", configHandler.SaveConfigs)          // 批量保存配置
		api.Post("/configs/batch-get", configHandler.BatchGetConfigs) // 批量获取配置
		api.Get("/updates/check", updateHandler.Check)                // 检查应用更新
		api.Get("/updates/version", updateHandler.Version)            // 获取当前运行版本
		api.Post("/updates/apply", updateHandler.Apply)               // 容器内一键更新

		// MCP 配置与接入
		api.Get("/mcp/config", mcpConfigHandler.Get)    // 获取 MCP 配置
		api.Put("/mcp/config", mcpConfigHandler.Update) // 保存 MCP 配置

	}
}
