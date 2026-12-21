# 模板字段约定

## 目录

```text
sN/
  manifest.json
  required-info.md
  skill.md
  result.js
  materials/
    README.md
    (本模块补充资料)
```

其中 N 是 1–5 的模块编号。文件夹名、`manifest.json.id` 和 `result.js` 中 `window.FINANCE_CASE_RESULT.id` 必须一致。网页只加载已提交的 s1–s5 模块，不生成虚拟模块。`_template/` 是不可识别为模块的空白样板。每个模块均应带 `materials/`，放置本模块引用的资料或资料索引；网页不会直接展示该目录。

## manifest.json

```json
{
  "id": "s2",
  "title": "模块标题",
  "owner": "组员姓名",
  "version": "1.0.0",
  "description": "模块范围",
  "dependsOn": [{ "module": "s1", "note": "需要的上游内容" }],
  "feedsTo": [{ "module": "s3", "note": "提供给下游的结果" }]
}
```

`id`、`title` 必填；`description` 简述模块职责。`dependsOn` 表示本模块的上游输入，`feedsTo` 表示可供下游复用的输出；每项可写模块编号字符串或 `{module, note}` 对象。没有关系时写空数组。未提交的目标只会显示待提交提示，不会成为可切换模块。

## result.js

```js
window.FINANCE_CASE_RESULT = {
  id: 's2',
  case: { title: '案例名称', industry: '行业', period: '研究期间' },
  sections: [{
    id: 'overview',
    title: '栏目名称',
    description: '可选说明',
    blocks: [
      { type: 'text', title: '文本标题', content: '内容' },
      { type: 'metrics', title: '指标', items: [{ label: '名称', value: '数值', detail: '单位与期间' }] },
      { type: 'table', title: '表格', columns: ['列一', '列二'], rows: [['值一', '值二']] },
      { type: 'note', title: '口径/限制', content: '内容' },
      { type: 'chart', title: '情景对比', items: [{ label: '承压', value: 80 }, { label: '基准', value: 100 }] },
      { type: 'scenario', title: '交互假设', parameters: [{ id: 'growth', label: '增速', min: -10, max: 20, step: 1, baseline: 5, unit: '%' }], presets: [{ name: '承压', values: { growth: -5 } }, { name: '基准', values: { growth: 5 } }], outputs: [{ label: '收入指数', base: 100, effects: { growth: 1.2 }, unit: '', decimals: 1 }], caveat: '说明敏感度系数依据和模型限制。' }
    ]
  }]
};
```

主页面支持 `text`、`metrics`、`table`、`note`、`chart`、`scenario`、`alm` 与 `pricing` 内容块。`alm` 用于 S1 这类含多组联动参数的资产负债管理面板，需按 `templates/s1/result.js` 的 `components`、`data` 结构提供数据，由网页内置 `alm.js` 渲染；`pricing` 是 S3 专用面板，交付模板依赖已有 S3 定价引擎。每个栏目唯一 `id`，栏目展示编号按数组顺序自动生成为 `S2.01` 等。只输出上述数据赋值，不要写 HTML、函数、DOM 操作、网络请求或额外逻辑。不要在展示用字段中放 HTML。主页面会执行结果文件；仅导入可信组员提供的模板。

资料来源请用清楚的文字描述放入结论或表格字段（例如“2024 年年报，合并利润表，p. 82”）。数值必须附单位、时间、计算口径；预测值标注假设。数据缺口、限制和后续待验证事项用 `note` 块明确呈现。

## 动态情景展示

双击 `index.html` 可直接查看内置 S1；点“导入模板”并选择包含模块文件夹的目录即可加载组员模板。纯 HTML 模式下浏览器不允许自动扫描本地磁盘；也可使用 `启动工作台.bat` 自动扫描 `templates/`。

`chart.items` 用于展示 Skill 已计算好的情景结果，不会自行推导结果。`scenario` 提供交互控件：参数需声明 `min/max/step/baseline/unit`；预设列出参数取值；输出声明基准 `base` 和敏感度系数 `effects`。页面依照 `base + Σ((当前值 - 基准值) × 系数)` 更新显示。

仅当变量影响可由可信、可解释的局部系数表示时才使用 `scenario`。非线性关系、阈值、多阶段联动预测或离散决策模型，应由 Skill 针对每组假设预先计算，再用图表、指标、表格组合展示。无论哪种方式，都要标注单位、基准、期间、系数来源、情景定义和局限；不要把演示滑块数值当成真实预测。
