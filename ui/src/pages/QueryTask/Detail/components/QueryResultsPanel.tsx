import React, {
    useState,
    useEffect,
    useMemo,
    useRef,
    useImperativeHandle,
    forwardRef,
} from "react";
import { Card, Tabs, Empty, Button, Spin, Space, Typography, Pagination, Tooltip, message } from "antd";
import { AgGridReact } from 'ag-grid-react';
import { AllCommunityModule, ModuleRegistry, ColDef } from 'ag-grid-community';
import { AG_GRID_LOCALE_CN as AG_GRID_LOCALE_CN_BASE } from '@ag-grid-community/locale';
import { getQueryTaskSQLResult } from "@/services/queryTask/QueryTaskController";
import { DownloadOutlined, CodeOutlined, EyeOutlined, EyeInvisibleOutlined, FullscreenOutlined, FullscreenExitOutlined, FilterOutlined } from '@ant-design/icons';
import Editor from '@monaco-editor/react';

// 注册所有社区版模块
ModuleRegistry.registerModules([AllCommunityModule]);

// 汉化配置
const AG_GRID_LOCALE_CN = {
    ...AG_GRID_LOCALE_CN_BASE,
    pageSizeSelectorLabel: '每页条数：',
    footerTotal: '总计',
};

const { Text } = Typography;

interface TableField {
    name: string;
    type: string;
    comment: string;
}

interface TableSchema {
    fields: TableField[];
}

interface QueryResultsPanelProps {
    sqls: any[];
}

