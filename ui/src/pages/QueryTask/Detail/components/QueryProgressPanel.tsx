import React from 'react';
import { Card, Collapse, Space, Spin, Tooltip } from 'antd';
import { CheckCircleOutlined, ClockCircleOutlined, CloseCircleOutlined, LoadingOutlined } from '@ant-design/icons';

interface QueryProgressPanelProps {
    task: any;
    sqlExecutions: any[];
    loadingExecutions: boolean;
    statusColor: (status: number) => string;
    statusText: (status: number) => string;
}

const QueryProgressPanel: React.FC<QueryProgressPanelProps> = ({
    task,
    sqlExecutions,
    loadingExecutions,
    statusColor,
    statusText,
}) => {
    // 状态图标映射
    const statusIcon = (status: number) => {
        switch (status) {
            case 2: return <span style={{ color: '#10b981', fontSize: 16 }}>️<CheckCircleOutlined /></span>; // 已完成
            case 3: return <span style={{ color: '#ef4444', fontSize: 16 }}>️<CloseCircleOutlined /></span>; // 失败
            case 1: return <span style={{ color: '#2f6feb', fontSize: 16 }}>️<LoadingOutlined spin /></span>; // 执行中
            case 0: return <span style={{ color: '#9aa2ad', fontSize: 16 }}>️<ClockCircleOutlined /></span>; // 待执行
            default: return null;
        }
    };

    return (
        <div>
            {/* 执行统计卡片 */}
            {/* 复用原有 ExecutionStats 组件 */}
            {/* 这里直接在 index.tsx 里渲染 ExecutionStats，不在此组件内处理 */}
            <Card title="进度详情" style={{ marginBottom: 16 }}>
                {loadingExecutions ? (
                    <div style={{ textAlign: 'center', padding: '40px', color: '#6d7681' }}>
                        <Spin />
                    </div>
                ) : sqlExecutions.length === 0 ? (
                    <div style={{ textAlign: 'center', padding: '40px', color: '#6d7681' }}>
                        暂无进度数据
                    </div>
                ) : (
                    <Collapse
                        defaultActiveKey={sqlExecutions.map(sql => String(sql.id))}
                        ghost
                        style={{ background: 'transparent' }}
                        items={sqlExecutions.map((sql) => ({
                            key: sql.id,
                            label: (
                                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                                    <Space>
                                        <span style={{ color: '#2f6feb', fontSize: 16, display: 'inline-flex', alignItems: 'center' }}>⚡</span>
                                        <span style={{ fontWeight: '500' }}>SQL #{sql.sql_order}</span>
                                    </Space>
                                    <Space size="small">
                                        <span style={{ fontSize: '12px', color: '#4f5862' }}>
                                            共 {sql.executions.length} 个数据库
                                        </span>
                                        <span style={{ fontSize: '12px', color: '#10b981' }}>
                                            已完成: {sql.executions.filter((e: any) => e.status === 2).length}
                                        </span>
                                        <span style={{ fontSize: '12px', color: '#ef4444' }}>
                                            失败: {sql.executions.filter((e: any) => e.status === 3).length}
                                        </span>
                                    </Space>
                                </div>
                            ),
                            style: {
                                marginBottom: '8px',
                                border: '1px solid #eef0f3',
                                borderRadius: '8px',
                                background: '#fff'
                            },
                            children: (
                                <>
                                    <div style={{ marginBottom: '10px' }}>
                                        <div style={{
                                            fontSize: '12px',
                                            color: '#4f5862',
                                            marginBottom: '6px',
                                            fontWeight: '500'
                                        }}>
                                            SQL内容:
                                        </div>
                                        <div style={{
                                            background: '#f7f8fa',
                                            border: '1px solid #eef0f3',
                                            borderRadius: '4px',
                                            padding: '8px',
                                            fontFamily: 'Monaco, Menlo, "Ubuntu Mono", monospace',
                                            fontSize: '13px',
                                            lineHeight: '1.5',
                                            whiteSpace: 'pre-wrap',
                                            wordBreak: 'break-word',
                                            maxHeight: '120px',
                                            overflow: 'auto',
                                            marginBottom: '8px'
                                        }}>
                                            {sql.sql_content}
                                        </div>
                                    </div>
                                    <div style={{
                                        display: 'grid',
                                        gridTemplateColumns: 'repeat(auto-fill, minmax(120px, 1fr))',
                                        gap: '8px',
                                    }}>
                                        {sql.executions.map((exec: any) => {
                                            const cardContent = (
                                                <div
                                                    key={exec.id}
                                                    style={{
                                                        background: exec.status === 3 ? '#fef2f2' : exec.status === 2 ? '#ecfdf5' : '#fff',
                                                        border: `1px solid ${statusColor(exec.status)}`,
                                                        borderRadius: '8px',
                                                        boxShadow: '0 1px 4px rgba(0,0,0,0.04)',
                                                        padding: '12px',
                                                        fontSize: '11px',
                                                        display: 'flex',
                                                        flexDirection: 'column',
                                                        justifyContent: 'center',
                                                        alignItems: 'flex-start',
                                                        position: 'relative',
                                                    }}
                                                >
                                                    <div style={{ position: 'absolute', bottom: 0, right: 4, zIndex: 1 }}>
                                                        {statusIcon(exec.status)}
                                                    </div>
                                                    <div style={{ fontWeight: 500, fontSize: '12px', marginBottom: 2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', width: '100%' }}>{exec.database_name}</div>
                                                    <div style={{ fontSize: 10, color: '#6d7681', marginBottom: 2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', width: '100%' }}>{exec.instance_name || '-'}</div>
                                                </div>
                                            );
                                            if (exec.status === 3 && exec.error_message) {
                                                return (
                                                    <Tooltip title={exec.error_message} placement="top" key={exec.id}>
                                                        {cardContent}
                                                    </Tooltip>
                                                );
                                            }
                                            return cardContent;
                                        })}
                                    </div>
                                </>
                            )
                        }))}
                    />
                )}
            </Card>
        </div>
    );
};

export default QueryProgressPanel; 