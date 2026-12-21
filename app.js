const bundledResults = (window.BUNDLED_RESULTS || []).filter(Boolean).map(makeEntry);
const state = { templates: [], selectedId: 'workbench', selectedSection: null, expandedTab: null };
const $ = (selector) => document.querySelector(selector);

function hasS3Pricing(panel) {
  return state.templates.some((entry) => entry.id === 's3' && entry.result?.sections.some((section) => section.id === panel));
}

function openS3Pricing(panel, values, source) {
  if (!hasS3Pricing(panel)) return;
  if(values)activity.record('带入 S3 定价', (source?.label||'')+' · 本金 '+values.notional+' · '+(values.strike!=null?'行权 '+values.strike+'%':'固定利率 '+values.fixedRate+'%'),'S2.01');
  state.selectedId = 's3';
  state.expandedTab = 's3';
  state.selectedSection = panel;
  if (values) state.pricingTransfer = { values, source };
  else delete state.pricingTransfer;
  render();
  window.scrollTo(0, 0);
  $('#main-content').focus({ preventScroll: true });
}

async function loadTemplates() {
  const status = $('#template-count');
  if (location.protocol === 'file:') {
    state.templates = mergeTemplates(bundledResults);
    if (state.selectedId !== 'workbench' && !state.templates.some(item=>item.id===state.selectedId)) state.selectedId='workbench';
    render();
    status.innerHTML = `<i></i>${state.templates.length} 个模块就绪`;
    $('#build-time').textContent = '本地文件';
    return;
  }
  status.innerHTML = '<i></i>正在读取模板';
  try {
    const response = await fetch(`/api/templates?t=${Date.now()}`, { cache: 'no-store' });
    if (!response.ok) throw new Error(`模板索引请求失败 (${response.status})`);
    const index = await response.json();
    const loaded = [];
    for (const entry of index.templates) {
      try {
        const resultResponse = await fetch(`${entry.result}?v=${encodeURIComponent(entry.updated)}`, { cache: 'no-store' });
        if (!resultResponse.ok) throw new Error(`结果文件读取失败 (${resultResponse.status})`);
        const result = await loadResultScript(await resultResponse.text());
        validateTemplate(entry, result);
        loaded.push({ ...entry, result });
      } catch (error) {
        loaded.push({ ...entry, error: error.message });
      }
    }
    state.templates = mergeTemplates(loaded);
    if (state.selectedId !== 'workbench' && !state.templates.some(item=>item.id===state.selectedId)) state.selectedId='workbench';
    render();
    const broken = state.templates.filter((item) => item.error).length;
    status.innerHTML = `<i></i>${state.templates.length} 个模块${broken ? ` · ${broken} 个需检查` : '已就绪'}`;
    $('#build-time').textContent = new Date(index.builtAt).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' });
  } catch (error) {
    state.templates = mergeTemplates(bundledResults);
    render();
    status.innerHTML = `<i style="background:#b6454d"></i>读取失败`;
    if(state.selectedId==='workbench')return;
    $('#main-content').innerHTML = `<div class="empty-state"><div class="empty-ico">!</div><h2>无法读取模板索引</h2><p>${escapeHtml(error.message)}。内置 S1 样例仍可查看。</p></div>`;
  }
}

function makeEntry(result) {
  return { id: result.id, title: result.case?.title || result.id.toUpperCase(), description: result.description || '', dependsOn: result.dependsOn || [], feedsTo: result.feedsTo || [], result };
}

function mergeTemplates(...groups) {
  const merged = new Map();
  for (const item of groups.flat()) if (item?.id) merged.set(item.id, item);
  return [...merged.values()].sort((a, b) => a.id.localeCompare(b.id));
}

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

function validateTemplate(entry, result) {
  if (!result || typeof result !== 'object' || Array.isArray(result)) throw new Error('result.js 必须设置 window.FINANCE_CASE_RESULT 对象');
  if (result.id !== entry.id) throw new Error(`结果编号 ${result.id ?? '(缺失)'} 与目录编号 ${entry.id} 不一致`);
  if (!Array.isArray(result.sections)) throw new Error('缺少 sections 栏目数组');
  for (const section of result.sections) {
    if (!section.id || !section.title || !Array.isArray(section.blocks)) throw new Error('栏目需包含 id、title、blocks');
    for (const block of section.blocks) {
      if (!['text', 'metrics', 'table', 'note', 'scenario', 'chart', 'alm', 'pricing', 'risk', 'evaluation'].includes(block.type)) throw new Error(`不支持的内容类型：${block.type}`);
      if (block.type === 'pricing' && (entry.id !== 's3' || !window.S3Pricing?.panels.includes(block.panel) ||
          !Array.isArray(result.inputs?.nodes) || !Array.isArray(result.inputs?.history))) throw new Error('S3 定价面板缺少有效配置');
    }
  }
}

