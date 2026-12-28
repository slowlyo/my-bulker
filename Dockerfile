# Stage 1: Build the frontend assets
# 前端产物与架构无关，固定在构建机原生平台编译，避免多架构构建时走 QEMU 模拟
FROM --platform=$BUILDPLATFORM node:22-alpine AS frontend-builder
WORKDIR /app
ARG APP_VERSION=v1.0.0
# 国内构建可传 --build-arg NPM_REGISTRY=https://registry.npmmirror.com
ARG NPM_REGISTRY=https://registry.npmjs.org

RUN npm config set registry "${NPM_REGISTRY}"

# Install pnpm
RUN npm install -g pnpm

# Copy package management files for the frontend
COPY frontend/package.json frontend/pnpm-lock.yaml* ./frontend/
# pnpm 10+ 默认拦截依赖 install 脚本，Docker 非交互环境需显式放行
RUN cd frontend && pnpm install --config.dangerouslyAllowAllBuilds=true

# Copy the rest of the frontend source code
COPY frontend/ ./frontend/

# Build the frontend into backend/web/dist
RUN mkdir -p backend/web/dist
RUN cd frontend && APP_VERSION="${APP_VERSION}" pnpm build

# Stage 2: Build the Go backend
# Go 原生交叉编译（CGO 关闭），同样固定在构建机原生平台运行
FROM --platform=$BUILDPLATFORM golang:1.24 AS builder
WORKDIR /app
ARG APP_VERSION=v1.0.0
ARG TARGETOS
ARG TARGETARCH
# 国内构建可传 --build-arg GOPROXY=https://goproxy.cn,direct
ARG GOPROXY=https://proxy.golang.org,direct
ENV GOPROXY=${GOPROXY}

# Copy go module files and download dependencies
COPY backend/go.mod backend/go.sum ./backend/
RUN cd backend && go mod download -x

# Copy the built frontend assets from the frontend-builder stage
COPY --from=frontend-builder /app/backend/web/dist ./backend/web/dist

# Copy the rest of the backend source code
COPY backend/ ./backend/

# Build the Go application, disabling CGO for a static binary
# This makes it compatible with the minimal alpine base image
RUN cd backend && CGO_ENABLED=0 GOOS=${TARGETOS} GOARCH=${TARGETARCH} \
    go build -v \
    -ldflags="-X my-bulker/internal/pkg/appmeta.Version=${APP_VERSION}" \
    -o /app/my-bulker .

# Stage 3: Create the final, minimal production image
FROM alpine:latest
WORKDIR /app

RUN apk --no-cache add ca-certificates tzdata

# Copy the built Go binary from the builder stage
COPY --from=builder /app/my-bulker .
COPY scripts/docker-entrypoint.sh /app/entrypoint.sh
RUN chmod +x /app/entrypoint.sh
# 标识容器运行环境，供版本更新接口启用一键更新
ENV MY_BULKER_CONTAINER=1

# Expose the port the application will run on
EXPOSE 9092

# 优先启动数据卷内一键更新后的二进制，其次才是镜像内构建的版本
ENTRYPOINT ["/app/entrypoint.sh"]
