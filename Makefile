# shellcheck disable=SC2283
# 应用名称
APP_NAME = my-bulker
APP_VERSION ?= v1.0.0

# 构建参数
BUILD_DIR = build

# 默认目标
.PHONY: all
all: build

# 构建应用
.PHONY: build
build:
	@echo "Building $(APP_NAME)..."
	@mkdir -p $(BUILD_DIR)
	@go -C backend build -ldflags "-X my-bulker/internal/pkg/appmeta.Version=$(APP_VERSION)" -o ../$(BUILD_DIR)/$(APP_NAME) .
	@echo "Build complete: $(BUILD_DIR)/$(APP_NAME)"

# 构建前端
.PHONY: build-ui
build-ui:
	@echo "Building UI..."
	@cd frontend && APP_VERSION="$(APP_VERSION)" pnpm build

# 运行应用
.PHONY: run
run:
	@echo "Running $(APP_NAME)..."
	@go -C backend run -ldflags "-X my-bulker/internal/pkg/appmeta.Version=$(APP_VERSION)" .

# 运行前端
.PHONY: run-ui
run-ui:
	@echo "Running UI..."
	@cd frontend && APP_VERSION="$(APP_VERSION)" pnpm dev

# 开发模式：同时启动前后端
.PHONY: dev
dev:
	@echo "Starting backend and frontend in development mode..."
	@which air > /dev/null 2>&1 && (air &) || (go -C backend run -ldflags "-X my-bulker/internal/pkg/appmeta.Version=$(APP_VERSION)" . &) \
	&& (cd frontend && pnpm install && APP_VERSION="$(APP_VERSION)" pnpm dev)

# 清理构建产物
.PHONY: clean
clean:
	@echo "Cleaning..."
	@rm -rf $(BUILD_DIR)/bin $(BUILD_DIR)/$(APP_NAME) $(BUILD_DIR)/$(APP_NAME).exe $(BUILD_DIR)/main backend/web/dist
	@go -C backend clean
	@echo "Clean complete"

# 整理依赖
.PHONY: tidy
tidy:
	@echo "Tidying dependencies..."
	@go -C backend mod tidy
	@echo "Tidy complete"

# 显示帮助信息
.PHONY: help
help:
	@echo "Available commands:"
	@echo "Backend commands:"
	@echo "  make build  - Build the backend application"
	@echo "  make run    - Run the backend service"
	@echo "  make clean  - Clean build artifacts"
	@echo "  make tidy   - Tidy backend dependencies"
	@echo ""
	@echo "Frontend commands:"
	@echo "  make build-ui  - Build the frontend application"
	@echo "  make run-ui    - Run the frontend development server"
	@echo ""
	@echo "Common commands:"
	@echo "  make dev    - Start both backend and frontend for development"
	@echo ""
	@echo "  make help   - Show this message"