const visits=new Map();
function openBoardStep(id,section,anchor){
  state.selectedId=state.expandedTab=id;
  state.selectedSection=section;
  render();
  window.scrollTo(0,0);
  if(anchor) $('#section-nav [aria-controls="'+anchor+'"]')?.click();
}
const lastResults=new Map();
function rememberBoardResult(){
  const panel=$('#main-content [data-board-result]');
  if(!panel)return;
  const key=panel.dataset.boardResult;
  const metric=(key==='swaps' && [...panel.querySelectorAll('.pricing-metric')].find(m=>m.textContent.includes('净现值'))) || panel.querySelector('.pricing-metric');
  let text='';
  if(metric){
    text=[metric.querySelector('span')?.textContent,metric.querySelector('strong')?.textContent].join(' · ');
    text+='（'+S3Pricing.settings().shock+' bp）';
  }else if(key==='sensitivity'){
    text=Array.from(panel.querySelectorAll('table:first-of-type tbody tr')).slice(0,2)
      .map(row=>row.cells[0].textContent+' '+row.cells[2].textContent).join(' · ');
    if(text)text='每 +1 bp　'+text;
  }else{
    const levels=Array.from(panel.querySelectorAll('.rcards article')).slice(0,3)
      .map((card,i)=>['现金','NII*','EVE'][i]+' '+card.dataset.level);
    if(levels.length){
      const bp=panel.querySelector('[name=bp]')?.defaultValue ?? sharedAlmRates.rate_shock_bp;
      text=(bp!=null?bp+' bp · ':'')+levels.join(' · ');
    }
  }
  if(text)lastResults.set(key,text);
  else lastResults.delete(key);
}
function drawBoardProgress(){
  const box=$('#board-progress');
  if(!box)return;
  const amount=n=>Number.isFinite(n)?n.toFixed(4):'待核';
  const f=S2Pricing.funding(), pricing=S3Pricing.settings();
  const portfolio=k=>S2Pricing.portfolio(k)?.contracts||[];
  const options=portfolio('option-future'),swaps=portfolio('swap-future');
  const frequency=t=>t.frequency==='monthly'||t.instrument?.endsWith('M')?'月付':'季付';
  const terms=items=>items.map(t=>frequency(t)+' '+(t.instrument?
    (t.instrument.startsWith('cap')?'Cap ':'Floor ')+t.strike+'%':
    (t.side>0?'收浮付固 ':'收固付浮 ')+Number(t.fixedRate.toFixed(6))+'%')+' · 本金 '+amount(t.notional)).join(' / ');
  const row=(label,value,key)=>'<button data-step="'+key+'"><span>'+escapeHtml(label)+'</span><strong>'+escapeHtml(value||'未选择')+'</strong><i>›</i></button>';
  const group=(title,rows)=>'<div><h3>'+title+'</h3>'+rows.join('')+'</div>';
  const last=k=>lastResults.get(k)||'暂无查看记录';
  const future=(k,items)=>items.length?last(k):'待选 S2 合约';
  const tasks=$('#board-tasks'),review=tasks.querySelector('.eval-tools select');
  const choice=tasks.querySelector('[aria-label="最终选择"]');
  const reviewText=review?review.selectedOptions[0]?.textContent+' · '+tasks.querySelector('[data-count]').textContent:tasks.textContent;
  const decision=choice?((choice.value?choice.selectedOptions[0].textContent:'待选择方案')+' · 待审核 · 理由'+tasks.querySelector('[data-progress]').textContent):tasks.textContent;
  const risk=k=>f?last(k):'待确定 S2 融资安排';
  box.innerHTML='<p>金额单位为十亿美元。S3 定价、未来价值和 S4 结果显示本次使用中最近查看的记录，调整方案后请点击对应项重新测算。</p>'+
    group('S2　融资与对冲选择',[
      row('D0 融资工具',(savedFundingChoices.initial?.name||'未选择')+(f?' · 本金 '+amount(f.principal):''),'s2_funding_1'),
      row('D90 偿债安排',(savedFundingChoices.later?.name||'未选择')+(f?' · 应偿 '+amount(f.due):''),'s2_funding_2'),
      row('期权方案',terms(options),'s2-option-heading'),row('互换方案',terms(swaps),'s2_swap_risk')])+
    group('S3　定价与未来价值',[
      row('D0 零息曲线',(pricing.shock?(pricing.shock>0?'上移 ':'下移 ')+Math.abs(pricing.shock)+' bp':'未平移 · 0 bp')+' · 波动率倍率 '+pricing.volScale+'%','curve'),
      row('期权定价',last('options'),'options'),row('互换定价',last('swaps'),'swaps'),
      row('期权未来价值',future('option-future',options),'option-future'),row('互换未来价值',future('swap-future',swaps),'swap-future')])+
    group('S4　风险扫描与监测预警',[
      row('利率敏感度',risk('sensitivity'),'sensitivity'),row('压力测试',risk('stress'),'stress'),row('监测预警',risk('monitor'),'monitor')])+
    group('S5　复核与决策',[
      row('方案评价',$('#board-eval .eval-tools b')?.textContent||'暂无历史方案','evaluation'),
      row('人工复核',reviewText,'review'),row('人工决策',decision,'decision')]);
  box.querySelectorAll('[data-step]').forEach(b=>b.onclick=()=>{
    const key=b.dataset.step;
    if(key.startsWith('s2'))return openBoardStep('s2','funding',key);
    const entry=state.templates.find(t=>t.result?.sections.some(s=>s.id===key));
    if(entry)openBoardStep(entry.id,key);
  });
}
function fillBoard(){
  const tasks=$('#board-tasks');
  tasks.replaceChildren();
  S5Evaluation.show($('#board-eval'),readPlans,state.templates,{
    tasks,
    detail(hash){
      openBoardStep('s5','evaluation');
      const detail=document.querySelector(hash);
      if(detail){detail.open=true;detail.scrollIntoView({block:'start'})}
    }
  });
  if(!tasks.childElementCount)tasks.textContent='暂无可复核的方案。请先在 S2 保存方案。';
  drawBoardProgress();
}
// 面板工作台 05。只读汇总，不保存方案或写入审核状态。
function renderLedger(root){
  const e=escapeHtml, fmt=n=>Number.isFinite(n)?n.toFixed(4):'待核';
  const pct=n=>Number.isFinite(n)?+(n*100).toFixed(6)+'%':'待核';
  const shift=n=>(n>0?'+':'')+n+' bp';
  const date=t=>t?new Date(t).toLocaleString('zh-CN'):'—';
  const grid=(heads,rows)=>'<div class="table-wrap"><table><thead><tr>'+heads.map(h=>'<th>'+e(h)+'</th>').join('')+'</tr></thead><tbody>'+
    rows.map(row=>'<tr>'+row.map((v,i)=>i?'<td>'+e(v)+'</td>':'<th>'+e(v)+'</th>').join('')+'</tr>').join('')+'</tbody></table></div>';
  const fold=(title,body,open=false)=>'<details'+(open?' open':'')+'><summary>'+e(title)+'</summary>'+body+'</details>';
  const note=t=>'<p>'+e(t)+'</p>';
  const get=id=>state.templates.find(t=>t.id===id)?.result;
  const common=get('s1')?.sections[0].blocks[0].data.common,market=get('s3')?.inputs;
  if(!common||!market){root.textContent='请先载入 S1 和 S3 的案例数据。';return}
  const live=calculateAlm(common,sharedAlmRates);
  const settings=S3Pricing.settings();
  let plans=[],storageError=false;
  try{plans=readPlans()}catch{storageError=true}
  const read=key=>{try{return JSON.parse(localStorage.getItem(key)||'null')}catch{storageError=true;return null}};
  const selected=root.querySelector('select')?.value;
  root.innerHTML='<div class="ledger-tools"><label>查看方案　<select aria-label="共享账簿方案"><option value="">当前选择 · S2</option>'+
    plans.map((p,i)=>'<option value="'+e(p.time)+'">方案 '+(plans.length-i)+' · '+e(p.funding?.label)+' · '+date(p.time)+'</option>').join('')+
    '</select></label><span>只读汇总　·　金额单位为十亿美元</span></div><div class="ledger-body"></div>';
  const select=root.querySelector('select'),body=root.querySelector('.ledger-body');
  if(plans.some(p=>String(p.time)===selected))select.value=selected;
  function draw(){
    const saved=plans.find(p=>String(p.time)===select.value);
    const plan=saved||{cash:live.cash_b,withdrawal:live.d0_withdrawal_b,funding:S2Pricing.funding(),options:S2Pricing.portfolio('option-future'),swaps:S2Pricing.portfolio('swap-future'),owners:savedProtection.option?.tools?.map(t=>t.owner)||[]};
    const f=plan.funding,ops=plan.options?.contracts||[],sw=plan.swaps?.contracts||[];
    const a=saved?calculateAlm(common,{...sharedAlmRates,cash_b:plan.cash,d0_withdrawal_b:plan.withdrawal,l_float_pct:f?.baseRate*100}):live;
    const bp=live.rate_shock_bp,vol=saved?100:settings.volScale;
    const text=s=>String(s??'—').replace(/{{(\w+)}}/g,(_,k)=>a[k]??'待核');
    let base,test,goals=[],error='';
    if(f)try{
      // 历史 JSON 不保存售券函数，使用 S5.01 相同的净价、应计利息和卖券费。
      const funding={...f};
      if(f.sale&&!f.saleNet)funding.saleNet=x=>a.asset_terms[2].amount_b*((99.25-1.5*Math.max(0,x)/200)/100+.02/4)*.9995;
      const context={a,f:funding,inputs:{...market,fixedFirst:a.l_float_pct/100},settings:{volScale:vol},
        options:ops,swaps:sw,cost:plan.options?.openingCash??0};
      base=S4Risk.calculate(context,0);
      test=S4Risk.calculate(context,bp);
      goals=S4Risk.targets(a,base,test);
    }catch{error='合约条款或市场输入不完整，暂无法测算。';base=test=null}
    const low=x=>fmt(x.low.balance)+' · D'+x.low.m*30;
    let html=note(saved?'保存于 '+date(saved.time)+'。沿用历史现金、提款和合约，按当前 S1 冲击与限额、S5 波动率口径重算。结果不代表保存当日的审核结论。':'当前工作方案随 S1、S2 更新。融资与衍生品均为拟采用安排，测算余额不代表实际到账。');
    if(test)html+=grid(['目标','基准 0 bp',shift(bp)+' 情景','目标余量','状态'],[
      ['G1　全年 NII*',fmt(base.nii),fmt(test.nii),fmt(goals[1].v),goals[1].label],
      ['G2　D0 EVE',fmt(base.eve),fmt(test.eve),fmt(goals[2].v),goals[2].label],
      ['G3　最低现金',low(base),low(test),fmt(goals[0].v),goals[0].label]]);
    else html+=note(error||'尚无可测算的完整融资安排。可先查阅基础信息，或在上方选择历史方案。');
    html+='<h3>共享信息账</h3>';
    const terms=(items,asset)=>items.map((t,i)=>[t.item,asset&&i===0?a.cash_b:t.amount_b,text(t.yield_text||t.rate_text),text(t.principal_text)]);
    html+=fold('I01—I02　评价范围与目标 · S1',grid(['编号','评价项目','口径与条件'],[
      ['I01','统一口径','D0—D360，30/360，现金不计息。EVE 计入剩余期限现金流。'],
      ['G1','全年 NII*','同一方案在 '+shift(bp)+' 下较 0 bp 下降不超过 '+a.nii_limit_b+'。计入融资利息、互换净息、期权赔付，扣除期权保费及手续费。融资手续费在现金中单列。'],
      ['G2','经济价值','同一估值日 EVE 下降不超过 '+a.eve_limit_b+'。估值变动不作为当日现金流。'],
      ['G3','支付安全','D0 提款 '+a.d0_withdrawal_b+'，各付款节点可用现金不低于 0。日内到账顺序另行核实。']]),!test);
    html+=fold('I03—I04　原始资产、负债及收付规则 · S1',grid(['业务','余额','利率与付息','本金与使用条件'],[...terms(a.asset_terms,true),...terms(a.funding_terms,false)])+
      note('D0 提款前现金 '+a.cash_b+'，无息存款提款后剩余 '+a.deposit_noninterest_after_b+'。'));
    const quotes=get('s2')?.sections[0].blocks.filter(b=>['s2_funding_1','s2_funding_2'].includes(b.id))||[];
    html+=fold('I05　融资资源与可用条件 · S1 / S2',note('当前 S1 已落实融资 '+live.confirmed_funding_b+'，原始提款缺口 '+fmt(live.gap_b)+'。S2 独立测算，避免重复使用资金。D90 授信与到账条件需单独落实。')+
      quotes.map(b=>note(b.title)+grid(b.columns,b.rows)).join(''));
    html+=fold('I06　市场数据、定价输入与假设 · S3',note('首季定息 '+a.l_float_pct+'%，后三季按基准或 '+shift(bp)+' 测算。当前 S3 曲线平移 '+shift(settings.shock)+'，与本账的检验冲击分开列示。估值波动率倍率 '+vol+'%，存款行为期限采用 S4 基准假设 2 年。')+
      grid(['D0 曲线节点','零息利率','基准贴现因子'],market.nodes.map(([d,r])=>['D'+d,pct(r),Math.exp(S3Pricing.logDiscount(market.nodes,d,0)).toFixed(6)]))+
      fold('期权报价与历史利率',note('S3 标准报价占名义本金的比例，手续费率 '+pct(market.fee)+'。实际方案保费见 I07。')+
        grid(['行权利率','季付 Cap','季付 Floor','月付 Cap'],market.quotes.map(row=>row.map(pct)))+
        grid(['观测日','90 天','180 天','270 天','360 天'],market.history.map(([d,...rates])=>['D'+d,...rates.map(pct)])))+
      fold('S1 待核资料',grid(['核查事项','建议依据'],a.pending.map(t=>[text(t.item),text(t.action)]))));
    let config=note('D0 · '+(savedFundingChoices.initial?.name||'待选')+'　D90 · '+(savedFundingChoices.later?.name||'待选'));
    if(f)try{config=planSummary({...plan,owners:plan.owners||[]})+note('D0 融资手续费 '+fmt(f.principal*f.fee)+'，融资利息 '+fmt(f.interest)+'。期权保费 '+fmt(ops.reduce((s,t)=>s+t.notional*t.quoteRate,0))+'。')}catch{config=note('方案条款待核。')}
    html+=fold('I07　融资及对冲合约 · S2',config,!!f);
    if(test){
      const keys=Object.keys(base.path[1].items);
      const matrix=x=>grid(['收付项目',...x.path.map(r=>'D'+r.m*30)],[
        ['期初现金及本金净额',r=>r.principal],['D0 扣费及保费',r=>r.fees],
        ...keys.map(k=>[k,r=>r.items[k]??0]),['期权赔付',r=>r.option],['互换净额',r=>r.swap],
        ['本期 NII*',r=>r.nii],['当日净流量',r=>r.cash],['日末余额',r=>r.balance]
      ].map(([k,value])=>[k,...x.path.map(r=>fmt(value(r)))]));
      html+=fold('I08　D0—D360 收付款日历 · S4',note('正数流入，负数流出。D0 含期初现金，D90 按净到账列示。NII* 和日末余额为汇总行。'+(f.sale?'售券净款已含应计息，短期证券利息不重复计入现金。':''))+
        fold('基准 0 bp',matrix(base),true)+fold('检验情景 '+shift(bp),matrix(test)));
      html+=fold('I09　测算底表与经济价值分项 · S4',grid(['项目','基准 0 bp',shift(bp),'变动'],[
        ['全年 NII*',base.nii,test.nii],['最低现金',base.low.balance,test.low.balance],['D360 现金',base.path[12].balance,test.path[12].balance],
        ...Object.keys(base.parts).map(k=>[k,base.parts[k],test.parts[k]]),['D0 EVE 合计',base.eve,test.eve]
      ].map(([k,b,t])=>[k,fmt(b),fmt(t),fmt(t-b)])));
    }else html+=fold('I08—I09　收付款日历与测算底表',note(error||'待确定 D0 与 D90 安排。'));
    const logs=[];
    try{
      const prefix='finance-agent.activity.v1.';
      for(const key of Object.keys(localStorage)){
        if(!key.startsWith(prefix)||key.endsWith('.last'))continue;
        const log=read(key);
        if(log&&['运行压力测试','更新预警参数','保留情景并重选方案'].includes(log.action))logs.push(log);
      }
    }catch{storageError=true}
    logs.sort((a,b)=>b.time-a.time);
    html+=fold('检验与管理参数 · S4',note('本次检验采用 '+shift(bp)+'，对照同一方案 0 bp。以下为本浏览器各方案的提交记录，按时间倒序列示，不叠加到上方测算。')+
      (logs.length?grid(['记录','提交时间','操作','提交内容'],logs.map(r=>['R'+String(r.id).padStart(6,'0'),date(r.time),r.action,r.detail])):note('尚无已保存的压力测试或预警参数调整记录。')));
    const hedge=[ops.length?'期权按行权条件赔付，D0 先支付保费及手续费':'',sw.length?'互换按合同收付利差，结算频率影响期中余额':''].filter(Boolean).join('。');
    const risks=[
      ['R01 · G1','浮贷季收，有息存款月付，短债季付。利率变化影响净息和期中现金。',f?(f.floating?'浮动接续增加浮息支出。':'')+(hedge||'未配置衍生品。'):'待选方案',test?'ΔNII* '+fmt(test.nii-base.nii):'待测算','核对本金、利差、定息及收付周期。'],
      ['R02 · G2','曲线和存款行为期限改变资产负债现值。',f?'合并融资和所选工具估值，保留长期资产期限风险。':'待选方案',test?'ΔEVE '+fmt(test.eve-base.eve):'待测算','曲线变化时重估，核实行为期限。'],
      ['R03 · G3','D0 提款占用现金，回款延迟可能影响偿债。',f?f.label:'待选方案',test?'最低 '+low(test):'待测算','逐日核查现金，D90 和 D360 先核实到账再偿债。'],
      ['J01 · G1 / G3','付息与额外提款共用现金。','联合检验 R01、R03，不另加损失。','上表未加入额外提款','在 S4.03 核查联合压力及资金缺口。']];
    if(ops.length||sw.length)risks.push(['N01 · G1—G3','新增交易对手履约依赖。',hedge,'按正常履约测算','核对定息、结算回执和延付风险，应收款不视为已到账。']);
    html+='<h3>风险分析账</h3>'+grid(['风险与目标','A　原业务风险','B　方案作用','C1　检验','C2　监测与应对'],risks);
    html+=fold('C2　关键节点与责任岗位 · S4.05',grid(['核查时间','责任岗位','触发与应对'],[
      ['D0 提款前','资金管理部 · 资金结算岗','确认融资净到账、扣费与提款顺序。'],
      ['D90 偿付前',f?.sale?'金融市场部 · 证券交易岗':'资金管理部 · 融资经办岗',f?.sale?'核实解押、成交价及交割回款。':'核实授信、提款条件及净到账。'],
      ['定息前或报价变化','风险管理部 · 利率管理岗','核查 NII* 余量、利差与对冲本金。'],
      ['每月或曲线变化','风险管理部 · 利率管理岗','按相同范围重估 EVE，核实行为期限。'],
      ['D360 偿债前','资金管理部 · 贷款管理岗','确认本金回款可在偿债截止前使用。'],
      ['逐日','风险管理部 · 流动性管理岗','发现压力现金缺口时核对到账日，必要时返回 S2。']
    ]));
    const records=saved?read('finance-agent.s5.review.v1.'+saved.time):null;
    const reviews=Object.entries(records||{}).flatMap(([key,r])=>{
      try{const [task,role]=JSON.parse(key);return [[task,role,r.person||'未登记',r.result,r.proof,date(r.time)]]}catch{return []}
    });
    const drafts=[];
    try{
      const prefix='finance-agent.s5.draft.v1.';
      for(const key of Object.keys(localStorage).filter(k=>k.startsWith(prefix))){
        const d=read(key);
        if(!d)continue;
        const index=plans.findIndex(p=>p.time===d.plan?.time);
        drafts.push([key.slice(prefix.length)+' bp',index>=0?'方案 '+(plans.length-index):d.plan?'原方案已移除':'待选',
          (d.officers||[]).map((o,i)=>(i?'理由':'选择')+' · '+[o.role,o.name].filter(Boolean).join(' ')).join(' / '),d.reason||'待填写']);
      }
    }catch{storageError=true}
    html+=fold('人工复核与决策依据 · S5',note(saved?'所选历史方案已登记的复核记录':'选择历史方案后可查看对应的复核记录。')+
      (reviews.length?grid(['事项','责任岗位','人员','结论','依据','时间'],reviews):saved?note('暂无复核记录。'):'')+
      note('全部情景的人工决策草稿，仅供复核，不代表正式授权。')+(drafts.length?grid(['情景','拟选方案','负责人','理由与条件'],drafts):note('暂无决策草稿。')));
    body.innerHTML=(storageError?note('部分本地记录无法读取，请检查浏览器存储。'):'')+html;
  }
  select.onchange=draw;
  draw();
}

