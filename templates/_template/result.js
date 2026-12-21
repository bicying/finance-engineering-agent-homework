window.FINANCE_CASE_RESULT = {
  id: 's1',
  case: {
    title: '请填写案例名称',
    industry: '请填写行业',
    period: '请填写研究期间'
  },
  module: {
    tabLabel: '本模块简短名称',
    summary: '说明本模块结论和适用边界。',
    features: ['请填写分析重点']
  },
  sections: [
    {
      id: 'summary',
      title: '模块摘要',
      description: '简述本栏目覆盖范围。',
      blocks: [
        { type: 'text', title: '主要发现', content: '请替换为有来源支撑的分析结果。' },
        { type: 'chart', title: '情景对比', description: '展示组员计算的不同情景结果。', items: [{ label: '承压', value: 80 }, { label: '基准', value: 100 }, { label: '乐观', value: 115 }] },
        { type: 'scenario', title: '交互式假设面板（可选）', description: '仅当模型可用明确敏感度系数表示时使用。', parameters: [{ id: 'growth', label: '增速假设', min: -10, max: 20, step: 1, baseline: 5, unit: '%' }], presets: [{ name: '承压', values: { growth: -5 } }, { name: '基准', values: { growth: 5 } }, { name: '乐观', values: { growth: 15 } }], outputs: [{ label: '结果指标', base: 100, effects: { growth: 1 }, unit: '', decimals: 1 }], caveat: '填写敏感度系数依据。复杂或非线性模型请直接展示预先计算的各情景结果。' },
        { type: 'note', title: '资料缺口', content: '请列出未取得资料、口径限制和需要后续验证的内容。' }
      ]
    },
    {
      id: 'evidence',
      title: '证据与分析',
      blocks: [
        { type: 'table', title: '关键证据', columns: ['指标/事实', '结果', '期间与口径', '来源'], rows: [['请填写', '请填写', '请填写', '请填写']] }
      ]
    }
  ]
};
