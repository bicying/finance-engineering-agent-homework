const folderInput = document.querySelector('#folder-input');
const fileInput = document.querySelector('#file-input');
const source = document.querySelector('#result-input');
const validation = document.querySelector('#validation');
const preview = document.querySelector('#preview');
let files = new Map();
let manifest = null;
let manifestError = null;
let manifestLoad = Promise.resolve();

function acceptFiles(list) {
  files = new Map([...list].map((file) => [(file.webkitRelativePath || file.name).toLowerCase(), file]));
  const required = ['manifest.json', 'required-info.md', 'skill.md', 'result.js'];
  const missing = required.filter((name) => ![...files.keys()].some((path) => path.endsWith(name)));
  const resultFile = [...list].find((file) => file.name.toLowerCase() === 'result.js');
  const manifestFile = [...list].find((file) => file.name.toLowerCase() === 'manifest.json');
  if (resultFile) resultFile.text().then((text) => { source.value = text; });
  manifest = null;
  manifestError = null;
  manifestLoad = manifestFile ? manifestFile.text().then((text) => { try { manifest = JSON.parse(text); } catch (error) { manifestError = error.message; } }) : Promise.resolve();
  validation.textContent = missing.length ? `缺少文件：${missing.join(', ')}\n请确认提交了完整的模板目录。` : `文件检查通过：${required.join(', ')}\n检测补充材料目录：${[...files.keys()].some((path) => path.includes('materials/')) ? '有' : '未发现'}\n点击“校验并预览”检查结果结构和模块交接关系。`;
  validation.className = `validation ${missing.length ? 'bad' : 'ok'}`;
}
folderInput.addEventListener('change', () => acceptFiles(folderInput.files));
fileInput.addEventListener('change', () => acceptFiles(fileInput.files));

document.querySelector('#validate-button').addEventListener('click', async () => {
  preview.replaceChildren();
  validation.className = 'validation';
  try {
    await manifestLoad;
    if (manifestError) throw new Error(`manifest.json 格式错误：${manifestError}`);
    const result = await loadResultScript(source.value);
    validate(result);
    validation.textContent = `通過：${result.id.toUpperCase()} 模板；${result.sections.length} 個栏目；所有内容块结构有效。`;
    validation.className = 'validation ok';
    preview.innerHTML = `<h2>预览 · ${result.id.toUpperCase()}</h2><p>交互块：${result.sections.flatMap((section) => section.blocks).filter((block) => block.type === 'scenario').length} 个情景面板；图表：${result.sections.flatMap((section) => section.blocks).filter((block) => block.type === 'chart').length} 个。</p>${result.sections.map((section) => `<p><strong>${escapeHtml(section.id)}　${escapeHtml(section.title)}</strong>　${section.blocks.map((block) => escapeHtml(block.type)).join(' / ')}</p>`).join('')}`;
  } catch (error) {
    validation.textContent = `未通过：${error.message}`;
    validation.className = 'validation bad';
  }
});

function validate(result) {
    if (!result || !['s1','s2','s3','s4','s5'].includes(result.id)) throw new Error('result.js 必须设置 window.FINANCE_CASE_RESULT，且 id 为 s1–s5');
  if (manifest && !['s1','s2','s3','s4','s5'].includes(manifest.id)) throw new Error('manifest.id 必须是 s1–s5');
  if (manifest && manifest.id !== result.id) throw new Error(`manifest.id (${manifest.id}) 与 result.js id (${result.id}) 不一致`);
  if (manifest) for (const relation of [...(manifest.dependsOn || []), ...(manifest.feedsTo || [])]) {
    const target = typeof relation === 'string' ? relation : relation.module;
    if (!['s1','s2','s3','s4','s5'].includes(target)) throw new Error(`模块交接关系中的编号无效：${target}`);
  }
  if (!result.case || !result.case.title) throw new Error('case.title 必填');
  if (!Array.isArray(result.sections) || result.sections.length === 0) throw new Error('sections 必须是非空数组');
  const sectionIds = new Set();
  result.sections.forEach((section) => {
    if (!section.id || !section.title || !Array.isArray(section.blocks)) throw new Error('每个栏目需含 id、title、blocks');
    if (sectionIds.has(section.id)) throw new Error(`栏目 id 重复：${section.id}`);
    sectionIds.add(section.id);
    section.blocks.forEach((block) => {
      if (!['text','metrics','table','note','chart','scenario','alm','pricing'].includes(block.type)) throw new Error(`未知内容类型：${block.type}`);
      if (block.type === 'pricing' && (result.id !== 's3' || !['options', 'swaps', 'curve'].includes(block.panel) ||
          !Array.isArray(result.inputs?.nodes) || !Array.isArray(result.inputs?.history))) throw new Error('S3 定价面板缺少有效配置');
      if (block.type === 'alm' && (!Array.isArray(block.components) || !block.data?.common)) throw new Error('ALM 块缺少 components 或 data.common');
      if (block.type === 'text' && typeof block.content !== 'string') throw new Error('text 块缺少字符串 content');
      if (block.type === 'metrics' && !Array.isArray(block.items)) throw new Error('metrics 块缺少 items 数组');
      if (block.type === 'table' && (!Array.isArray(block.columns) || !Array.isArray(block.rows))) throw new Error('table 块需含 columns 和 rows');
      if (block.type === 'chart' && !Array.isArray(block.items)) throw new Error('chart 块缺少 items 数组');
      if (block.type === 'scenario') {
        if (!Array.isArray(block.parameters) || !block.parameters.length || !Array.isArray(block.outputs) || !block.outputs.length) throw new Error('scenario 块需含 parameters 和 outputs');
        const ids = new Set(block.parameters.map((param) => param.id));
        if (ids.size !== block.parameters.length || block.parameters.some((param) => !param.id || !Number.isFinite(Number(param.min)) || !Number.isFinite(Number(param.max)) || Number(param.min) > Number(param.baseline) || Number(param.max) < Number(param.baseline))) throw new Error('scenario 参数 id 需唯一，且 min ≤ baseline ≤ max');
        for (const preset of block.presets || []) for (const [id, value] of Object.entries(preset.values || {})) if (!ids.has(id) || !Number.isFinite(Number(value))) throw new Error(`情景预设 ${preset.name} 含无效参数 ${id}`);
        for (const metric of block.outputs) for (const id of Object.keys(metric.effects || {})) if (!ids.has(id)) throw new Error(`输出指标 ${metric.label} 引用了未知参数 ${id}`);
      }
    });
  });
}
function escapeHtml(value) { return String(value ?? '').replace(/[&<>"']/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }

function loadResultScript(source) {
  return new Promise((resolve, reject) => {
    window.FINANCE_CASE_RESULT = null;
    const url = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }));
    const script = document.createElement('script');
    script.src = url;
    script.onload = () => { URL.revokeObjectURL(url); resolve(window.FINANCE_CASE_RESULT); };
    script.onerror = () => { URL.revokeObjectURL(url); reject(new Error('result.js 无法载入')); };
    document.head.append(script);
  });
}