function renderBoard(){
  const guide=['核对资产负债，设置提款、净利息收入（NII）和权益经济价值（EVE）目标。',
    '安排 D0 融资和 D90 接续，选择期权或互换，检查逐期现金流。',
    '核对曲线与波动率，测算期权和互换的价格及未来价值。',
    '检验三项目标，调整压力情景，查看现金变化和风险预警。',
    '比较历史方案，登记人工复核结果，填写最终选择和决策理由。'];
  const modules=guide.map((text,i)=>{
    const id='s'+(i+1),entry=state.templates.find(t=>t.id===id);
    const sections=entry?.result?.sections||[],visit=visits.get(id);
    const index=sections.findIndex(s=>s.id===visit?.section);
    const code=id.toUpperCase();
    const number=id==='s2' && ['s2_rate_risk','s2-option-heading','s2_swap_risk'].includes(visit?.anchor)?2:index+1;
    const label=visit?.title?.replace(/^S2\.0[12]：/,'') || (id==='s2'?'融资方案':sections[index]?.title);
    return {id,code,text,visit,name:escapeHtml(entry?.result?.module?.tabLabel||entry?.title||'未载入'),
      disabled:sections.length?'':'disabled',step:index<0?'未访问':code+'.'+String(number).padStart(2,'0')+' · '+escapeHtml(label)};
  });
  const recent=[...visits.keys()].at(-1);
  const root=$('#main-content');
  root.innerHTML=`<div class="board">
    <section><h2 class="block-title">01｜智能体使用说明</h2>
    <div class="board-flow">${modules.map(m=>`<button data-start="${m.id}" ${m.disabled}><strong>${m.code}　${m.name}</strong>${m.text}</button>`).join('')}</div>
    <div class="board-guide"><div><b>当前方案 · S1 → S2 → S3 → S4</b><br>先在 S1 选定情景和目标，再查看 S3 定价与 S4 风险结果。S2 至 S4 逐步展开计算过程，从逐期现金流到合约估值，再到压力下的提款融资、NII 和 EVE。查看已选工具的未来价值前，请在 S2 配置合约。S4 还需要可行的 D0 和 D90 融资安排。</div>
    <div><b>历史方案 · 直接进入 S5</b><br>无需重新选择 S1。S5 汇总已保存的历史方案，可直接比较、复核和填写决策。尚无记录时，请先在 S2 保存方案。</div></div>
    <div class="board-tips"><span><b>项目问答小牛</b>　智能问答窗口，可直接提问了解方案和指标。</span>
    <span><b>历史方案</b>　查看和管理从 S2 保存的方案。</span><span><b>⌘ 操作记录</b>　按编号查阅方案调整、压力测试和审核提交记录。</span></div></section>
    <section><h2 class="block-title">02｜项目总览</h2>
    <div class="board-flow">${modules.map(m=>`<button data-resume="${m.id}" class="${m.id===recent?'recent':m.visit?'seen':''}" ${m.disabled}><strong>${m.code}　${m.id===recent?'最近查看':m.visit?'已访问':'未访问'}</strong>${m.visit?m.step:m.name}</button>`).join('')}</div><div id="board-progress"></div></section>
    <section><h2 class="block-title">03｜已选方案评价</h2><div class="s5" id="board-eval"></div></section>
    <section><h2 class="block-title">04｜人工待办</h2><div id="board-tasks" class="s5"></div></section>
    <section><h2 class="block-title">05｜共享账簿</h2><div id="shared-ledger"></div></section></div>`;
  root.querySelectorAll('[data-start]').forEach(b=>b.onclick=()=>openBoardStep(b.dataset.start,null));
  root.querySelectorAll('[data-resume]').forEach(b=>b.onclick=()=>{
    const id=b.dataset.resume,v=visits.get(id);
    openBoardStep(id,v?.section,v?.anchor);
  });
  const entry=state.templates.find(t=>t.id==='s1') || state.templates[0];
  $('#case-title').textContent=entry?.result?.case?.title || '金融案例分析';
  renderMeta({id:'面板工作台',result:entry?.result});
  const nav=$('#section-nav');
  nav.classList.remove('alm-nav');
  nav.replaceChildren();
  const panels=Array.from(root.querySelectorAll('.board > section'));
  $('#section-count').textContent=String(panels.length).padStart(2,'0');
  function selectPanel(index){
    if(index===4)renderLedger($('#shared-ledger'));
    if(index===1)drawBoardProgress();
    panels.forEach((panel,i)=>{
      const active=i===index;
      panel.hidden=!active;
      nav.children[i].classList.toggle('active',active);
      nav.children[i].setAttribute('aria-current',active?'page':'false');
    });
    state.selectedSection=panels[index].id;
    window.scrollTo(0,0);
  }
  panels.forEach((panel,i)=>{
    const [number,title]=panel.querySelector('h2').textContent.split('｜');
    panel.id='board-panel-'+number;
    const button=document.createElement('button');
    button.type='button';
    button.className='section-link';
    button.setAttribute('aria-controls',panel.id);
    button.innerHTML='<span class="section-no">'+number+'</span><span>'+escapeHtml(title)+'</span>';
    button.onclick=()=>{selectPanel(i);root.focus({preventScroll:true})};
    nav.append(button);
  });
  selectPanel(Math.max(0,panels.findIndex(panel=>panel.id===state.selectedSection)));
  fillBoard();
}

