// 系统配置弹窗与请求错误的英文词条，通用短词（取消、保存、重试）复用 common.ts
export const settings: Record<string, string> = {
  系统配置: 'System settings',
  配置读取失败: 'Failed to load settings',
  配置已保存: 'Settings saved',
  '保存失败，请稍后重试': 'Failed to save, please try again',
  数据库最大连接数: 'Max DB connections',
  查询并发数量: 'Query concurrency',
  '查询超时时间（秒）': 'Query timeout (s)',
  '自动同步间隔（分钟，0 关闭）': 'Auto sync interval (min, 0 to disable)',
  请输入正整数: 'Enter a positive integer',
  '取值范围为 {min}-99999': 'Range is {min}-99999',
  请求失败: 'Request failed',
}
