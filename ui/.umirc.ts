import { defineConfig } from "@umijs/max";

const appVersion = process.env.APP_VERSION || "v1.0.0";

export default defineConfig({
    antd: {
        configProvider: {},
        theme: {
            token: {
                // 主色收敛为低饱和靛蓝(#2f6feb)，比 antd 默认蓝沉一档，长时间盯屏不刺眼
                colorPrimary: "#2f6feb",
                // 适度加大全局圆角尺寸，提升整体精致感与现代感
                borderRadius: 8,
                borderRadiusLG: 12,
                borderRadiusSM: 6,
                borderRadiusXS: 4,
                colorBgContainer: "#ffffff",
                // 正文三级灰统一到冷雾灰系，去掉旧 slate 的蓝调
                colorText: "#141a21",
                colorTextSecondary: "#4f5862",
                colorTextTertiary: "#6d7681",
                colorTextQuaternary: "#9aa2ad",
                // 主边框采用冷灰(#e3e6ea)，清晰且不深重
                colorBorder: "#e3e6ea",
                // 次级边框与表格行线条采用更柔和的微灰
                colorBorderSecondary: "#eef0f3",
                // 内部分割线采用柔和微灰
                colorSplit: "#eef0f3",
            },
            components: {
                // 卡片内置边框与圆角设置
                Card: {
                    colorBorderSecondary: "#e3e6ea",
                    borderRadiusLG: 12,
                },
                // 表格边框与圆角
                Table: {
                    colorBorderSecondary: "#eef0f3",
                    borderRadius: 8,
                },
                // 按钮圆角微调
                Button: {
                    borderRadius: 8,
                    borderRadiusSM: 6,
                },
                // 输入框圆角微调
                Input: {
                    borderRadius: 8,
                },
                // 下拉选择器圆角
                Select: {
                    borderRadius: 8,
                },
                // 弹窗与抽屉容器圆角
                Modal: {
                    borderRadiusLG: 14,
                },
                Drawer: {
                    borderRadiusLG: 14,
                },
            },
        },
    },
    model: {},
    initialState: {},
    request: {},
    layout: {
        title: "My Bulker",
    },
    favicons: [ "mysql.png" ],
    hash: true,
    history: {
        type: "hash",
    },
    proxy: {
        "/api": {
            target: "http://localhost:9092/",
            changeOrigin: true,
        },
    },
    define: {
        __APP_VERSION__: appVersion,
    },
    routes: [
        {
            path: "/",
            redirect: "/query-task",
        },
        {
            name: "查询",
            path: "/query-task",
            component: "./QueryTask",
            icon: "PlayCircleOutlined",
        },
        {
            name: "查询任务详情",
            path: "/query-task/detail/:id",
            component: "./QueryTask/Detail",
            hideInMenu: true,
        },
        {
            name: "实例",
            path: "/instance",
            component: "./Instance",
            icon: "ClusterOutlined",
        },

        // 始终保持系统配置在最后
        {
            name: "配置",
            path: "/config",
            component: "./Config",
            icon: "SettingOutlined",
        },
    ],

    npmClient: "pnpm",
    tailwindcss: {},
    mako: {},
});