function enterModule(id){
  state.selectedId=id;
  state.expandedTab=id==='workbench'?null:id;
  state.selectedSection=null;
  render();
  window.scrollTo({top:0,left:0,behavior:'instant'});
}

function renderModuleTabs() {
  const tabs = $('#module-tabs');
  let workbench = tabs.querySelector('[data-workbench]');
  if (!workbench) {
    workbench = document.createElement('button');
    workbench.type = 'button';
    workbench.className = 'module-tab';
    workbench.dataset.workbench = '';
    workbench.textContent = '面板工作台';
    workbench.onclick = () => enterModule('workbench');
    tabs.prepend(workbench);
  }
  workbench.classList.toggle('active', state.selectedId === 'workbench');
  workbench.setAttribute('aria-pressed', String(state.selectedId === 'workbench'));
  for (let n = 1; n <= 5; n++) {
    const id = `s${n}`;
    const item = state.templates.find((entry) => entry.id === id);
    if (id === 's5' && !item && state.templates.some(t => t.id === 's4')) continue;
    let button = tabs.querySelector(`[data-module="${id}"]`);
    if (!button) {
      button = document.createElement('button');
      button.type = 'button';
      button.className = 'module-tab';
      button.dataset.module = id;
      const code = document.createElement('span');
      code.className = 'module-tab-code';
      code.textContent = id.toUpperCase();
      const name = document.createElement('span');
      name.className = 'module-tab-name';
      name.setAttribute('aria-hidden', 'true');
      const text = document.createElement('span');
      text.className = 'module-tab-name-text';
      name.append(text);
      button.append(code, name);
      button.addEventListener('click', () => enterModule(id));
      tabs.append(button);
    }
    const name = item?.result?.module?.tabLabel || item?.title || '';
    button.querySelector('.module-tab-name-text').textContent = name;
    button.disabled = !item;
    button.title = item ? name : `${id.toUpperCase()} 尚未提交`;
    button.setAttribute('aria-label', item ? `${id.toUpperCase()}：${name}` : button.title);
    button.setAttribute('aria-pressed', String(state.selectedId === id));
    button.style.setProperty('--tab-name-width', `${Math.ceil(button.querySelector('.module-tab-name-text').getBoundingClientRect().width)}px`);
    button.classList.toggle('active', state.selectedId === id);
    button.classList.toggle('is-expanded', Boolean(item && (state.expandedTab || state.selectedId) === id));
  }
}