const normalizeDisplayFieldName = (name: string) => {
    const trimmedName = name.trim();
    if (!trimmedName.includes('.')) {
        return trimmedName;
    }
    if (/[\s()+\-*/%<>=!,'"]/.test(trimmedName)) {
        return trimmedName;
    }
    const parts = trimmedName.split('.').map((part) => part.replace(/`/g, '').trim());
    if (parts.some((part) => !part)) {
        return trimmedName;
    }
    return parts[parts.length - 1];
};

/**
 * QueryResultsPanel 支持 ref，父组件可通过 ref.current.refresh() 触发表格刷新
 */
const QueryResultsPanel = forwardRef<any, QueryResultsPanelProps>(
    ({ sqls }, ref) => {
        const [rowData, setRowData] = useState<any[]>([]);
        const [loading, setLoading] = useState(false);
        const [total, setTotal] = useState(0);
        const [paginationPageSize, setPaginationPageSize] = useState(50);
        const [currentPage, setCurrentPage] = useState(1);
        const [isSqlExpanded, setIsSqlExpanded] = useState(false);
        const [isFullScreen, setIsFullScreen] = useState(false);
        const [exporting, setExporting] = useState(false);
        const gridRef = useRef<AgGridReact>(null);
        const gridContainerRef = useRef<HTMLDivElement>(null);
        // 当前生效的筛选与排序，导出时复用，保证导出内容与界面一致
        const filterStateRef = useRef<{ filterModel: Record<string, any>; sortModel: any[] }>({
            filterModel: {},
            sortModel: [],
        });

        // 当前激活tab的sqlId
        const [activeTab, setActiveTab] = useState<string | undefined>(
            sqls.length > 0 ? String(sqls[0].id) : undefined
        );

        // 当前tab对应的SQL对象
        const activeSQL = useMemo(() => {
            return sqls.find((sql) => String(sql.id) === activeTab);
        }, [activeTab, sqls]);

        // 监听全屏退出
        useEffect(() => {
            const handleFullScreenChange = () => {
                if (!document.fullscreenElement) {
                    setIsFullScreen(false);
                }
            };
            document.addEventListener('fullscreenchange', handleFullScreenChange);
            return () => document.removeEventListener('fullscreenchange', handleFullScreenChange);
        }, []);

        const toggleFullScreen = () => {
            if (!isFullScreen) {
                if (gridContainerRef.current?.requestFullscreen) {
                    gridContainerRef.current.requestFullscreen();
                    setIsFullScreen(true);
                }
            } else {
                if (document.exitFullscreen) {
                    document.exitFullscreen();
                    setIsFullScreen(false);
                }
            }
        };

        const resetFilters = () => {
            gridRef.current?.api.setFilterModel(null);
            gridRef.current?.api.applyColumnState({
                defaultState: { sort: null },
            });
            filterStateRef.current = { filterModel: {}, sortModel: [] };
            message.success('已重置所有筛选和排序');
            loadData(1);
        };

        const autoSizeDataColumns = () => {
            const api = gridRef.current?.api;
            if (!api) return;
            const allCols = api.getAllGridColumns();
            const dynamicCols = allCols.filter(c => !c.isPinned());
            api.autoSizeColumns(dynamicCols);
        };

        // 把表格的筛选与排序转成后端查询参数；后端只支持 LIKE 包含匹配和单列排序
        const buildQueryParams = () => {
            const params: Record<string, string> = {};
            // 前端展示列与后端存储列名不一致时需要映射，来源列只落到库名
            const toServerField = (field: string) =>
                field === 'source' ? 'query_task_execution_database_name' : field;
            Object.entries(filterStateRef.current.filterModel).forEach(([field, model]: [string, any]) => {
                // 非文本包含的过滤类型后端不支持，直接跳过，避免返回和界面不一致的数据
                if (model?.filterType === 'text' && model.filter) {
                    params[toServerField(field)] = model.filter;
                }
            });
            const sort = filterStateRef.current.sortModel?.[0];
            if (sort) {
                params.order_by = toServerField(sort.colId);
                params.order = sort.sort === 'asc' ? 'ascend' : 'descend';
            }
            return params;
        };

        // 导出CSV：带上当前筛选与排序，保证导出内容与表格一致；用 blob 下载以兼容桌面 WebView
        const handleExport = async () => {
            if (!activeSQL) return;
            setExporting(true);
            try {
                const query = new URLSearchParams(buildQueryParams()).toString();
                const res = await fetch(`/api/query-tasks/sqls/${activeSQL.id}/export${query ? `?${query}` : ''}`);
                // 非 2xx 时后端返回的是错误文案，不能当表格数据存盘
                if (!res.ok) {
                    message.error('导出失败');
                    return;
                }
                const blob = await res.blob();
                const url = window.URL.createObjectURL(blob);
                const link = document.createElement('a');
                link.href = url;
                link.download = `SQL_${activeSQL.sql_order}_results.csv`;
                document.body.appendChild(link);
                link.click();
                link.parentNode?.removeChild(link);
                window.URL.revokeObjectURL(url);
            } catch {
                message.error('导出失败');
            } finally {
                setExporting(false);
            }
        };

        // 加载数据的函数
        const loadData = async (page = 1, pageSize = paginationPageSize) => {
            if (!activeSQL) return;
            setLoading(true);
            try {
                const res = await getQueryTaskSQLResult(activeSQL.id, {
                    page,
                    page_size: pageSize,
                    ...buildQueryParams(),
                });
                if (res.code === 200) {
                    setRowData(res.data?.items || []);
                    setTotal(res.data?.total || 0);
                    setCurrentPage(page);
                } else {
                    // 接口业务失败时清空数据并提示，避免停留在上一个 SQL 的旧结果上
                    setRowData([]);
                    setTotal(0);
                    message.error(res.message || '查询结果加载失败');
                }
            } catch {
                setRowData([]);
                setTotal(0);
                message.error('查询结果加载失败');
            } finally {
                setLoading(false);
            }
        };

        // 只在切换 SQL 页签时重新加载；父组件轮询会不断替换 sqls 引用，不能作为依赖
        useEffect(() => {
            if (activeTab) {
                filterStateRef.current = { filterModel: {}, sortModel: [] };
                loadData(1);
            }
            // eslint-disable-next-line react-hooks/exhaustive-deps
        }, [activeTab]);

        useImperativeHandle(ref, () => ({
            refresh: () => {
                loadData(currentPage);
            },
        }));

        // 外部sqls变化时，自动切换到第一个tab
        useEffect(() => {
            if (sqls.length > 0 && !activeTab) {
                setActiveTab(String(sqls[0].id));
            } else if (sqls.length === 0) {
                setActiveTab(undefined);
            }
        }, [sqls, activeTab]);

        // 列定义
        const columnDefs: ColDef[] = useMemo(() => {
            try {
                if (!activeSQL?.result_table_schema) return [];
                const parsed: TableSchema = JSON.parse(activeSQL.result_table_schema);
                
                const baseFields = parsed.fields.filter(f => !f.name.startsWith("query_task_execution_"));
                const displayNameCount = baseFields.reduce<Record<string, number>>((acc, field) => {
                    const displayName = normalizeDisplayFieldName(field.name);
                    acc[displayName] = (acc[displayName] || 0) + 1;
                    return acc;
                }, {});
                
                const sourceCol: ColDef = {
                    headerName: "来源",
                    // 来源列是实例名与库名的拼接，服务端只能按库名过滤和排序，这里显式指定列 ID 以便映射
                    colId: "source",
                    pinned: 'left',
                    lockPinned: true,
                    cellClass: 'lock-pinned',
                    valueGetter: (params) => {
                        const instance = params.data.query_task_execution_instance_name || '-';
                        const db = params.data.query_task_execution_database_name || '-';
                        return `${instance} / ${db}`;
                    },
                    width: 200,
                    sortable: true,
                    filter: true,
                    resizable: true,
                };

                const dataCols: ColDef[] = baseFields.map(f => ({
                    headerName: displayNameCount[normalizeDisplayFieldName(f.name)] > 1 ? f.name : normalizeDisplayFieldName(f.name),
                    field: f.name,
                    sortable: true,
                    filter: true,
                    resizable: true,
                    suppressMovable: true,
                }));

                return [sourceCol, ...dataCols];
            } catch {
                return [];
            }
        }, [activeSQL]);

        return (
            <>
                <Card
                    style={{ marginBottom: 16 }}
                    styles={{ body: { padding: '12px 24px' } }}
                >
                    {sqls.length > 0 ? (
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
                            <Tabs
                                activeKey={activeTab}
                                onChange={setActiveTab}
                                style={{ flex: 1, marginBottom: -16 }}
                                items={sqls.map((sql) => ({
                                    key: String(sql.id),
                                    label: `SQL #${sql.sql_order}`,
                                }))}
                            />
                            {activeSQL && (
                                <Space size={16} style={{ marginLeft: 16 }}>
                                    <Text type="secondary">
                                        共 <Text strong>{total}</Text> 条记录
                                    </Text>
                                    <Space size={8}>
                                        <Tooltip title={isSqlExpanded ? "隐藏 SQL" : "查看 SQL"}>
                                            <Button
                                                type="text"
                                                icon={isSqlExpanded ? <EyeInvisibleOutlined /> : <EyeOutlined />}
                                                onClick={() => setIsSqlExpanded(!isSqlExpanded)}
                                            />
                                        </Tooltip>
                                        <Tooltip title="全屏查看表格">
                                            <Button
                                                type="text"
                                                icon={<FullscreenOutlined />}
                                                onClick={toggleFullScreen}
                                            />
                                        </Tooltip>
                                        <Tooltip title="重置筛选和排序">
                                            <Button
                                                type="text"
                                                icon={<FilterOutlined />}
                                                onClick={resetFilters}
                                            />
                                        </Tooltip>
                                        <Tooltip title="导出结果（含当前筛选与排序）">
                                            <Button
                                                type="text"
                                                icon={<DownloadOutlined />}
                                                loading={exporting}
                                                onClick={handleExport}
                                            />
                                        </Tooltip>
                                    </Space>
                                </Space>
                            )}
                        </div>
                    ) : null}

                    {activeSQL ? (
                        <div style={{ marginTop: 8 }}>
                            {isSqlExpanded && (
                                <div style={{ 
                                    marginBottom: 16,
                                    border: "1px solid #eef0f3",
                                    borderRadius: 8,
                                    overflow: 'hidden'
                                }}>
                                    <div style={{ 
                                        padding: '8px 16px', 
                                        background: '#f7f8fa', 
                                        borderBottom: '1px solid #eef0f3',
                                        display: 'flex',
                                        alignItems: 'center',
                                        justifyContent: 'space-between'
                                    }}>
                                        <Space>
                                            <CodeOutlined style={{ color: '#6d7681' }} />
                                            <Text strong style={{ fontSize: 13 }}>SQL 内容</Text>
                                        </Space>
                                    </div>
                                    <Editor
                                        height={200}
                                        language="sql"
                                        value={activeSQL.sql_content}
                                        options={{
                                            readOnly: true,
                                            minimap: { enabled: false },
                                            scrollBeyondLastLine: false,
                                            fontSize: 13,
                                            lineNumbers: 'on',
                                            folding: true,
                                            automaticLayout: true,
                                            wordWrap: 'on',
                                            lineHeight: 20,
                                            padding: { top: 8, bottom: 8 }
                                        }}
                                    />
                                </div>
                            )}

                            <div 
                                ref={gridContainerRef}
                                style={{ 
                                    height: isFullScreen ? '100vh' : (isSqlExpanded ? 500 : 650), 
                                    width: '100%', 
                                    border: isFullScreen ? 'none' : '1px solid #eef0f3', 
                                    borderRadius: isFullScreen ? 0 : 8, 
                                    overflow: 'hidden',
                                    transition: 'height 0.3s ease',
                                    background: '#fff',
                                    position: 'relative'
                                }}
                            >
                                {isFullScreen && (
                                    <div style={{ 
                                        position: 'absolute', 
                                        right: 16, 
                                        top: 10, 
                                        zIndex: 1000,
                                        display: 'flex',
                                        gap: 8
                                    }}>
                                        <Button 
                                            icon={<FilterOutlined />} 
                                            onClick={resetFilters}
                                            size="small"
                                        >
                                            重置筛选
                                        </Button>
                                        <Button 
                                            icon={<FullscreenExitOutlined />} 
                                            onClick={toggleFullScreen}
                                            size="small"
                                        >
                                            退出全屏
                                        </Button>
                                    </div>
                                )}
                                <Spin spinning={loading}>
                                    <div className="ag-theme-alpine" style={{ height: isFullScreen ? 'calc(100vh - 56px)' : (isSqlExpanded ? 460 : 610), width: '100%' }}>
                                        <AgGridReact
                                            ref={gridRef}
                                            rowData={rowData}
                                            columnDefs={columnDefs}
                                            localeText={AG_GRID_LOCALE_CN}
                                            // 筛选和排序全部交给后端，表格只负责收集条件
                                            onFilterChanged={() => {
                                                filterStateRef.current.filterModel = gridRef.current?.api.getFilterModel() || {};
                                                loadData(1);
                                            }}
                                            onSortChanged={() => {
                                                // AG Grid v33+ 移除了 getSortModel，改从列状态里取排序
                                                const sorted = gridRef.current?.api.getColumnState().filter((c) => c.sort);
                                                filterStateRef.current.sortModel = sorted || [];
                                                loadData(1);
                                            }}
                                            onFirstDataRendered={autoSizeDataColumns}
                                            enableCellTextSelection={true}
                                            ensureDomOrder={true}
                                            domLayout='normal'
                                            defaultColDef={{
                                                sortable: true,
                                                filter: true,
                                                resizable: true,
                                                flex: 1,
                                                minWidth: 100,
                                            }}
                                        />
                                    </div>
                                </Spin>
                            </div>

                            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 12 }}>
                                <Pagination
                                    current={currentPage}
                                    pageSize={paginationPageSize}
                                    total={total}
                                    size="small"
                                    showSizeChanger
                                    pageSizeOptions={['50', '100', '500', '1000']}
                                    showTotal={(t) => `共 ${t} 条`}
                                    onChange={(page, size) => {
                                        setPaginationPageSize(size);
                                        loadData(size === paginationPageSize ? page : 1, size);
                                    }}
                                />
                            </div>
                        </div>
                    ) : (
                        <div style={{ padding: "60px 0" }}>
                            <Empty description="暂无 SQL 执行结果" />
                        </div>
                    )}
                </Card>
            </>
        );
    }
);

export default QueryResultsPanel;
