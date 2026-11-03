import React from 'react';
import { Card, Tag, Space } from 'antd';
import { DatabaseOutlined, ClusterOutlined } from '@ant-design/icons';

interface TaskDatabase {
    instance_id: number;
    database_name: string;
    instance_name: string;
}

interface TargetDatabasesProps {
    databases: string; // JSON字符串格式的数据库列表
}

/**
 * 目标数据库展示面板，根据实例维度分组汇聚所有目标数据库列表。
 * @param props 组件属性
 */
const TargetDatabases: React.FC<TargetDatabasesProps> = ({ databases }) => {
    /**
     * 解析传入的数据库 JSON 字符串为对象列表。
     */
    const parseDatabases = (): TaskDatabase[] => {
        try {
            return JSON.parse(databases);
        } catch (error) {
            // eslint-disable-next-line no-console
            console.error('解析数据库数据失败:', error);
            return [];
        }
    };

    const databaseList = parseDatabases();

    // 暂无关联数据库时的兜底空状态
    if (databaseList.length === 0) {
        return (
            <Card title="目标数据库">
                <div style={{ textAlign: 'center', padding: '20px', color: '#6d7681' }}>
                    暂无目标数据库
                </div>
            </Card>
        );
    }

    // 按实例名称进行分组合并
    const groupedDatabases = databaseList.reduce((acc, db) => {
        // 分组未初始化时先置空数组
        if (!acc[db.instance_name]) {
            acc[db.instance_name] = [];
        }
        acc[db.instance_name].push(db.database_name);
        return acc;
    }, {} as Record<string, string[]>);

    return (
        <Card 
            title={
                <Space>
                    <span>目标数据库</span>
                    <span style={{ fontSize: '12px', color: '#6d7681', fontWeight: 'normal' }}>
                        (共 {Object.keys(groupedDatabases).length} 个实例，{databaseList.length} 个数据库)
                    </span>
                </Space>
            } 
            size="small" 
            style={{ height: '100%' }}
            styles={{ body: { padding: '12px', maxHeight: '185px', overflowY: 'auto' } }}
        >
            <Space direction="vertical" size={12} style={{ width: '100%' }}>
                {Object.entries(groupedDatabases).map(([instanceName, dbs]) => (
                    <div key={instanceName} style={{ display: 'flex', alignItems: 'flex-start' }}>
                        <div style={{ 
                            width: '120px', 
                            flexShrink: 0, 
                            display: 'flex', 
                            alignItems: 'center',
                            color: '#262d34',
                            fontWeight: 500,
                            fontSize: '13px',
                            paddingTop: '2px'
                        }}>
                            <ClusterOutlined style={{ marginRight: '6px', color: '#2f6feb' }} />
                            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={instanceName}>
                                {instanceName}
                            </span>
                        </div>
                        <div style={{ flex: 1, display: 'flex', flexWrap: 'wrap', gap: '4px' }}>
                            {dbs.map(dbName => (
                                <Tag key={dbName} title={dbName} style={{ margin: 0, border: '1px solid #e3e6ea', background: '#f7f8fa', color: '#3b434c' }}>
                                    <DatabaseOutlined style={{ marginRight: '4px', color: '#9aa2ad' }} />
                                    {dbName}
                                </Tag>
                            ))}
                        </div>
                    </div>
                ))}
            </Space>
        </Card>
    );
};

export default TargetDatabases; 