function render() {
  rememberBoardResult();
  renderModuleTabs();
  const dashboard = state.selectedId === 'workbench';
  if (dashboard) return renderBoard();
  const current = state.templates.find((entry) => entry.id === state.selectedId);
  if (!current) {
    $('#case-title').textContent = '金融案例分析';
    $('#case-meta').replaceChildren();
    $('#section-nav').replaceChildren();
    $('#section-count').textContent = '';
    $('#main-content').innerHTML = `<div class="empty-state"><div class="empty-ico">＋</div><h2>${state.templates.length ? '选择一个已提交模块' : '等待小组模块提交'}</h2><p>${state.templates.length ? '从顶部 S1–S5 选择模块，左侧栏目用于切换分析内容。' : '当前模板目录中还没有可展示的 S1–S5 模块。把同学提交的模块文件夹放入 templates/ 后重新读取即可。'}</p></div>`;
    return;
  }
  $('#case-title').textContent = current.result?.case?.title || current.title;
  renderMeta(current);
  if (current.error) {
    $('#section-nav').replaceChildren();
    $('#section-count').textContent = '1';
    $('#main-content').innerHTML = `<div class="error-banner"><strong>${escapeHtml(current.id.toUpperCase())} 模板无法解析</strong><br>${escapeHtml(current.error)}。请到模板调试页检查 result.js。</div>`;
    return;
  }
  const sections = current.result.sections;
  if (!sections.some((section) => section.id === state.selectedSection)) state.selectedSection = sections[0]?.id ?? null;
  $('#section-count').textContent = String(sections.length).padStart(2, '0');
  const nav = $('#section-nav'); nav.replaceChildren();
  const selected = sections.find((section) => section.id === state.selectedSection);
  const alm = selected?.blocks.find((block) => block.type === 'alm');
  const sectionItems = alm?.components ?? selected?.blocks.filter((block) => block.id && block.title);
  const jumpItems = current.id === 's2' && selected?.id === 'funding'
    ? [{ id: 's2-funding-heading', title: 'S2.01：融资方案', group: true },
      ...sectionItems.flatMap((item) => item.id === 's2_rate_risk'
        ? [{ ...item, group: true }, { id: 's2-option-heading', title: '4｜期权方案—利率风险敞口管理' }]
        : [item])]
    : sectionItems;
  if (sections.length === 1 && jumpItems?.length) {
    $('#section-count').textContent = String(jumpItems.filter((item) => !item.group).length).padStart(2, '0');
    nav.classList.add('alm-nav');
    jumpItems.forEach((component, index) => {
      const button = document.createElement('button');
      const title = component.group ? component.title : component.title.replace(/^\d+｜/, '').split(/[（：]/, 1)[0];
      button.type = 'button';
      button.className = component.group ? 'section-link section-group-link' : 'section-link';
      button.setAttribute('aria-controls', component.id);
      button.innerHTML = `${component.group ? '' : `<span class="section-no">${String(component.title.match(/^\d+(?=｜)/)?.[0] ?? index + 1).padStart(2, '0')}</span>`}<span>${escapeHtml(title)}</span>`;
      button.addEventListener('click', () => {
        visits.set(current.id,{section:selected.id,anchor:component.id,title});
        const target = document.getElementById(component.id);
        nav.querySelector('[aria-current]')?.removeAttribute('aria-current');
        button.setAttribute('aria-current', 'location');
        target.focus({ preventScroll: true });
        target.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
      });
      nav.append(button);
    });
    visits.delete(current.id);
    visits.set(current.id,{section:state.selectedSection});
    renderSection(current, selected);
    return;
  }
  nav.classList.remove('alm-nav');
  sections.forEach((section, index) => {
    const button = document.createElement('button');
    button.className = `section-link${section.id === state.selectedSection ? ' active' : ''}`;
    button.innerHTML = `<span class="section-no">${current.id.toUpperCase()}.${String(index + 1).padStart(2, '0')}</span><span>${escapeHtml(section.title)}</span>`;
    button.addEventListener('click', () => { state.selectedSection = section.id; render(); $('#main-content').focus({ preventScroll: true }); });
    nav.append(button);
  });
  visits.delete(current.id);
  visits.set(current.id,{section:state.selectedSection});
  renderSection(current, sections.find((section) => section.id === state.selectedSection));
}

function renderMeta(entry) {
  const meta = entry.result?.case || {};
  const rows = [['案例', meta.title || entry.title], ['行业', meta.industry || '未填写'], ['期间', meta.period || '未填写'], ['模块', entry.id.toUpperCase()]];
  $('#case-meta').innerHTML = rows.map(([label, value]) => `<div class="meta-row"><span>${label}</span><span>${escapeHtml(value)}</span></div>`).join('');
}

function renderSection(entry, section) {
  if (!section) { $('#main-content').innerHTML = '<div class="empty-state">该模板暂未提供栏目。</div>'; return; }
  const index = entry.result.sections.indexOf(section) + 1;
  const blocks = section.blocks.map((block) => block.id
    ? `<div class="alm-card" id="${escapeHtml(block.id)}" tabindex="-1">${renderBlock(block)}</div>`
    : renderBlock(block)).join('');
  $('#main-content').innerHTML = `<div class="content-head"><div><div class="eyebrow-main">${entry.id === 's2' ? '' : entry.id === 's1' ? 'S1　·　' : entry.id.toUpperCase() + ' / ' + String(index).padStart(2, '0') + '　·　'}${escapeHtml(entry.result.case?.title || entry.title)}</div><h2>${escapeHtml(section.title)}</h2>${section.description ? `<p>${escapeHtml(section.description)}</p>` : ''}</div>${['s1', 's2'].includes(entry.id) ? '' : `<span class="section-badge">${entry.id.toUpperCase()}.${String(index).padStart(2, '0')}</span>`}</div>${entry.id === 's2' && section.id === 'funding' ? '<h3 id="s2-funding-heading" class="s2-group-title alm-card" tabindex="-1">S2.01：融资方案</h3>' : ''}${blocks || '<div class="empty-state">该栏目暂无结果内容</div>'}<div class="source-label">结果来源：${escapeHtml(entry.id)}/result.js</div>`;
  activateScenarios();
  if (entry.id === 's2') activateFundingChoices();
  if (entry.id === 's5') refreshEvaluation();
  if (entry.id === 's4' && $('#main-content .s4')) {
    window.S4Risk.show($('#main-content .s4'), section.id, id => {
      state.selectedId = state.expandedTab = id === 's2' ? 's2' : 's4';
      state.selectedSection = id === 's2' ? null : id;
      render();
      window.scrollTo(0, 0);
    });
  }
  if(['s3','s4'].includes(entry.id)){
    const panel=$('#main-content .s3-pricing, #main-content .s4');
    if(panel)panel.dataset.boardResult=section.id;
  }
  const pricing = section.blocks.find((block) => block.type === 'pricing');
  if (pricing) {
    if (window.S3Pricing.futurePanels.includes(pricing.panel)) {
      window.S3Pricing.activateFuture($('#main-content .s3-pricing'), pricing.panel, entry.result.inputs,
        window.S2Pricing?.portfolio(pricing.panel), () => openS3Pricing('curve'), () => {
          state.selectedId = 's2';
          state.selectedSection = 'funding';
          render();
        });
    } else {
      window.S3Pricing.activate($('#main-content .s3-pricing'), pricing, entry.result.inputs, state.pricingTransfer);
      delete state.pricingTransfer;
    }
  }
  const alm = section.blocks.find((block) => block.type === 'alm');
  if (alm) activateAlm($('#main-content .alm'), alm);
}

