(()=>{
  const money=x=>Number.isFinite(x)?(Math.abs(x)<.00005?0:x).toFixed(4):'待核';
  const signed=x=>(x>=.00005?'+':'')+money(x);
  const pct=x=>Number((100*x).toFixed(6))+'%';
  const sum=xs=>xs.reduce((n,x)=>n+x,0);
  const shift=x=>(x>0?'+':'')+x+' bp';
  const esc=x=>escapeHtml(String(x));
  function evaluate(p,bp,common,market){
    const f={...p.funding};
    const options=p.options?.contracts||[],swaps=p.swaps?.contracts||[];
    const cost=p.options?.openingCash??0;
    const premium=sum(options.map(t=>t.notional*t.quoteRate));
    const a={...common,cash_b:p.cash,d0_withdrawal_b:p.withdrawal,l_float_pct:f.baseRate*100};
    // JSON 历史记录没有函数。按 S2 售券净价、应计息和卖券费还原回款。
    const gross=x=>a.asset_terms[2].amount_b*((99.25-1.5*Math.max(0,x)/200)/100+.02/4);
    f.saleNet=x=>gross(x)*.9995;
    const c={a,f,options,swaps,cost,inputs:{...market,fixedFirst:f.baseRate},settings:{volScale:100}};
    const plain={...c,options:[],swaps:[],cost:0};
    const run=(plan,x)=>S4Risk.calculate(plan,x);
    const base=run(c,0),stress=run(c,bp),raw=run(plain,bp),rawBase=run(plain,0);
    const delta=stress.nii-base.nii,before=raw.nii-rawBase.nii;
    const fee0=f.principal*f.fee,fee90=f.sale?gross(bp)*.0005:f.rollover*.0005;
    const interest=-sum(stress.path.map(r=>r.finance));
    const balance=stress.path[0].balance;
    if(![premium,cost,delta,before,balance,interest,fee0,fee90,stress.net90].every(Number.isFinite))throw Error('缺少条款');
    return {c,f,options,swaps,cost,premium,fee0,fee90,interest,balance,stress,base,delta,before,
      raw,rawBase,goals:S4Risk.targets(a,base,stress),net:stress.nii-raw.nii,swap:sum(stress.path.map(r=>r.swap))};
  }
  function describe(p,n,bp,v){
    const {f,options,swaps,cost,premium,fee0,fee90,interest,balance,stress,base,delta,before,net,swap}=v;
    const [initial,later]=f.label.split(' ＋ ');
    const tools=[...new Set(options.map(t=>t.instrument.startsWith('cap')?'Cap':'Floor')), ...(swaps.length?['互换']:[])].join(' ＋ ')||'仅融资';
    const rates=toolRates(options,swaps);
    const level=balance< -1e-8?'提款有缺口':balance<1-1e-8?'留存不足':'留存达标';
    const gap=stress.net90-f.due;
    const label='方案 '+n;
    const {raw,rawBase,goals}=v;
    const goalCells=goals.map(({label,v},i)=>{
      const text=({正常:'符合',预警:'符合 · 预警',不满足:'不符合',待核:'待核'})[label];
      return '<td><b class="goal" data-state="'+label+'">'+text+'</b><small>'+(i?'余量 ':'最低 ')+money(v)+'</small></td>';
    }).join('');
    const pair=(x,y)=>'<td><span>'+signed(x)+'</span><strong>'+signed(y)+'</strong></td>';
    const row='<tr><th><a href="#plan-eval-'+n+'">'+label+'</a><small>'+(rates.length?rates.map(esc).join('<br>'):esc(tools))+'</small></th>'+goalCells+
      '<td>未对冲<strong>已对冲</strong></td>'+pair(before,delta)+pair(raw.eve-rawBase.eve,stress.eve-base.eve)+
      '<td class="'+(net>=0?'good':'bad')+'">'+signed(net)+'</td><td>'+esc(initial)+'<small>'+esc(later)+'</small></td>'+
      '<td>'+money(balance)+'<small>'+level+'</small></td><td>'+money(fee0+fee90+interest)+'</td><td>'+money(cost)+'</td></tr>';
    const changeLine=(key,from,to)=>money(to[key])+' − ('+money(from[key])+') ＝ '+signed(to[key]-from[key]);
    const items=[
      ['D0 · '+initial,'期初现金 '+money(p.cash)+'，提款 '+money(p.withdrawal)+'。借入 '+money(f.principal)+'，年率 '+pct(f.rate)+'，扣除融资手续费 '+money(fee0)+' 后净到账 '+money(f.net)+'。再扣对冲支出 '+money(cost)+'，剩余 '+money(balance)+'。'+(balance<1-1e-8?'距留存目标 1 还差 '+money(1-balance)+'。':'已达到留存目标 1。')],
      ['D90 · '+later,'偿还 D0 本息 '+money(f.due)+'。'+(f.sale?'出售短期证券，卖券费 '+money(fee90):'接续本金 '+money(f.rollover)+'，'+(f.floating?'按季度参考利率加 1%':'固定年率 4.5%')+'，手续费 '+money(fee90)+'，D360 还本')+'。预计净到账 '+money(stress.net90)+'，与应还本息差额 '+signed(gap)+'。须先到账再偿付。'],
      ['全年融资费用','利息 '+money(interest)+' ＋ 融资及卖券手续费 '+money(fee0+fee90)+' ＝ '+money(interest+fee0+fee90)+'。'+(f.sale?'售券折价体现在净回款中。':'')]
    ];
    for(const t of options){
      const cap=t.instrument.startsWith('cap');
      items.push(['D0 · 买入'+(t.instrument.endsWith('M')?'月付':'季付')+(cap?' Cap':' Floor'),'本金 '+money(t.notional)+'，保费率 '+pct(t.quoteRate)+'，保费 '+money(t.notional*t.quoteRate)+'。季初参考利率'+(cap?'高于':'低于')+t.strike+'% 时按利差赔付。']);
    }
    if(options.length)items.push(['期权费用与赔付','D0 保费 '+money(premium)+' ＋ 手续费 '+money(cost-premium)+' ＝ '+money(cost)+'。测试情景全年赔付 '+money(stress.option)+'。']);
    for(const t of swaps)items.push(['D0 · '+(t.frequency==='monthly'?'月付':'季付')+'互换','本金 '+money(t.notional)+'，'+(t.side>0?'收浮动、付固定，利率上升时净收增加':'付浮动、收固定，利率下降时净收增加')+'。固定利率 '+Number(t.fixedRate.toFixed(6))+'%，D90 起息，D360 到期。']);
    if(swaps.length)items.push(['互换费用与净息','无保费，S2 未计手续费及保证金。测试情景全年互换净息 '+signed(swap)+'。']);
    items.push(['未对冲 NII* 变动',changeLine('nii',rawBase,raw)],
      ['已对冲 NII* 变动',changeLine('nii',base,stress)],
      ['对冲净增收',shift(bp)+' 下，已对冲 NII* − 未对冲 NII* ＝ '+changeLine('nii',raw,stress)+'。其中期权赔付 '+money(stress.option)+'，互换净息 '+signed(swap)+'，期权总支出 '+money(cost)+'。'],
      ['未对冲 EVE 变动',changeLine('eve',rawBase,raw)],
      ['已对冲 EVE 变动',changeLine('eve',base,stress)]);
    const change=Math.abs(before)-Math.abs(delta);
    items.push(['利率变化的作用','首季锁定 '+pct(f.baseRate)+'，后三季 '+pct(f.baseRate+bp/10000)+'。已选方案 NII* 从 '+money(base.nii)+' 变为 '+money(stress.nii)+'。与仅融资相比，利率冲击下的 NII* 波动'+(Math.abs(change)<.00005?'不变':(change>0?'缩小 ':'扩大 ')+money(Math.abs(change)))+'。'],
      ['提款与后续支付','预计最低现金 '+money(stress.low.balance)+'，发生在 D'+stress.low.m*30+'。'+(stress.low.balance<0?'存在付款缺口。':'按计划到账时，列示时点均可支付。')]);
    return {row,detail:'<details id="plan-eval-'+n+'"><summary>'+label+'　'+esc(f.label)+' · '+esc(tools)+'<small>'+esc(new Date(p.time).toLocaleString('zh-CN',{hour12:false}))+'</small></summary><dl>'+items.map(([k,v])=>'<dt>'+esc(k)+'</dt><dd>'+esc(v)+'</dd>').join('')+'</dl></details>'};
  }
  function toolRates(options,swaps){
    return [...new Set([
      ...options.map(t=>(t.instrument.endsWith('M')?'月付 ':'季付 ')+(t.instrument.startsWith('cap')?'Cap':'Floor')+Number(t.strike)+'%'),
      ...swaps.map(t=>(t.frequency==='monthly'?'月付 ':'季付 ')+'互换 '+Number(Number(t.fixedRate).toFixed(6))+'%')
    ])];
  }
  let selectedShock,lastLive;
  const boundaryCache=new Map();
  const goalNames=['现金','NII*','EVE'];
  function limits(v){
    const {c,base}=v;
    const key=JSON.stringify(c);
    if(boundaryCache.has(key))return boundaryCache.get(key);
    function scan(direction,max){
      const hits=[null,null,null];
      let first='';
      for(let i=0;i<=max;i++){
        const bp=i*direction;
        const t=i?S4Risk.calculate(c,bp):base;
        const goals=S4Risk.targets(c.a,base,t);
        const failed=[];
        goals.forEach(({label},k)=>{
          if(hits[k])return;
          if(label==='待核')hits[k]='待核';
          if(label==='不满足'){
            hits[k]=shift(bp)+(k===0?' · D'+t.low.m*30:'');
            failed.push(goalNames[k]);
          }
        });
        if(!first&&failed.length)first=failed.join('、')+' '+shift(bp);
        if(hits.every(Boolean))break;
      }
      return {first:first|| (hits.includes('待核')?'待核':'未越界'),hits:hits.map(h=>h||'未越界')};
    }
    const result=[scan(1,300),scan(-1,200)];
    if(boundaryCache.size>=60)boundaryCache.clear();
    boundaryCache.set(key,result);
    return result;
  }
  function decisions(out,plans,bp,common,market){
    const rows=[],invalid=[];
    plans.forEach((p,i)=>{
      const id='方案 '+(plans.length-i);
      try{
        const v=evaluate(p,bp,common,market);
        const flags=v.goals.flatMap(({label},k)=>['不满足','待核'].includes(label)?[goalNames[k]+label]:[]);
        rows.push({...v,id,flags,fees:v.interest+v.fee0+v.fee90+v.cost,
          change:v.stress.eve-v.base.eve,warning:v.goals.some(g=>g.label==='预警')});
      }catch{invalid.push(id)}
    });
    const eligible=rows.filter(v=>!v.flags.length);
    const objectives=[
      ['提款后现金最多',v=>v.balance,1,'D0 扣除全部初始费用后'],
      ['最低现金余额最大',v=>v.stress.low.balance,1,'比较 13 个时点的最低余额'],
      ['NII* 变动最小',v=>Math.abs(v.delta),-1,'全年收入变动的绝对值'],
      ['EVE 变动最小',v=>Math.abs(v.change),-1,'D0 经济价值变动的绝对值'],
      ['总费用最低',v=>v.fees,-1,'融资利息及费用 ＋ 期权保费及手续费'],
      ['全年 NII* 最高',v=>v.stress.nii,1,'计入赔付、互换净息及期权成本']
    ];
    const link=v=>'<a class="pick-link" href="#plan-eval-'+v.id.split(' ')[1]+'" title="查看 S5.01 方案详情">'+v.id+' ↗</a>';
    function best(pool,get,sign){
      const valid=pool.filter(v=>Number.isFinite(get(v)));
      const score=Math.max(...valid.map(v=>sign*get(v)));
      return valid.filter(v=>Math.abs(sign*get(v)-score)<1e-9);
    }
    function card([name,get,sign,basis]){
      const picks=best(eligible,get,sign);
      const others=best(rows,get,sign).filter(v=>!picks.includes(v));
      const tags=picks.map(v=>'<span>'+link(v)+(v.warning?'<em>预警</em>':'')+'</span>').join('');
      const extra=others.length?'<div class="pick-extra">全部方案最优 · '+money(get(others[0]))+'<br>'+
        others.map(v=>link(v)+' '+v.flags.join('、')).join(' · ')+'</div>':'';
      return '<article class="pick"><h4>'+name+'</h4><div class="pick-body"><strong>'+
        (picks.length?money(get(picks[0])):'—')+'</strong><div>'+(tags||'暂无达标方案')+'</div></div>'+
        '<small>'+basis+'</small>'+extra+'</article>';
    }
    const groups=['提款与流动性','利率敏感度','成本与收益'];
    const picks='<div class="pick-grid">'+groups.map((title,i)=>'<section><h4>'+title+'</h4>'+
      objectives.slice(i*2,i*2+2).map(card).join('')+'</section>').join('')+'</div>';
    const grid=(headers,body)=>'<div class="table-wrap"><table><thead><tr>'+headers.map(h=>'<th>'+h+'</th>').join('')+'</tr></thead><tbody>'+body+'</tbody></table></div>';
    const same=new Set(rows.map(v=>[v.c.a.cash_b,v.c.a.d0_withdrawal_b,v.f.baseRate].join('/'))).size<=1;
    out.innerHTML='<div class="decision-sheet"><h3 class="block-title">01｜决策建议单</h3>'+
      '<p class="decision-note">'+shift(bp)+' 下，'+plans.length+' 个方案中有 '+eligible.length+' 个同时满足提款融资、NII* 和 EVE 目标。'+(eligible.length?'点击方案编号查看详情。预警方案仍达标。':'当前没有可推荐的达标方案，请返回 S2 调整。')+'</p>'+
      (!same?'<p class="bad">各方案的初始现金、提款额或首季利率不同，排名也受起始条件影响。请先核对 S5.01。</p>':'')+
      (invalid.length?'<p>条款不全，未参与排名：'+invalid.join('、')+'</p>':'')+
      picks+
      '<p>同值并列。按 S4 以最低现金非负为达标条件，D0 留存 1 另列。互换无保费，S2 未提供互换手续费，费用排名未计入该项。</p>'+
      '<h3 class="block-title">02｜利率压力测试 · 首次不达标点</h3>'+
      '<p>从各自 0 bp 基准向上测到 +300 bp，向下测到 −200 bp，步长 1 bp。首季锁定，后三季参考利率及估值曲线同步平移。触线仍达标，表中为首次越界的整数 bp。</p>'+
      grid(['方案与工具','方向','最先失守','最低现金 ＜ 0','NII* 下降 ＞ '+common.nii_limit_b,'EVE 下降 ＞ '+common.eve_limit_b],
        rows.map(v=>limits(v).map(({first,hits},i)=>'<tr>'+(i?'':'<th rowspan="2">'+link(v)+'<small>'+esc(v.f.label)+'</small><small>'+toolRates(v.options,v.swaps).map(esc).join('<br>')+'</small><small>D0 留存 '+money(v.balance)+'</small></th>')+
        '<td>'+(i?'降息':'升息')+'</td><td class="'+(first==='未越界'?'good':'bad')+'">'+first+'</td>'+hits.map(h=>'<td>'+h+'</td>').join('')+'</tr>').join('')).join(''))+
      '<p>“未越界”仅指测试区间内的整数点。压力点相对 0 bp 计算，不能直接理解为从当前情景还能再上升或下降的幅度。</p><div class="manual-decision"></div></div>';
    manualDecision(out.querySelector(".manual-decision"),plans,bp);
    out.querySelectorAll('.pick-link').forEach(a=>a.onclick=event=>{
      event.preventDefault();
      const target=a.hash;
      state.selectedSection='evaluation';
      render();
      const detail=document.querySelector(target);
      if(detail){
        detail.open=true;
        detail.querySelector('summary').focus({preventScroll:true});
        detail.scrollIntoView({block:'start'});
      }
    });
  }
  function manualDecision(box,plans,bp){
    const key='finance-agent.s5.draft.v1.'+bp;
    const options=plans.map((p,i)=>'<option value="'+i+'">方案 '+(plans.length-i)+' · '+esc(p.funding?.label||'条款待核')+'</option>').join('');
    const owner=task=>'<td class="officer"><select aria-label="'+task+'负责人岗位"><option value="">请选择授权岗位</option><option>利率风险管理部负责人</option><option>信用风险管理部负责人</option><option>操作风险管理部负责人</option><option>首席风险官</option></select>'+
      '<input list="officer-names" maxlength="60" aria-label="'+task+'负责人姓名" placeholder="选择或填写姓名"></td>';
    box.innerHTML='<datalist id="officer-names"></datalist><h3 class="block-title">03｜人工决策</h3>'+
      '<div class="table-wrap"><table><thead><tr><th>决策事项</th><th>负责人</th><th>状态</th><th>决策内容</th></tr></thead><tbody>'+
      '<tr><th>最终选择</th>'+owner('最终选择')+'<td><b>待审核</b></td><td><select aria-label="最终选择"><option value="">请选择历史方案</option>'+options+'</select></td></tr>'+
      '<tr><th>决策理由与条件</th>'+owner('决策理由与条件')+'<td><b data-progress>待填写</b></td><td><textarea rows="3" aria-label="决策理由与条件" placeholder="填写选择理由、实施前提及需要复核的条件"></textarea></td></tr>'+
      '</tbody></table></div><p role="status"></p>';
    const officers=Array.from(box.querySelectorAll('.officer'),cell=>({role:cell.querySelector('select'),name:cell.querySelector('input')}));
    const names=box.querySelector('datalist');
    function suggestions(){
      names.innerHTML=[...new Set(officers.map(o=>o.name.value.trim()).filter(Boolean))].map(n=>'<option value="'+esc(n)+'"></option>').join('');
    }
    const select=box.querySelector('select[aria-label="最终选择"]'),reason=box.querySelector('textarea');
    const note=box.querySelector('p'),progress=box.querySelector('[data-progress]');
    const hint=shift(bp)+' · 草稿仅保存在本浏览器，最终选择须由授权人员审核。';
    note.textContent=hint;
    function update(){progress.textContent=reason.value.trim()?'已填写':'待填写'}
    try{
      const draft=JSON.parse(localStorage.getItem(key)||'null');
      if(draft){
        reason.value=draft.reason||'';
        officers.forEach((o,i)=>{
          o.role.value=draft.officers?.[i]?.role||'';
          if(o.role.selectedIndex===-1)o.role.value='';
          o.name.value=draft.officers?.[i]?.name||'';
        });
        suggestions();
        if(draft.plan){
          const i=plans.findIndex(p=>JSON.stringify(p)===JSON.stringify(draft.plan));
          if(i>=0)select.value=String(i);
          else note.textContent='原方案已移除，请重新选择并复核理由。';
        }
        update();
      }
    }catch{note.textContent='未能读取本地草稿。'}
    function save(){
      update();
      try{
        const assigned=officers.map(o=>({role:o.role.value,name:o.name.value.trim()}));
        if(!select.value&&!reason.value&&!assigned.some(o=>o.role||o.name))localStorage.removeItem(key);
        else localStorage.setItem(key,JSON.stringify({plan:select.value===''?null:plans[Number(select.value)],reason:reason.value,officers:assigned}));
        note.textContent=hint;
      }catch{note.textContent='草稿未保存，请检查浏览器存储权限。'}
    }
    select.onchange=save;
    reason.oninput=save;
    officers.forEach(o=>{
      o.role.onchange=save;
      o.name.oninput=save;
      o.name.onchange=suggestions;
    });
  }
  let lastReview;
  function reviewItems(p,common,market){
    const {f,fee0,balance,stress,goals,cost}=evaluate(p,200,common,market);
    const fund='资金管理部 · 融资经办岗', settle='资金管理部 · 资金结算岗';
    const trade='金融市场部 · 交易岗',risk='风险管理部 · 利率管理岗';
    const tasks=[
      ['D0 利率期限结构确认',[risk],'核对 S3.01 的 D0 零息利率节点、贴现因子及季度远期利率，确认定价采用的曲线情景。','D0 定价前','D0 曲线数据与复核记录'],
      ['D0 '+f.label.split(' ＋ ')[0],[fund],'本金 '+money(f.principal)+'，手续费 '+money(fee0)+'，净到账 '+money(f.net)+(f.collateralFactor?'。核实抵押品及折扣条件。':'。核实放款条件。'),'提款支付前','合同与到账回执'],
      ['D0 提款支付',[settle],'提款 '+money(p.withdrawal)+'，核对收付顺序及扣费后现金 '+money(balance)+'。','D0 截止前','实际收付款凭证'],
      [f.sale?'D90 售券回款':'D90 接续融资',f.sale?[trade,settle]:[fund],(f.sale?'核实解押、交割及卖券费用':'核实授信、提款条件及手续费')+'。预计净到账 '+money(stress.net90)+'，应偿本息 '+money(f.due)+'。','最迟 D87 核实，D90 复查',f.sale?'成交单与交割回执':'授信、合同与到账凭证']
    ];
    if(p.options)tasks.push(['期权履约',[trade,settle],toolRates(p.options.contracts,[]).join('、')+'。核对 D0 保费及手续费合计 '+money(cost)+'、定息、赔付与到账。','签约及各结算日','期权合同与收付凭证']);
    if(p.swaps)tasks.push(['互换履约',[trade,settle],toolRates([],p.swaps.contracts).join('、')+'。核对本金、收付方向、定息及净额结算。','各定息及结算窗口','互换合同与结算回执']);
    tasks.push(['NII* 余量复核',[risk],'核对融资利差、对冲净息、赔付和成本。规定压力余量 '+money(goals[1].v)+'。','定息前及报价变化时','收入测算与复核记录'],
      ['EVE 余量复核',[risk],'核对存款行为期限、估值曲线和工具价值。规定压力余量 '+money(goals[2].v)+'。','运行前及重要变化时','估值与压力复核记录'],
      ['D360 本金回收',['资金管理部 · 贷款管理岗',settle],'确认本金 '+money(common.asset_terms[3].amount_b+(f.sale?0:common.asset_terms[2].amount_b))+' 能否在偿债截止前使用。','到期前滚动核实','回款确认与到账凭证']);
    return tasks;
  }
  function reviewPage(root,plans,common,market){
    root.innerHTML='<div class="eval-tools"><label>复核方案 <select>'+plans.map((p,i)=>'<option value="'+i+'">方案 '+(plans.length-i)+' · '+esc(p.funding?.label||'条款待核')+' · '+(p.options&&p.swaps?'期权与互换':p.options?'期权':'互换')+'</option>').join('')+'</select></label><b data-count></b></div>'+
      '<p>点击责任岗位登记复核人员和结论。金额单位为十亿美元，按规定 +200 bp 测算。记录仅保存在本浏览器，不代表正式授权。</p><div class="review-list"></div>'+
      '<dialog class="review-box" aria-labelledby="check-title"><form><h3 id="check-title"></h3><p data-task></p><p data-proof></p>'+
      '<label>复核人员姓名<input name="person" autocomplete="off" maxlength="60" placeholder="请输入姓名"></label>'+
      '<label>审核状态<select name="result"><option>待审核</option><option>审核通过</option><option>审核未通过</option></select></label>'+
      '<label>审核依据与意见<textarea name="proof" rows="3" placeholder="填写凭证编号、核查结果或未通过原因"></textarea></label>'+
      '<p role="status"></p><footer><button type="button" class="button secondary">取消</button><button class="button">保存复核记录</button></footer></form></dialog>';
    const choose=root.querySelector('.eval-tools select'),box=root.querySelector('dialog'),form=box.querySelector('form');
    const list=root.querySelector('.review-list'),count=root.querySelector('[data-count]');
    const {person,result,proof}=form.elements;
    const previous=plans.findIndex(p=>p.time===lastReview);
    choose.value=String(Math.max(0,previous));
    form.querySelector('button').onclick=()=>box.close();
    function draw(){
      const p=plans[Number(choose.value)];
      lastReview=p.time;
      count.textContent='';
      let tasks;
      try{tasks=reviewItems(p,common,market)}catch{list.textContent='方案条款不全，请先核对历史方案。';return}
      const key='finance-agent.s5.review.v1.'+p.time;
      let records;
      try{records=JSON.parse(localStorage.getItem(key)||'{}')}catch{list.textContent='无法读取本地复核记录。';return}
      const entries=[];
      const body=tasks.map(([name,roles,task,when,evidence])=>{
        const cells=roles.map(role=>{
          const id=JSON.stringify([name,role,task]),record=records[id]||{};
          const idx=entries.push({id,role,name,task,when,evidence,record})-1;
          return '<button type="button" data-check="'+idx+'">'+esc(role)+'<small>'+esc(record.person||'登记人员')+' · '+esc(record.result||'待审核')+'</small></button>';
        });
        const states=cells.map((_,i)=>entries[entries.length-cells.length+i].record.result||'待审核');
        const status=states.includes('审核未通过')?'审核未通过':states.every(x=>x==='审核通过')?'审核通过':'待审核';
        return '<tr><th>'+esc(name)+'</th><td>'+cells.join('')+'</td><td>'+esc(task)+'</td><td>'+esc(when)+'</td><td>'+esc(evidence)+'</td><td><b data-status="'+status+'">'+status+'</b></td></tr>';
      }).join('');
      count.textContent='已审核 '+entries.filter(e=>e.record.result&&e.record.result!=='待审核').length+' / '+entries.length+' 个岗位任务';
      list.innerHTML='<div class="table-wrap"><table><thead><tr>'+['协作事项','责任岗位 / 人员','需要确认的内容','时间要求','完成依据','审核状态'].map(h=>'<th>'+h+'</th>').join('')+'</tr></thead><tbody>'+body+'</tbody></table></div>';
      list.querySelectorAll('button').forEach(btn=>btn.onclick=()=>{
        const e=entries[Number(btn.dataset.check)],r=e.record,tip=form.querySelector('[role=status]');
        form.querySelector('h3').textContent=e.name+' · '+e.role;
        form.querySelector('[data-task]').textContent=e.task;
        form.querySelector('[data-proof]').textContent=e.when+' · '+e.evidence;
        person.value=r.person||'';result.value=r.result||'待审核';proof.value=r.proof||'';
        tip.textContent=r.time?'上次登记 '+new Date(r.time).toLocaleString('zh-CN'):'尚未登记';
        form.onsubmit=ev=>{
          ev.preventDefault();
          if(result.value!=='待审核'&&(!person.value.trim()||!proof.value.trim())){
            tip.textContent='请填写复核人员姓名及审核依据。';return;
          }
          try{
            const latest=JSON.parse(localStorage.getItem(key)||'{}');
            latest[e.id]={person:person.value.trim(),result:result.value,proof:proof.value.trim(),time:Date.now()};
            localStorage.setItem(key,JSON.stringify(latest));
          }catch{tip.textContent='保存失败，请检查浏览器存储权限。';return}
          window.activity?.record('提交人工复核','方案 '+(plans.length-Number(choose.value))+' · '+p.funding.label+' · '+e.name+' · '+e.role+' · '+(person.value.trim()||'未登记姓名')+' · '+(r.result||'待审核')+' → '+result.value+' · '+proof.value.trim());
          box.close();draw();
        };
        box.showModal();
      });
    }
    choose.onchange=draw;draw();
  }
  function show(root,read,templates,board){
    let plans;
    try{plans=read()}catch{root.textContent='无法读取历史方案，请检查浏览器本地存储权限。';return}
    if(!plans.length){
      root.innerHTML='<p class="note">尚无历史方案。在 S2 选定融资和对冲方案并保存后，这里会自动汇总。</p><button class="button secondary">前往 S2 选择方案</button>';
      root.querySelector('button').onclick=()=>document.querySelector('[data-module="s2"]').click();
      return;
    }
    const get=id=>templates.find(t=>t.id===id)?.result;
    const common=get('s1')?.sections[0]?.blocks[0]?.data?.common,market=get('s3')?.inputs;
    if(!common||!market||!window.S4Risk?.targets){root.textContent='请检查 S1、S3、S4 模块是否已载入。';return}
    if(state.selectedSection==='review')return reviewPage(root,plans,common,market);
    const live=sharedAlmRates.rate_shock_bp??common.rate_shock_bp;
    const choices=[...new Set([live,200,100,0,-100,-200])];
    root.innerHTML='<div class="eval-tools"><b>'+plans.length+' 个历史方案 · 十亿美元</b><label>统一利率冲击 <select>'+choices.map(bp=>'<option value="'+bp+'">'+shift(bp)+(bp===live?'（S1）':'')+'</option>').join('')+'</select></label></div><div class="eval-results"></div>';
    const select=root.querySelector('select'),out=root.querySelector('.eval-results');
    if(live!==lastLive||!choices.includes(selectedShock))selectedShock=live;
    lastLive=live;
    select.value=String(selectedShock);
    function update(){
      const bp=selectedShock=Number(select.value);
      if(state.selectedSection==='decision'){
        decisions(out,plans,bp,common,market);
        return;
      }
      if(board){
        board.tasks.innerHTML='<h3 class="block-title">S5.02｜人工复核</h3><div class="board-review"></div><div class="manual-decision"></div>';
        reviewPage(board.tasks.querySelector('.board-review'),plans,common,market);
        const decision=board.tasks.querySelector('.manual-decision');
        manualDecision(decision,plans,bp);
        decision.querySelector('h3').textContent='S5.03｜人工决策';
      }
      const rows=plans.map((plan,i)=>{
        const n=plans.length-i;
        try{return describe(plan,n,bp,evaluate(plan,bp,common,market))}
        catch{return {row:'<tr><th>方案 '+n+'</th><td colspan="11">条款不全，暂无法评价</td></tr>',detail:''}}
      });
      const titles=['方案 / 工具','提款融资','NII* 目标','EVE 目标','对比口径','NII* 变动','EVE 变动','对冲净增收','D0 / D90 融资','提款后现金','全年融资费用','D0 对冲支出'];
      out.innerHTML='<h3 class="block-title">01｜方案横向对比</h3>'+
        '<p>按已选方案检验三项目标。最低现金 ≥ 0，全年 NII* 下降 ≤ '+common.nii_limit_b+'，D0 EVE 下降 ≤ '+common.eve_limit_b+'。S2 的 D0 留存目标 1 另列。预警表示仍达标，但余量已进入 S4.05 预警区间。</p>'+
        '<div class="table-wrap"><table><thead><tr>'+titles.map(k=>'<th>'+k+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>r.row).join('')+'</tbody></table></div>'+
        '<p><b>看利率影响</b>　每行用 '+shift(bp)+' 的结果减去该行 0 bp 的结果。第一行只保留融资，第二行加入所选期权和互换。负数表示下降，绝对值越小表示波动越小。</p>'+
        '<p><b>看对冲是否增收</b>　在同一个 '+shift(bp)+' 情景下，用已对冲 NII* 减去未对冲 NII*。正数表示对冲后多赚，负数表示少赚。点击方案编号查看代入计算。</p>'+
        (board?'':'<h3 class="block-title">02｜融资安排与对冲效果</h3><p>沿用保存时的现金、提款、首季利率和合同条款。后三季统一测试 '+shift(bp)+'，各方案按历史编号排列。</p>'+rows.map(r=>r.detail).join(''));
      if(board)out.querySelector('h3').remove();
      out.querySelectorAll('a').forEach(link=>link.onclick=e=>{
        e.preventDefault();
        if(board)return board.detail(link.hash);
        const detail=out.querySelector(link.hash);
        detail.open=true;
        detail.scrollIntoView({block:'start'});
      });
    }
    select.onchange=update;
    update();
  }
  window.S5Evaluation={show};
})();
