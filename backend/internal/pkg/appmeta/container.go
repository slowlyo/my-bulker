package appmeta

import "os"

// IsContainer 判断当前是否运行在容器内，Dockerfile 会注入 MY_BULKER_CONTAINER=1。
func IsContainer() bool {
	return os.Getenv("MY_BULKER_CONTAINER") == "1"
}

// RuntimeModeName 返回展示与更新判断使用的运行环境标识。
func RuntimeModeName() string {
	if RuntimeMode == "server" && IsContainer() {
		return "container"
	}
	return RuntimeMode
}