function renderBlock(block) {
  if (block.type === 'alm') return renderAlm(block);
  if (block.type === 'evaluation') return '<section class="s5"></section>';
  if (block.type === 'risk') return '<section class="s4"></section>';
  if (block.type === 'pricing') return '<section class="s3-pricing"></section>';
  const title = block.title ? `<h3 class="block-title">${escapeHtml(block.title)}</h3>` : '';
  if (block.type === 'text') return `<section class="block">${title}<div class="prose">${escapeHtml(block.content || '')}</div></section>`;
  if (block.type === 'note') return `<section class="block">${title}${block.id === 's2_rate_risk' ? '<h4 id="s2-option-heading" class="s2-risk-subtitle alm-card" tabindex="-1">4｜期权方案—利率风险敞口管理</h4>' : ''}<div class="note">${escapeHtml(block.content || '')}</div></section>`;
  if (block.type === 'metrics') return `<section class="block">${title}<div class="metric-grid">${(block.items || []).map((item) => `<div class="metric"><div class="metric-label">${escapeHtml(item.label)}</div><div class="metric-value">${escapeHtml(item.value)}</div>${item.detail ? `<div class="metric-detail">${escapeHtml(item.detail)}</div>` : ''}</div>`).join('')}</div></section>`;
  if (block.type === 'table') {
    const headers = block.columns || [];
    return `<section class="block">${title}<div class="table-wrap"><table><thead><tr>${headers.map((h) => `<th>${escapeHtml(h)}</th>`).join('')}</tr></thead><tbody>${(block.rows || []).map((row) => `<tr>${headers.map((_, i) => `<td>${escapeHtml(row[i] ?? '')}</td>`).join('')}</tr>`).join('')}</tbody></table></div></section>`;
  }
  if (block.type === 'chart') return renderChart(block);
  if (block.type === 'scenario') return renderScenario(block);
  return '';
}

function renderChart(block) {
  const rows = block.items || [];
  const max = Math.max(1, ...rows.map((item) => Math.abs(Number(item.value) || 0)));
  return `<section class="block">${block.title ? `<h3 class="block-title">${escapeHtml(block.title)}</h3>` : ''}<div class="chart-panel"><div class="chart-caption">${escapeHtml(block.description || '')}</div>${rows.map((item) => { const value = Number(item.value) || 0; const width = Math.max(2, Math.abs(value) / max * 100); return `<div class="bar-row"><span>${escapeHtml(item.label)}</span><div class="bar-track"><i style="width:${width}%;${value < 0 ? 'background:#b6454d' : ''}"></i></div><b>${escapeHtml(item.display ?? value)}</b></div>`; }).join('')}</div></section>`;
}

function renderScenario(block) {
  const id = `scenario-${Math.random().toString(36).slice(2, 8)}`;
  const params = block.parameters || [];
  const presets = block.presets || [];
  const outputs = block.outputs || [];
  const data = JSON.stringify({ params, presets, outputs });
  return `<section class="block scenario" id="${id}" data-model="${escapeHtml(data)}">${block.title ? `<h3 class="block-title">${escapeHtml(block.title)}</h3>` : ''}<div class="scenario-panel"><div class="scenario-head"><p>${escapeHtml(block.description || '')}</p><select aria-label="选择情景"><option value="">自定义参数</option>${presets.map((preset, index) => `<option value="${index}">${escapeHtml(preset.name)}</option>`).join('')}</select></div><div class="scenario-grid"><div class="scenario-controls">${params.map((param) => `<label class="param-control"><span><b>${escapeHtml(param.label)}</b><output>${escapeHtml(param.baseline)}${escapeHtml(param.unit || '')}</output></span><input type="range" min="${Number(param.min)}" max="${Number(param.max)}" step="${Number(param.step) || 1}" value="${Number(param.baseline)}" data-param="${escapeHtml(param.id)}"><small>${escapeHtml(param.min)}${escapeHtml(param.unit || '')}<i></i>${escapeHtml(param.max)}${escapeHtml(param.unit || '')}</small></label>`).join('')}</div><div class="scenario-results" aria-live="polite"></div></div><div class="scenario-foot">${escapeHtml(block.caveat || '结果为模板内设定的情景估算，请结合原始资料和模型假设解读。')}</div></div></section>`;
}

function activateScenarios() {
  document.querySelectorAll('.scenario').forEach((root) => {
    const model = JSON.parse(root.dataset.model);
    const controls = [...root.querySelectorAll('input[type="range"]')];
    const output = root.querySelector('.scenario-results');
    const select = root.querySelector('select');
    const values = Object.fromEntries(model.params.map((param) => [param.id, Number(param.baseline)]));
    function update() {
      controls.forEach((input) => {
        values[input.dataset.param] = Number(input.value);
        const param = model.params.find((item) => item.id === input.dataset.param);
        input.parentElement.querySelector('output').textContent = `${input.value}${param.unit || ''}`;
      });
      output.innerHTML = model.outputs.map((metric) => {
        const value = Number(metric.base) + Object.entries(metric.effects || {}).reduce((sum, [key, coefficient]) => sum + ((values[key] - Number(model.params.find((param) => param.id === key)?.baseline || 0)) * Number(coefficient)), 0);
        const formatted = `${value.toFixed(metric.decimals ?? 1)}${metric.unit || ''}`;
        return `<div class="scenario-metric"><span>${escapeHtml(metric.label)}</span><b>${escapeHtml(formatted)}</b></div>`;
      }).join('');
    }
    select.addEventListener('change', () => {
      const preset = model.presets[Number(select.value)];
      if (preset) controls.forEach((input) => { if (preset.values[input.dataset.param] !== undefined) input.value = preset.values[input.dataset.param]; });
      update();
    });
    controls.forEach((input) => input.addEventListener('input', () => { select.value = ''; update(); }));
    update();
  });
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
}

$('#reload-button').addEventListener('click', loadTemplates);
// 保留原按钮 ID，供顶部动画开关定位。
const historyButton = $('#import-template-button');
const historyDrawer = $('#plan-history');
const planPrompt = $('#plan-prompt');
const planKey = 'finance-agent.s2.plans.v1';
let pendingPlan = null;
let lastAsked = '';

function capturePlan() {
  const f = S2Pricing.funding();
  const options = S2Pricing.portfolio('option-future');
  const swaps = S2Pricing.portfolio('swap-future');
  const draft = savedProtection.option;
  if (!f || !(options || swaps)) return null;
  if (draft?.tools.length && draft.tools.length !== options?.contracts.length) return null;
  const { cash, withdrawal } = fundingInputs();
  return JSON.parse(JSON.stringify({
    cash, withdrawal, funding:f, options, swaps,
    mode:draft?.mode, owners:draft?.tools.map(t=>t.owner.trim()) || []
  }));
}

function planSummary(plan) {
  const {funding:f, options, swaps} = plan;
  const money = v => Number(v).toFixed(4);
  const pct = v => Number((v*100).toFixed(6))+'%';
  const rows = [
    ['融资方案',f.label],
    ['D0','现金 '+plan.cash+'，提款 '+plan.withdrawal+'，融资本金 '+money(f.principal)+'，年率 '+pct(f.rate)+'，费率 '+pct(f.fee)],
    ['D90','偿还本息 '+money(f.due)+(f.sale?'，出售短期证券':'，接续本金 '+money(f.rollover))],
    ['利率情景','首季 '+pct(f.baseRate)+'，当前平移 '+f.shock+' bp']
  ];
  if(options){
    options.contracts.forEach((t,i)=>rows.push(['期权 '+(i+1),
      (t.instrument.endsWith('M')?'月付':'季付')+(t.instrument.startsWith('cap')?' Cap':' Floor')+
      '，本金 '+money(t.notional)+'，行权 '+t.strike+'%，保费率 '+pct(t.quoteRate)+
      (plan.owners[i]?'，负责人 '+plan.owners[i]:'')]));
    rows.push(['期权总支出',money(options.openingCash)+'（含手续费）']);
  }
  if(swaps){
    rows.push(['互换结构',swaps.label]);
    swaps.contracts.forEach((t,i)=>rows.push(['互换 '+(i+1),
      (t.frequency==='monthly'?'月付':'季付')+(t.side>0?'收浮付固':'收固付浮')+
      '，本金 '+money(t.notional)+'，固定利率 '+Number(t.fixedRate.toFixed(6))+'%']));
  }
  return '<dl>'+rows.map(([k,v])=>'<dt>'+escapeHtml(k)+'</dt><dd>'+escapeHtml(v)+'</dd>').join('')+'</dl>';
}

function askPlanHistory() {
  const plan = capturePlan();
  if (!plan) { lastAsked=''; return; }
  const key=JSON.stringify(plan);
  if (key===lastAsked || planPrompt.open) return;
  pendingPlan=plan;
  lastAsked=key;
  planPrompt.querySelector('.plan-preview').innerHTML=planSummary(plan);
  planPrompt.querySelector('.plan-message').textContent='金额单位为十亿美元。暂不保存不会改变当前方案。';
  planPrompt.showModal();
}

function readPlans(){
  const items=JSON.parse(localStorage.getItem(planKey)||'[]');
  if(!Array.isArray(items)) throw new Error('历史方案格式异常');
  return items;
}
for(const dialog of [planPrompt,historyDrawer]){
  dialog.querySelector('[data-dismiss]').onclick=()=>dialog.close();
}
planPrompt.onclose=()=>{pendingPlan=null};
planPrompt.querySelector('[data-save]').onclick=()=>{
  if(!pendingPlan)return;
  try {
    const plans=readPlans();
    plans.unshift({...pendingPlan,time:Date.now()});
    localStorage.setItem(planKey,JSON.stringify(plans));
    planPrompt.close();
  } catch {
    planPrompt.querySelector('.plan-message').textContent='未能保存，请检查浏览器本地存储权限或剩余空间。';
  }
};
function refreshEvaluation(){
  if(state.selectedId==='workbench' && state.selectedSection==='board-panel-05')renderLedger($('#shared-ledger'));
  if(state.selectedId==='workbench')return fillBoard();
  const root=$('#main-content .s5');
  if(!root)return;
  S5Evaluation.show(root,readPlans,state.templates);
  if(state.selectedSection==='decision'){
    const tools=root.querySelector('.eval-tools');
    const back=tools?document.createElement('button'):root.querySelector('button');
    if(!back)return;
    back.type='button';
    back.className='button secondary';
    back.textContent='返回 S2 添加历史方案';
    back.onclick=()=>enterModule('s2');
    if(tools)tools.append(back);
  }
}
window.addEventListener('storage',event=>{if(event.key===planKey || (state.selectedId==='workbench' && event.key?.startsWith('finance-agent.s5.')))refreshEvaluation()});
historyButton.onclick=()=>{
  const list=historyDrawer.querySelector('.plan-list');
  const message=historyDrawer.querySelector('.plan-message');
  const header=historyDrawer.querySelector('header');
  let tools=header.querySelector('.history-tools');
  if(!tools){
    tools=document.createElement('div');
    tools.className='history-tools';
    tools.innerHTML='<button type="button" data-multi>多选</button><button type="button" data-remove>删除所选</button><button type="button" data-clear>一键删除</button>';
    header.insertBefore(tools,header.querySelector('[data-dismiss]'));
  }
  const multi=tools.querySelector('[data-multi]');
  const remove=tools.querySelector('[data-remove]');
  const clear=tools.querySelector('[data-clear]');
  let plans=[],selecting=false;
  const selected=new Set();
  function toolbar(){
    multi.textContent=selecting?'取消多选':'多选';
    multi.disabled=clear.disabled=!plans.length;
    remove.hidden=!selecting;
    clear.hidden=selecting;
    remove.disabled=!selected.size;
    remove.textContent='删除所选（'+selected.size+'）';
    message.textContent=plans.length?'共 '+plans.length+' 个方案 · 当前浏览器本地保存 · 金额单位为十亿美元':'暂无历史方案。完成 S2 融资与对冲选择后，可在弹窗中保存。';
  }
  function erase(targets){
    if(!targets.size)return;
    try{
      const latest=readPlans();
      if(JSON.stringify(latest)!==JSON.stringify(plans)){
        plans=latest;
        draw();
        message.textContent='历史方案发生变化，列表已更新，请重新选择。';
        return;
      }
      const next=plans.filter(plan=>!targets.has(plan));
      localStorage.setItem(planKey,JSON.stringify(next));
      plans=next;
      refreshEvaluation();
      draw();
    }catch{
      message.textContent='删除失败，请检查浏览器本地存储权限。';
    }
  }
  function draw(){
    selecting=false;
    selected.clear();
    list.replaceChildren();
    plans.forEach((plan,i)=>{
      const num=plans.length-i;
      const row=document.createElement('div');
      row.className='plan-entry';
      row.innerHTML='<details><summary>方案 '+num+' · '+
        (plan.options&&plan.swaps?'期权与互换':plan.options?'期权':'互换')+
        '<small>'+escapeHtml(new Date(plan.time).toLocaleString('zh-CN',{hour12:false}))+'</small></summary>'+
        planSummary(plan)+'</details><button type="button" class="plan-delete" aria-label="删除方案 '+num+'">删除</button>'+
        '<input type="checkbox" hidden aria-label="选择方案 '+num+'">';
      row.querySelector('details').open=i===0;
      row.querySelector('button').onclick=()=>erase(new Set([plan]));
      const check=row.querySelector('input');
      check.onchange=()=>{
        if(check.checked)selected.add(plan);else selected.delete(plan);
        toolbar();
      };
      list.append(row);
    });
    toolbar();
  }
  multi.onclick=()=>{
    selecting=!selecting;
    selected.clear();
    list.querySelectorAll('.plan-entry').forEach(row=>{
      row.querySelector('button').hidden=selecting;
      const check=row.querySelector('input');
      check.hidden=!selecting;
      check.checked=false;
    });
    toolbar();
  };
  remove.onclick=()=>erase(selected);
  clear.onclick=()=>{
    if(plans.length && window.confirm('确定删除全部 '+plans.length+' 个历史方案？删除后无法恢复。当前 S2 方案不受影响。'))erase(new Set(plans));
  };
  try{plans=readPlans();draw()}
  catch{list.replaceChildren();plans=[];toolbar();message.textContent='无法读取历史方案，请检查浏览器本地存储。'}
  historyDrawer.showModal();
};

const activity=window.activity=(()=>{
  const prefix='finance-agent.activity.v1.', counter=prefix+'last';
  const box=$('#audit-log'), open=$('#audit-open'), message=box.querySelector('p');
  const search=box.querySelector('input'), filter=box.querySelector('select'), more=box.querySelector('[data-more]');
  const previous=new WeakMap();
  let error='', limit=40;
  const number=id=>'R'+String(id).padStart(6,'0');
  function section(){
    if(state.selectedId==='workbench')return '面板工作台';
    const entry=state.templates.find(t=>t.id===state.selectedId);
    const index=entry?.result?.sections.findIndex(t=>t.id===state.selectedSection);
    return (state.selectedId||'s1').toUpperCase()+'.'+String((index??0)+1).padStart(2,'0');
  }
  function record(action,detail,module=section(),time=Date.now()){
    try{
      let id=Number(localStorage.getItem(counter)||0)+1;
      while(localStorage.getItem(prefix+id)!==null)id++;
      localStorage.setItem(counter,String(id));
      localStorage.setItem(prefix+id,JSON.stringify({id,module,action,detail,time}));
    }catch{
      error='本地存储不可用或已满，部分记录未保存。';
      open.title=error;open.textContent='⌘ !';
    }
  }
  function plan(p,n){
    const tools=[...(p.options?.contracts||[]).map(t=>t.instrument+' '+t.strike+'% × '+t.notional),
      ...(p.swaps?.contracts||[]).map(t=>(t.frequency==='monthly'?'月付':'季付')+'互换 '+t.fixedRate+'% × '+t.notional)];
    return '方案 '+n+' · '+p.funding.label+' · 提款 '+p.withdrawal+' · '+tools.join('，')+' · 保存于 '+new Date(p.time).toLocaleString('zh-CN');
  }
  try{
    if(localStorage.getItem(counter)===null){
      const saved=readPlans();
      saved.slice().reverse().forEach((p,i)=>record('已有方案补录',plan(p,i+1),'S2.01',p.time));
      if(!saved.length)localStorage.setItem(counter,'0');
    }
  }catch{error='无法读取旧方案或本地记录。'}
  const clean=s=>(s||'').replace(/\s+/g,' ').trim();
  function value(el){
    if(el.type==='radio')return clean(document.querySelector('input[name="'+el.name+'"]:checked')?.closest('label')?.textContent)||'未选择';
    if(el.type==='checkbox')return el.checked?'选中':'未选';
    return el.tagName==='SELECT'?clean(el.selectedOptions[0]?.textContent)||'未选择':el.value||'空';
  }
  function title(el){
    const label=el.labels?.[0]||el.closest('label');
    const names={'protection-mode':'期权保护','swap-choice':'互换结构','funding-initial':'D0 融资','funding-later':'D90 偿债','funding-scenario':'融资情景'};
    const row=el.closest('.protection-quotes tr');
    return (row?'第 '+(row.sectionRowIndex+1)+' 笔 · ':'')+(names[el.name]||el.getAttribute('aria-label')||
      clean(label?.querySelector('b,span')?.textContent||label?.firstChild?.textContent)||el.name||'情景参数');
  }
  const fields=form=>Array.from(form?.querySelectorAll('input,select,textarea')||[]).map(el=>title(el)+' '+value(el)).join('；');
  const inside=el=>el.matches('input,select,textarea')&&el.closest('#main-content');
  function remember(e){
    const el=e.target.closest('label')?.control||e.target;
    if(inside(el)&&!previous.has(el)) previous.set(el,value(el));
  }
  for(const name of ['pointerdown','focusin','keydown','beforeinput'])document.addEventListener(name,remember,true);
  function changed(el,from,where){
    const to=value(el);
    previous.set(el,to);
    if(from===to)return;
    const context=el.closest('.review-box')?.querySelector('h3')?.textContent||el.closest('.manual-decision')?.querySelector('select[aria-label="最终选择"]')?.selectedOptions[0]?.textContent;
    record(title(el),(context?context+' · ':'')+(from==null?'':from+' → ')+to,where);
  }
  document.addEventListener('change',e=>{
    const el=e.target.closest('label')?.control||e.target;
    if(inside(el)&&el.type!=='radio')changed(el,previous.get(el),section());
  },true);
  document.addEventListener('click',e=>{
    // 只读对照操作前后的方案列表，独立记录成功的变动。
    if(e.target.closest('#plan-prompt [data-save],#plan-history .plan-delete,#plan-history [data-clear],#plan-history [data-remove]')){
      try{
        const before=readPlans();
        setTimeout(()=>{
          try{
            const after=readPlans();
            const keys=new Set(after.map(p=>p.time));
            const removed=before.flatMap((p,i)=>keys.has(p.time)?[]:[plan(p,before.length-i)]);
            if(removed.length)record(after.length?'删除历史方案':'清空历史方案',removed.join('；'),'S2.01');
            if(after.length>before.length)record('保存历史方案',plan(after[0],after.length),'S2.01');
          }catch{}
        },0);
      }catch{}
      return;
    }
    const el=e.target.closest('#main-content input[type=radio],#main-content button');
    if(!el)return;
    const where=section();
    if(el.type==='radio'){
      const from=previous.get(el);
      setTimeout(()=>{
        changed(el,from,where);
        for(const peer of document.getElementsByName(el.name))previous.delete(peer);
      });
      return;
    }
    if(el.matches('[data-reset]')){
      const form=el.closest('form'),before=fields(form);
      setTimeout(()=>record('重置参数',before+' → '+fields(form.isConnected?form:$('#main-content form')),where));
    }else if(el.matches('[data-add-tool],[data-remove-tool],[data-example],[data-view],[data-single-swap]')){
      const row=el.closest('tr'),panel=el.closest('.rscenario');
      const before=panel?.querySelector('[aria-pressed=true]')?.textContent;
      const name=clean(el.textContent);
      if(before===name)return;
      const detail=row?fields(row):before?before+' → '+name:name;
      record(panel?(panel.closest('.s4')?.querySelector('.rscenario')===panel?'NII 情景':'EVE 情景'):el.hasAttribute('data-example')?'填入期权组合':name,detail,where);
    }
  },true);
  function draw(){
    const records=[];
    try{
      for(let id=Number(localStorage.getItem(counter));id>0;id--){
        const item=JSON.parse(localStorage.getItem(prefix+id));
        if(!item||!item.module.startsWith(filter.value))continue;
        item.date=new Date(item.time).toLocaleString('zh-CN',{hour12:false});
        if([number(id),item.module,item.action,item.detail,item.date].join(' ').toLowerCase().includes(search.value.trim().toLowerCase()))records.push(item);
      }
    }catch{error='本地记录读取不完整。'}
    message.textContent=error||('共 '+records.length+' 条 · 仅保存在当前浏览器 · 最新在前');
    box.querySelector('.audit-items').innerHTML=records.slice(0,limit).map(r=>'<article><small>'+number(r.id)+'　'+escapeHtml(r.module)+'　'+escapeHtml(r.date)+'</small><strong>'+escapeHtml(r.action)+'</strong><p>'+escapeHtml(r.detail)+'</p></article>').join('')||'<p>暂无匹配的操作记录。</p>';
    more.hidden=limit>=records.length;
  }
  open.onclick=()=>{limit=40;search.value=filter.value='';draw();box.showModal();box.scrollTop=0};
  box.querySelector('[data-close]').onclick=()=>box.close();
  filter.onchange=search.oninput=()=>{limit=40;draw()};
  more.onclick=()=>{limit+=40;draw()};
  return {record,plan,fields};
})();
// 小牛脚本在 app.js 后加载，沿用其开关同步动画和按钮状态。
document.addEventListener('DOMContentLoaded',()=>{
  const toggle=$('.calf-toggle-button');
  if(!toggle)return;
  function syncLabel(){
    const active=toggle.getAttribute('aria-pressed')==='true';
    toggle.textContent=(active?'关闭':'开启')+'项目问答小牛';
    toggle.setAttribute('aria-label',toggle.textContent);
  }
  toggle.addEventListener('click',syncLabel);
  syncLabel();
},{once:true});
if('scrollRestoration' in history)history.scrollRestoration='manual';
loadTemplates();
