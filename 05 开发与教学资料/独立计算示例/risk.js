(() => {
'use strict';
const sum = xs => xs.reduce((x,y)=>x+y,0);
const fmt = x => Number.isFinite(x) ? (Math.abs(x)<0.00005?0:x).toFixed(4) : '待核';
const precise = x=>Number.isFinite(x)?x.toFixed(6):'待核';
const esc = s => escapeHtml(String(s));
const fundingName = f => f.label.split(" ＋ ")[0].trim() || "D0 融资";
const months = Array.from({length:13},(_,i)=>i);
const rules = {cash:0.30,margin:0.50,lead:3}; // 第6周 p25，教学参数
let scenario, signature;
const confirmedChecks = new Set();
function context() {
  const get = id => state.templates.find(t=>t.id===id)?.result;
  const common=get('s1')?.sections[0].blocks[0].data?.common;
  const f=S2Pricing.funding(), inputs=get('s3')?.inputs;
  if(!common?.asset_terms || !inputs?.nodes || !f) return;
  const a={...common,...sharedAlmRates}, settings=S3Pricing.settings();
  const op=S2Pricing.portfolio('option-future'), sw=S2Pricing.portfolio('swap-future');
  return {a,f,settings,inputs:{...inputs,fixedFirst:a.l_float_pct/100},
    options:op?.contracts||[],cost:op?.openingCash||0,swaps:sw?.contracts||[],swapName:sw?.label};
}
// 第6周 p11、25、56、58。按同一套合同分别生成实际利率路径和远期估值路径。
function calculate(c,bp,{prepay=0,spread=0,years=2,long=0,withdraw=0,when=150,arrival=100,recovery=100,delay=0,curve=bp}={}) {
  const {a,f,settings,options,swaps,cost}=c;
  const [,bond,short,loan]=a.asset_terms.map(t=>t.amount_b);
  const dep=a.deposit_interest_bearing_b, debt=a.short_debt_b, floating=a.asset_repricing_b;
  const left=a.deposit_noninterest_b-a.d0_withdrawal_b;
  const first=a.l_float_pct/100, rate=first+bp/10000;
  const inputs={...c.inputs,nodes:c.inputs.nodes.map(([d,r])=>[d,r+(d>360?long/10000:0)])};
  const shock=curve/10000;
  const log=d=>S3Pricing.logDiscount(inputs.nodes,d,shock);
  const df=d=>Math.exp(log(d));
  const forward=m=>{
    const start=Math.floor((m-1)/3)*90;
    return start ? 4*Math.expm1(log(start)-log(start+90)) : first;
  };
  const renewal=f.sale?0:f.rollover;
  const refinance=r=>renewal*(f.floating?r+0.01+spread/10000:0.045)/4;
  const net90=f.sale?f.saleNet(bp):renewal*(1-0.0005);
  const opening=a.cash_b+f.net-a.d0_withdrawal_b-cost;
  const freq=t=>t.frequency==='monthly'?12:4;
  const optFreq=t=>t.instrument.endsWith('M')?12:4;
  const swapCash=(t,r)=>t.side*t.notional*(r-t.fixedRate/100)/freq(t);
  const optCash=(t,r)=>t.notional*Math.max(0,(t.instrument.startsWith('cap')?1:-1)*(r-t.strike/100))/optFreq(t);
  const income=(m,r)=>{
    const q=m%3===0;
    return {
      '长期证券票息':bond*.02/12,
      '短期证券利息':f.sale?(m===3?short*.02/4:0):(m%6===0?short*.02/2:0),
      '固定贷款利息':q?loan*.03/4:0,
      '浮动贷款 Aᵢ':q?(floating-(m>3?prepay:0))*(r+.01)/4:0,
      '有息存款 Bᵢ':-dep*(r-.01)/12,
      '浮动短债 Cᵢ':q?-debt*r/4:0,
      [fundingName(f)+'利息']:m===3?-f.interest:0,
      '接续融资 Fᵢ':q&&m>3?-refinance(r):0
    };
  };
  const path=months.map(m=>{
    const r=m<=3?first:rate, q=m%3===0;
    const items=m?income(m,r):{};
    const fixed=sum(Object.values(items).slice(0,3)),variable=sum(Object.values(items).slice(3,6)),finance=sum(Object.values(items).slice(6));
    const option=m?sum(options.filter(t=>q||optFreq(t)===12).map(t=>optCash(t,r))):0;
    const swap=m>3?sum(swaps.filter(t=>q||freq(t)===12).map(t=>swapCash(t,r))):0;
    const principal=m===0?a.cash_b+f.principal-a.d0_withdrawal_b:
      m===3?net90*arrival/100-f.principal+prepay:m===12?(loan+(f.sale?0:short))*recovery/100-debt-renewal:0;
    const fees=m===0?-f.principal*f.fee-cost:0;
    const extra=m*30===when?-withdraw:0;
    const netInterest=fixed+variable+finance+swap;
    const nii=netInterest+option-(m===0?cost:0);
    // 售券净价款已含应计利息，现金只计一次。
    const cash=principal+fees+extra+netInterest+option-(f.sale&&m===3?short*.02/4:0);
    return {m,items,fixed,variable,finance,swap,option,principal,fees,extra,nii,cash,lag:0};
  });
  if(delay) for(const row of path) {
    if(row.swap<=0) continue;
    row.lag-=row.swap;
    const future=path[row.m+delay/30];
    if(future) future.lag+=row.swap;
  }
  let balance=0;
  for(const row of path) { row.cash+=row.lag; balance+=row.cash; row.balance=balance; }
  const low=path.reduce((x,y)=>y.balance<x.balance?y:x);
  // 共用逐项收付日历。D0 贴现与后续估值日都从这里取数。
  const flows=[];
  const add=(name,day,value)=>flows.push({name,day,value,pv:value*df(day)});
  add('长期证券',2520,bond);
  if(!f.sale) add('短期证券',360,short);
  add('固定贷款',360,loan);
  add('浮动贷款',1080,floating-prepay);
  if(prepay) add('浮动贷款',90,prepay);
  add('有息存款',years*360,-dep);
  add('无息存款',years*360,-left);
  add('浮动短债',360,-debt);
  add(fundingName(f)+'本息',90,-f.due);
  add(f.sale?'售券净回款':'接续融资',90,f.sale?f.saleNet(curve):net90);
  if(!f.sale) add('接续融资',360,-renewal);
  for(let m=1;m<=84;m++) {
    const day=m*30,q=m%3===0,r=forward(m);
    add('长期证券',day,bond*.02/12);
    if(m<=12&&!f.sale&&m%6===0) add('短期证券',day,short*.02/2);
    if(q&&m<=12) {
      add('固定贷款',day,loan*.03/4);
      add('浮动短债',day,-debt*r/4);
      if(m>3&&!f.sale) add('接续融资',day,-refinance(r));
    }
    if(q&&m<=36) add('浮动贷款',day,(floating-(m>3?prepay:0))*(r+.01)/4);
    if(m<=years*12) add('有息存款',day,-dep*(r-.01)/12);
  }
  const parts={'现金':opening};
  for(const {name,pv} of flows) parts[name]=(parts[name]??0)+pv;
  parts['互换']=parts['期权']=0;
  for(const t of swaps) {
    const price=S3Pricing.priceSwap(inputs,{...t,shock,fixedRate:t.fixedRate/100});
    parts['互换']+=price.pv;
    if(delay) for(const row of price.rows) parts['互换']+=Math.max(0,row.float+row.fixedCash)*(df(row.pay+delay)-row.discount);
  }
  for(const t of options) {
    if([4,7,10].some(m=>forward(m)<=0)) {parts['期权']=NaN;break;}
    parts['期权']+=S3Pricing.priceOption(inputs,{...t,shock,strike:t.strike/100,volScale:settings.volScale/100}).pv;
  }
  // 未给出缺款后的补资合同或回收时点，不能沿用原完整方案估值。
  const incomplete=arrival<100||recovery<100||withdraw>0;
  return {path,low,parts,flows,curve,nii:arrival<100||recovery<100?NaN:sum(path.map(x=>x.nii)),
    eve:incomplete?NaN:sum(Object.values(parts)),net90,option:sum(path.map(x=>x.option))};
}
function table(headers,rows) {
  return '<div class="rscroll"><table><thead><tr>'+headers.map(x=>'<th>'+esc(x)+'</th>').join('')+'</tr></thead><tbody>'+
    rows.map(row=>'<tr>'+row.map((v,i)=>'<td>'+ (typeof v==='number'?fmt(v):esc(v))+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
}
const button=(id,name)=>'<button type="button" data-go="'+id+'">'+name+'</button>';
const fold=(title,body)=>'<details><summary>'+title+'</summary>'+body+'</details>';
const status=(v,w)=>!Number.isFinite(v)?'待核':v< -1e-9?'不满足':v<=w+1e-9?'预警':'正常';
function targets(a,b,t) {
  return [
    ['提款融资 · 最低现金',t.low.balance,'D'+t.low.m*30+'　期末 '+fmt(t.path[12].balance),rules.cash],
    ['NII* · 目标余量',a.nii_limit_b+t.nii-b.nii,'收入 '+fmt(t.nii)+'　变动 '+fmt(t.nii-b.nii),rules.margin],
    ['EVE · 目标余量',a.eve_limit_b+t.eve-b.eve,'价值 '+fmt(t.eve)+'　变动 '+fmt(t.eve-b.eve),rules.margin]
  ].map(([title,v,note,w])=>({title,v,note,label:status(v,w)}));
}
function cards(a,b,t) {
  return '<div class="rcards">'+targets(a,b,t).map(({title,v,note,label})=>{
    return '<article data-level="'+label+'"><b>'+title+'</b><em>'+label+'</em><strong>'+fmt(v)+'</strong>'+note+'</article>';
  }).join('')+'</div>';
}
function chart(title,labels,lines,threshold) {
  const values=lines.flatMap(x=>x[1]).filter(Number.isFinite);
  if(!values.length) return '';
  const hi=Math.max(threshold,...values),lo=Math.min(threshold,...values);
  const x=i=>64+650*i/(labels.length-1), y=v=>138-110*(v-lo)/(hi-lo||1);
  const colors=['#225898','#b46a24','#16766f'];
  const grid=[threshold,...[lo,hi].filter(v=>Math.abs(y(v)-y(threshold))>14)].map(v=>'<path d="M64 '+y(v)+'h650" stroke="'+(v===threshold?'#c68152':'#dbe4ed')+'" stroke-dasharray="4 4"/><text x="56" y="'+(y(v)+4)+'" text-anchor="end">'+v.toFixed(2)+'</text>').join('');
  return '<figure><figcaption>'+title+lines.map(([name],k)=>'<b style="color:'+colors[k]+'">● '+name+'</b>').join('')+'</figcaption><svg viewBox="0 0 748 173" role="img" aria-label="'+title+'">'+grid+
    labels.map((l,i)=>'<text x="'+x(i)+'" y="162" text-anchor="middle">'+l+'</text>').join('')+
    lines.map(([name,vs],k)=>vs.map((v,i)=>!Number.isFinite(v)?'':(i&&Number.isFinite(vs[i-1])?'<path stroke="'+colors[k]+'" stroke-width="2.2" d="M'+x(i-1)+' '+y(vs[i-1])+'L'+x(i)+' '+y(v)+'"/>':'')+
    '<circle cx="'+x(i)+'" cy="'+y(v)+'" r="3.5" fill="'+colors[k]+'"><title>'+name+' '+labels[i]+'　'+fmt(v)+'</title></circle>').join('')).join('')+'</svg></figure>';
}
const field=(name,label,v,min=0,max='',step='any')=>'<label>'+label+'<input required type="number" name="'+name+'" value="'+v+'" min="'+min+'" max="'+max+'" step="'+step+'"></label>';
// 估值日先结算，再按 P(0,T) / P(0,t) 计算未到期收付的现值。
function valuations(c,result){
  const {inputs,settings,options,swaps}=c;
  const config={...settings,shock:result.curve};
  const names=[...new Set(result.flows.map(x=>x.name))];
  return months.map(m=>{
    const day=m*30, discount=Math.exp(S3Pricing.logDiscount(inputs.nodes,day,result.curve/10000));
    const rows={'现金':result.parts['现金']};
    for(const name of names) rows[name]=0;
    for(const flow of result.flows) {
      if(flow.day<=day) rows['现金']+=flow.value;
      else rows[flow.name]+=flow.pv/discount;
    }
    for(const [contracts,isOption] of [[options,true],[swaps,false]]) {
      if(!contracts.length) continue;
      const value=S3Pricing.estimateFutureValue(inputs,contracts,day,isOption,config);
      rows['现金']+=value.settledCash;
      value.trades.forEach(({contract:t,pv},i)=>{
        const label=isOption?((t.instrument.endsWith('M')?'月付':'季付')+(t.instrument.startsWith('cap')?' Cap ':' Floor ')+t.strike+'%'):
          ((t.frequency==='monthly'?'月付':'季付')+'互换');
        rows[label+' · '+(i+1)]=pv;
      });
    }
    return {rows,total:sum(Object.values(rows))};
  });
}
function matrix(title,rows){
  const head='<thead><tr><th rowspan="2">'+title+'</th><th>期初</th>'+['一','二','三','四'].map(q=>'<th colspan="3">第'+q+'季度</th>').join('')+'</tr><tr>'+months.map(m=>'<th>D'+m*30+'</th>').join('')+'</tr></thead>';
  return '<div class="rscroll rledger"><table>'+head+'<tbody>'+rows.map(([name,values,mode])=>
    '<tr class="'+(mode||'')+'"><th scope="row">'+esc(name)+'</th>'+values.map((v,i)=>{
      const sign=Math.abs(v)<1e-9?0:Math.sign(v);
      return '<td class="'+(sign>0?'credit':sign<0?'debit':'')+'" title="D'+i*30+' · '+esc(name)+'　'+precise(v)+'">'+
        (mode==='total'||mode==='compare'?fmt(v):!Number.isFinite(v)?'待核':sign?(sign>0?'+':'')+fmt(v):'–')+'</td>';
    }).join('')+'</tr>').join('')+'</tbody></table></div>';
}
function compareChart(title,labels,series,bars){
  const colors=['#23578c','#ca692f','#138478','#7356a4'];
  const values=series.flatMap(s=>s[1]).filter(Number.isFinite);
  if(!values.length)return '<p>曲线条件不支持本次估值。</p>';
  const min=Math.min(0,...values),max=Math.max(0,...values);
  const unit=(max-min||1)/4,scale=10**Math.floor(Math.log10(unit));
  const tick=[1,1.5,2,2.5,3,4,5,6,8,10].find(x=>x*scale>=unit)*scale;
  const lo=Math.floor(min/tick),hi=Math.ceil(max/tick)||1;
  const y=v=>184-156*(v/tick-lo)/(hi-lo);
  const x=i=>72+(bars?(i+.5)*788/labels.length:i*788/(labels.length-1));
  let svg='';
  for(let n=lo;n<=hi;n++){
    const py=y(n*tick);
    svg+='<path d="M72 '+py+'H860" stroke="'+(n?'#e1e9f0':'#9cb1c5')+'"/><text x="60" y="'+(py+4)+'" text-anchor="end">'+Number((n*tick).toPrecision(5))+'</text>';
  }
  svg+=labels.map((l,i)=>'<text x="'+x(i)+'" y="207" text-anchor="middle">'+l+'</text>').join('');
  series.forEach(([name,vs],j)=>{
    const color=colors[j];
    if(!bars) svg+='<path fill="none" stroke="'+color+'" stroke-width="2.6" stroke-linejoin="round" '+(j===1?'stroke-dasharray="7 4"':'')+' d="'+vs.map((v,i)=>Number.isFinite(v)?((i&&Number.isFinite(vs[i-1])?'L':'M')+x(i)+' '+y(v)):'').join(' ')+'"/>';
    vs.forEach((v,i)=>{
      if(!Number.isFinite(v))return;
      const cx=x(i)+(bars?(j-(series.length-1)/2)*46:0),cy=y(v);
      const tip='<title>'+name+' · '+labels[i]+'　'+precise(v)+'</title>';
      svg+=bars?'<rect rx="3" x="'+(cx-19)+'" y="'+Math.min(cy,y(0))+'" width="38" height="'+Math.abs(y(0)-cy)+'" fill="'+color+'">'+tip+'</rect><text x="'+cx+'" y="'+(cy+(v<0?13:-6))+'" text-anchor="middle">'+v.toFixed(3)+'</text>':
        '<circle cx="'+cx+'" cy="'+cy+'" r="4" fill="'+color+'" stroke="white" stroke-width="1.5">'+tip+'</circle>';
    });
  });
  return '<figure class="rcompare"><figcaption>'+title+'<span>'+series.map(([n],i)=>'<b style="color:'+colors[i]+'">● '+n+'</b>').join('')+'</span></figcaption><svg role="img" aria-label="'+title+'" viewBox="0 0 906 222">'+svg+'</svg></figure>';
}
const bpLabel=v=>(v>0?'+':'')+v+' bp';
function eveTrend(name,values,index){
  const label='<tr><td>'+esc(name)+'</td>';
  if(!values.every(Number.isFinite))return label+'<td colspan="4">估值数据不完整</td></tr>';
  const low=Math.min(...values),high=Math.max(...values),span=high-low;
  const color=['#23578c','#b76023','#127a72'][index];
  const x=i=>8+20*i,y=v=>span<1e-10?21:35-28*(v-low)/span;
  const digits=span<.001?7:span<.1?6:4;
  const same=(v,b)=>Math.abs(v-b)<1e-10;
  const cell=b=>'<td>'+b.toFixed(digits)+'<small>'+(span<1e-10?'全部估值日':values.flatMap((v,i)=>same(v,b)?['D'+30*i]:[]).join('、'))+'</small></td>';
  const points=values.map((v,i)=>x(i)+','+y(v)).join(' ');
  const markers=values.map((v,i)=>{
    const ink=span<1e-10?color:same(v,low)?'#b23d34':same(v,high)?'#06725e':color;
    return '<circle cx="'+x(i)+'" cy="'+y(v)+'" r="'+(ink===color?2.6:4.3)+'" fill="'+ink+'" stroke="white"><title>D'+30*i+' · '+v.toFixed(digits)+'</title></circle>';
  }).join('');
  return label+'<td><svg viewBox="0 0 256 42" role="img" aria-label="'+esc(name)+' 结算后 EVE">'+
    '<polyline points="'+points+'" fill="none" stroke="'+color+'" stroke-width="2" stroke-linejoin="round"/>'+markers+'</svg></td>'+
    cell(low)+cell(high)+'<td>'+fmt(values[12]-values[0])+'</td></tr>';
}
function eveSources(c){
  const {a,f}=c;
  const [,bond,short,loan]=a.asset_terms.map(t=>t.amount_b);
  const events=[
    ['D0 · 提款与融资','现金 '+a.cash_b+'，从无息存款 '+a.deposit_noninterest_b+' 中提取 '+a.d0_withdrawal_b+'，剩余 '+(a.deposit_noninterest_b-a.d0_withdrawal_b)+'。'+fundingName(f)+'净到账 '+fmt(f.net)+'。'+(c.cost?'已对冲方案另扣期权保费和手续费 '+fmt(c.cost)+'。':'')],
    ['D90 · 偿还'+fundingName(f),'偿还本金 '+fmt(f.principal)+' 和利息 '+fmt(f.interest)+'。'+(f.sale?'出售短期证券 '+short+'，净回款已含应计利息，此后不再收取票息或本金。':'假设接续融资 '+fmt(f.rollover)+' 按时到账，扣除手续费后偿还旧贷。D180、D270、D360 按'+(f.floating?'季初浮息加 1%':'固定年率 4.5%')+'付息。')],
    ['D360 · 一年期到期','固定贷款 '+loan+' 按季收息。'+(f.sale?'本日仅收回固定贷款本金。':'短期证券 '+short+' 半年收息，两项共收回本金 '+(loan+short)+'。')+'偿还浮动短债 '+a.short_debt_b+(f.sale?'':' 和接续融资 '+fmt(f.rollover))+'，结清后对应现值归零。'],
    ['D720 · 存款估值','有息存款 '+a.deposit_interest_bearing_b+' 按季定息、按月付息，无息存款不付息。两类剩余本金按第 6 周课件第 25 页的两年行为期限估值，客户仍可提前提款。'],
    ['D1080 / D2520 · 长期资产','浮动贷款 '+a.asset_repricing_b+' 按季收息，D1080 收本。长期证券 '+bond+' 按月收息，D2520 收本。D360 后的现金流仍计入剩余现值。']
  ];
  return '<h4>03｜提款、到期与结算安排</h4><p>本金来自 S1，融资与对冲条款沿用 S2。以下按计划到账推演，金额单位为十亿美元。</p><dl class="revents">'+
    events.map(([k,v])=>'<dt>'+esc(k)+'</dt><dd>'+esc(v)+'</dd>').join('')+
    '</dl><p>每个估值日先结算当日收付，再用 S3.01 曲线折现剩余现金流。已对冲方案调用 S3.04、S3.05，已结算款项计入现金，到期工具的剩余价值为零。</p>';
}
function ledgerViews(c,plain,test){
  const {a,f,settings}=c;
  const shock=a.rate_shock_bp, label=bpLabel(shock);
  const scenarios=[['基准 · 0 bp',calculate(plain,0),0,plain]];
  if(shock!==0)scenarios.push(['未对冲 · '+label,calculate(plain,shock),shock,plain]);
  if(c.options.length||c.swaps.length)scenarios.push(['已对冲 · '+label,test,shock,c]);
  function panel(kind,render){
    const labels=scenarios.map(([name])=>name);
    const choices=labels.map((name,i)=>'<button type="button" data-view="'+i+'" aria-pressed="'+(i===0)+'">'+name+'</button>').join('');
    return '<div class="rscenario"><div class="rtabs">'+choices+'</div>'+scenarios.map(([name,r,bp,plan],i)=>'<div data-sheet="'+i+'"'+(i?' hidden':'')+'>'+render(r,bp,plan)+'</div>').join('')+'</div>';
  }
  const cumulative=r=>months.map(i=>sum(r.path.slice(0,i+1).map(x=>x.nii)));
  const nii=panel('nii',(r,bp,plan)=>{
    const rows=Object.keys(r.path[1].items).filter(k=>!f.sale||k!=='接续融资 Fᵢ').map(k=>[k,r.path.map(x=>x.items[k]??0)]);
    if(plan.swaps.length)rows.push(['互换净息',r.path.map(x=>x.swap)]);
    if(plan.options.length){
      const premium=sum(plan.options.map(t=>t.notional*t.quoteRate));
      rows.unshift(['D0 期权保费',months.map(m=>m?0:-premium)],
        ['D0 期权手续费',months.map(m=>m?0:premium-plan.cost)]);
      rows.push(['期权赔付',r.path.map(x=>x.option)]);
    }
    rows.push(['当期 NII*',r.path.map(x=>x.nii),'compare'],['累计 NII*',cumulative(r),'total']);
    return '<p>全年 NII* <strong>'+fmt(r.nii)+'</strong>　首季 '+a.l_float_pct+'%　后三季 '+Number((a.l_float_pct+bp/100).toFixed(4))+'%　·　本金及融资手续费单列。</p>'+matrix('净利息项目',rows);
  });
  const equations=fold('查看逐期公式与付息规则',table(['项目','计算公式','时间'],[
    ['长期证券',a.asset_terms[1].amount_b+' × 2% ÷ 12','每月'],
    ['短期证券',a.asset_terms[2].amount_b+' × 2% ÷ '+(f.sale?4:2),f.sale?'D90 随售券款收取':'D180、D360'],
    ['固定贷款',a.asset_terms[3].amount_b+' × 3% ÷ 4','每季'],
    ['浮动贷款 Aᵢ',a.asset_repricing_b+' × (Lᵢ + 1%) ÷ 4','每季'],
    ['有息存款 Bᵢ','−'+a.deposit_interest_bearing_b+' × (Lᵢ − 1%) ÷ 12','季初定息，月付'],
    ['浮动短债 Cᵢ','−'+a.short_debt_b+' × Lᵢ ÷ 4','每季'],
    [fundingName(f)+'利息','−'+fmt(f.principal)+' × [exp('+(f.rate*100)+'% × 90/360) − 1]','D90'],
    ...(!f.sale?[['接续融资 Fᵢ','−'+fmt(f.rollover)+' × '+(f.floating?'(Lᵢ + 1%)':'4.5%')+' ÷ 4','D180、D270、D360']]:[]),
    ...c.options.map((t,i)=>['期权 '+(i+1)+' · D0 保费','−'+fmt(t.notional)+' × '+Number((t.quoteRate*100).toFixed(6))+'%','D0']),
    ...(c.options.length?[['期权手续费','S2 初始总支出 − 各笔保费合计','D0'],['期权赔付','本金 × 正的行权价差 ÷ 年付息次数','按合同结算日']]:[]),
    ...c.swaps.map((t,i)=>['互换 '+(i+1),fmt(t.notional)+' × '+(t.side>0?'(Lᵢ − '+t.fixedRate+'%)':'('+t.fixedRate+'% − Lᵢ)')+' ÷ '+(t.frequency==='monthly'?12:4),'D90 起息'])
  ]));
  const lines=get=>scenarios.map(([name,r])=>[name,get(r)]);
  const quarterly=r=>[0,4,7,10].map((start,i)=>sum(r.path.slice(start,4+3*i).map(x=>x.nii)));
  const incomeSeries=lines(quarterly);
  const projected=new Map(scenarios.map(([,r,,plan])=>[r,valuations(plan,r)]));
  const eve=panel('eve',r=>{
    const list=projected.get(r);
    const assets=['现金','长期证券','短期证券','固定贷款','浮动贷款','售券净回款'];
    const liabilities=['有息存款','无息存款','浮动短债',fundingName(f)+'本息','接续融资'];
    const names=Object.keys(list[0].rows);
    const rows=[];
    for(const [label,keys] of [['资产',assets],['负债',liabilities],['工具',names.filter(k=>!assets.includes(k)&&!liabilities.includes(k))]]){
      const active=keys.filter(k=>names.includes(k));
      for(const k of active) rows.push([label+' · '+k,list.map(v=>v.rows[k])]);
      if(active.length)rows.push([label+(label==='负债'?'净额':'合计'),list.map(v=>sum(active.map(k=>v.rows[k]))),'compare']);
    }
    rows.push(['EVE',list.map(v=>v.total),'total']);
    return '<p>D0 EVE <strong>'+fmt(list[0].total)+'</strong>　·　资产与应收为正，负债与应付为负。各列按当日结算后估值。</p>'+matrix('剩余现值',rows);
  });
  return {
    nii:nii+compareChart('季度 NII*',['第一季度','第二季度','第三季度','第四季度'],incomeSeries,true)+
      '<p>第一季度含 D0 期权保费和手续费。互换净息及期权赔付在对应结算季度计入。'+(!c.options.length&&!c.swaps.length?'请在 S2 选择工具以查看已对冲结果。':'')+'</p>'+equations,
    eve:eve+'<div class="rscroll reve"><table><thead><tr><th>情景</th><th>D0 → D360 走势</th><th>最低 EVE</th><th>最高 EVE</th><th>全期变化</th></tr></thead><tbody>'+
      scenarios.map(([name,r],i)=>eveTrend(name,projected.get(r).map(v=>v.total),i)).join('')+
      '</tbody></table></div><p>每行独立缩放。悬停查看每 30 天的估值，最高和最低取自这 13 个估值日。</p>'
  };
}

function switchSheet(e){
  const button=e.target.closest('[data-view]');
  if(!button)return;
  const panel=button.closest('.rscenario');
  panel.querySelectorAll('[data-view]').forEach(b=>b.setAttribute('aria-pressed',String(b===button)));
  panel.querySelectorAll('[data-sheet]').forEach(sheet=>sheet.hidden=sheet.dataset.sheet!==button.dataset.view);
}
function show(root,page,go) {
  root.addEventListener?.('click',switchSheet);
  root.onclick=e=>{const id=e.target.closest('[data-go]')?.dataset.go;if(id)go(id)};
  const c=context();
  if(!c) {
    root.innerHTML='<p class="note">请先在 S2 选定可行的 D0 融资和 D90 偿债安排。未选择的衍生工具不会计入测算。</p>'+button('s2','前往 S2 选择方案');
    return;
  }
  const {a,f,options,swaps,settings}=c;
  const key=JSON.stringify(a);
  if(key!==signature) {signature=key;scenario=null}
  const impact=a.rate_shock_bp, shockText=bpLabel(impact);
  const base=calculate(c,0), test=calculate(c,impact);
  const plain={...c,options:[],swaps:[],cost:0};
  const start={prepay:0,bp:a.rate_shock_bp,spread:0,long:0,years:2,withdraw:0,when:150,arrival:100,recovery:100,delay:0};
  scenario ||= {...start};
  const note='<p class="rmeta">'+esc(f.label)+'　·　期权 '+options.length+' 笔　·　'+esc(c.swapName||'未选互换')+'　·　十亿美元</p>';
  const mismatch=(a.confirmed_funding_b>0?'<p class="rwarn">S1 已落实 T+0 融资 '+fmt(a.confirmed_funding_b)+'，原始提款缺口 '+fmt(Math.max(0,a.d0_withdrawal_b-a.cash_b-a.confirmed_funding_b))+'。与 S2 '+esc(fundingName(f))+'是否重叠、计息及到期条款待核，下表仅计 S2 融资。</p>':'')+
    (a.d0_withdrawal_b!==40||a.cash_b!==15?'<p class="rwarn">S1 提款 '+a.d0_withdrawal_b+'，现金 '+a.cash_b+'。已按 S1 资金需求重算 S2 融资额。</p>':'');
  const contract=fold(page==='overview'?'数据来源与计算口径 · 提款、到期与结算':'数据来源与计算口径', (page==='overview'?eveSources(c)+'<p>EVE ＝ 现金 ＋ 资产剩余现值 − 负债剩余现值 ＋ 衍生工具净值。未来收付按 P(0,T) ÷ P(0,t) 折现。</p>':'')+ '<p>S1 提款 '+a.d0_withdrawal_b+'，首季定息 '+a.l_float_pct+'%，S1 冲击 '+a.rate_shock_bp+' bp。S2 表内情景 '+f.shock+' bp，净融资 '+fmt(f.net)+'，期权初始支出 '+fmt(c.cost)+'。S3.01 曲线平移 '+settings.shock+' bp，波动率倍率 '+settings.volScale+'%。仅采用 S2 已选合同，S3 单笔试算不改持仓。</p>'+
    table(['工具','本金','条款','频率'],[...options.map(t=>[t.instrument,t.notional,'行权 '+t.strike+'%',optLabel(t)]),...swaps.map(t=>['互换',t.notional,(t.side>0?'付固定 ':'收固定 ')+t.fixedRate+'%',t.frequency==='monthly'?'月付':'季付'])])+
    '<p>第 6 周 p11、25、56–58。本页 NII* 按项目口径计入互换净息和期权赔付，D0 扣除 S2 期权保费及手续费，融资手续费单列。EVE 按 D0 执行后余额、S3 零息曲线和远期重估，含未来融资净流入与还本付息。存款行为期限默认 2 年，仅为估值假设。目标卡按已选方案与同方案基准比较。明细基准不含衍生品，冲击取 S1 当前值。课件规定上行 200 bp，首季已定，合同不重设。现金按同日先收后付，实际到账和日内顺序待核。</p>');
  function optLabel(t){return t.instrument.endsWith('M')?'月付':'季付'}
  const summary=(label,t,b=base)=>[label,t.low.balance,'D'+t.low.m*30,t.nii,t.nii-b.nii,t.eve,t.eve-b.eve];
  const heads=['情景','最低现金','发生日','NII*','ΔNII*','EVE','ΔEVE'];
  const plotCash=(t,name)=>chart('累计可用现金 · D0 至 D360',months.map(m=>'D'+30*m),[['基准',base.path.map(r=>r.balance)],[name,t.path.map(r=>r.balance)]],rules.cash);
  let part=0;
  const heading=title=>'<h3 class="block-title">'+String(++part).padStart(2,'0')+'｜'+title+'</h3>';
  function overview() {
    const current=calculate(c,f.shock,{curve:settings.shock});
    const variants=[['仅融资',plain],...(options.length&&swaps.length?[['融资＋期权',{...c,swaps:[]}],['融资＋互换',{...c,options:[],cost:0}]]:[]),['完整方案',c]];
    const views=ledgerViews(c,plain,test);
    return heading('三项目标检验')+cards(a,base,test)+'<p>S1 冲击 ' + shockText + '　·　D0 提款 '+a.d0_withdrawal_b+'，融资净到账 '+fmt(f.net)+'，扣费及保费后现金 '+fmt(base.path[0].balance)+'。'+(base.path[0].balance<1-1e-8?'低于 S2 留存目标 1。':'')+'</p>'+
      fold('基准与压力情景对比',table(heads,[summary('同方案基准',base),summary('S1 '+shockText,test),...(impact===200?[]:[summary('课件 +200 bp',calculate(c,200))]),summary('S2 现金流 '+f.shock+' / S3 曲线 '+settings.shock+' bp',current)]))+
      heading('NII* 逐期净利息计算')+views.nii+heading('EVE 资产负债与工具估值')+views.eve;
  }
  function sensitivity(){
    const bp=[...new Set([-100,0,100,200,300,impact])].sort((x,y)=>x-y), data=bp.map(v=>calculate(c,v)), raw=bp.map(v=>calculate(plain,v));
    const plus=calculate(c,1), minus=calculate(c,-1);
    const diff=k=>(plus[k]-minus[k])/2;
    const figures=['nii','eve'].map((k,i)=>chart((i?'ΔEVE':'ΔNII*')+' · 利率冲击 bp',bp,[['仅融资',raw.map(v=>v[k]-raw[bp.indexOf(0)][k])],['已选方案',data.map(v=>v[k]-base[k])]],-(i?a.eve_limit_b:a.nii_limit_b))).join('');
    return heading('利率敏感度')+table(['每 +1 bp · 中心差分','仅融资','已选方案','下降上限'],['nii','eve'].map((k,i)=>[i?'EVE':'NII*',((calculate(plain,1)[k]-calculate(plain,-1)[k])/2).toFixed(6),precise(diff(k)),i?a.eve_limit_b:a.nii_limit_b]))+
      heading('对冲前后变化')+'<p>首季锁定，后三季调整。虚线为下降限额，期权赔付及 D0 期权成本已计入 NII*。</p><div class="rplots">'+figures+'</div>'+
      heading('各利率情景测算')+table(heads,bp.map((v,i)=>summary(v+' bp',data[i])))+
      fold('EVE 分项贡献与衍生工具重估',table(['组成','基准',shockText,'变动','每 bp 影响'],Object.keys(base.parts).map(k=>[k,base.parts[k],test.parts[k],test.parts[k]-base.parts[k],precise((plus.parts[k]-minus.parts[k])/2)])));
  }
  function controls(){
    const s=scenario;
    const notes={
      bp:'1 bp 等于 0.01 个百分点。首季已定息，之后三个季度的参考利率按此变化，估值曲线也同步平移。此处只影响本次测试。',
      withdraw:'在 D0 提款之外，再从无息存款中提取的金额，单位为十亿美元。上限为剩余无息存款 '+fmt(a.deposit_noninterest_b-a.d0_withdrawal_b)+'。填 0 表示没有额外提款。',
      when:'额外提款发生的日期。D150 表示从 D0 起第 150 天。可选 D30 至 D360，每 30 天一个时点。',
      arrival:'D90 付款前实际收到的'+(f.sale?'售券净款':'接续融资净款')+'占计划净额的比例。填 80 表示仅收到 80%，原贷款本息仍须全额支付。',
      recovery:'D360 按时收回的'+(f.sale?'固定贷款':'固定贷款和短期证券')+'本金比例。100 表示全额到账，0 表示当天未到账，未到账部分不直接认定为永久损失。',
      spread:'浮动接续融资的利差额外上升多少个基点。填 50 表示利差从 1% 增至 1.5%，不改变互换合同利率。',
      prepay:'D90 借款人提前归还的浮动贷款本金，单位为十亿美元。银行当日收到现金，后续利息按剩余本金计算，原互换本金保持不变。',
      long:'在整体利率变化基础上，对期限超过一年的零息曲线节点额外调整。填 50 表示长端再上移 0.5 个百分点，用于检验 EVE 对曲线形状的敏感度。',
      years:'计算 EVE 时假设存款本金平均留存的年数。基准与压力使用相同期限。该假设不限制客户提款，也不改变已设定的提款日。',
      delay:'互换应收净额比原结算日推迟的天数。填 30 表示晚一个月全额收款，应付款仍按期支付。超过 D360 才收到的款项不计入年内现金。'
    };
    let index=0;
    function field(name,label,v,min=0,max='',step='any'){
      const id='stress-'+name;
      return '<div class="rparam"><label for="'+id+'">'+label+'</label><sup><button type="button" class="rfoot" data-help="'+esc(notes[name])+'" aria-expanded="false" aria-controls="stress-help" aria-label="'+label+'的说明">'+(++index)+'</button></sup>'+
        '<input id="'+id+'" required type="number" name="'+name+'" value="'+v+'" min="'+min+'" max="'+max+'" step="'+step+'"></div>';
    }
    return '<form>'+field('bp','利率变化 bp',s.bp,-200,300)+field('withdraw','额外提款',s.withdraw,0,a.deposit_noninterest_b-a.d0_withdrawal_b)+field('when','提款日 D',s.when,30,360,30)+field('arrival','D90 净到账 %',s.arrival,0,100)+field('recovery','D360 回款 %',s.recovery,0,100)+
      (f.floating?field('spread','融资利差增加 bp',s.spread):'')+field('prepay','D90 浮贷提前还本',s.prepay,0,a.asset_repricing_b)+field('long','一年以上节点再移 bp',s.long,-200,300)+field('years','存款行为期限（年）',s.years,1.5,3,.5)+(swaps.length?field('delay','互换应收延后（天）',s.delay,0,360,30):'')+
      '<button>运行测试</button><button type="button" data-reset>重置</button><button type="submit" data-reselect>返回 S2 重选方案</button><div id="stress-help" hidden role="status"></div></form>';
  }
  function boundaries(){
    function limit(k,max) {
      let l=0,h=300;
      if(!Number.isFinite(calculate(c,h)[k])) return '待核';
      if(base[k]-calculate(c,h)[k]<max) return '至 +300 bp 未触及';
      for(let i=0;i<24;i++){
        const mid=(l+h)/2;
        if(base[k]-calculate(c,mid)[k]>=max) h=mid; else l=mid;
      }
      return '+'+fmt(h)+' bp';
    }
    const room=Math.min(...test.path.slice(5).map(r=>r.balance));
    return fold('反向压力 · 固定其余条件',table(['检验','边界'],[
      ['NII* 下降 '+a.nii_limit_b,limit('nii',a.nii_limit_b)],['EVE 下降 '+a.eve_limit_b,limit('eve',a.eve_limit_b)],
      [shockText+' · D150 后续不出现负现金的额外提款上限',test.low.balance<0?'已有缺口':Math.min(room,a.deposit_noninterest_b-a.d0_withdrawal_b)]
    ])+'<p>从原始基准平行上移，仅在 0 至 300 bp 内求解。边界只适用当前方案，不作为市场报警值。</p>');
  }
  const s={...scenario,spread:f.floating?scenario.spread:0,delay:swaps.length?scenario.delay:0}, paired=calculate(c,0,{years:s.years}),custom=calculate(c,s.bp,s);
  const desc='<p>压力测试 '+s.bp+' bp　·　D90 净到账 '+s.arrival+'%　·　D360 回款 '+s.recovery+'%'+(s.withdraw?'　·　D'+s.when+' 追加提款 '+s.withdraw:'')+(s.spread?'　·　利差 +'+s.spread+' bp':'')+(s.prepay?'　·　浮贷提前还本 '+s.prepay:'')+(s.delay?'　·　互换应收延后 '+s.delay+' 天':'')+'　·　存款 '+s.years+' 年　·　长端另移 '+s.long+' bp</p>';
  const caution=(s.arrival<100||s.recovery<100||s.withdraw)?'<p class="rwarn">按原合同保留应付款，未计新增补资。额外提款仅从无息存款扣减。回收、替代融资或提款后的估值条件不全，相关指标待核。</p>':'';
  function stress(){
    const tests=[['基准 +200 bp',calculate(c,200)],['D90 未到账',calculate(c,200,{arrival:0})],['D360 未回款',calculate(c,200,{recovery:0})]];
    tests.push(['D90 浮贷提前还本 10',calculate(c,200,{prepay:10})]);
    if(swaps.length)tests.push(['互换应收延后 30 天',calculate(c,200,{delay:30})]);
    const remaining=f.exposure+s.prepay-sum(swaps.map(t=>t.notional*t.side));
    return heading('压力测试结果')+cards(a,paired,custom)+desc+heading('情景参数')+controls()+caution+
      '<p>后三季净浮动付息本金 '+fmt(f.exposure+s.prepay)+'，扣除互换后 '+fmt(remaining)+'。期权按行权条件计入 NII*，全年赔付 '+fmt(custom.option)+'。</p>'+
      heading('压力情景对比')+table(heads,[summary('基准',paired,paired),summary('压力测试情景条件',custom,paired),...tests.map(([name,x])=>summary(name,x))])+
      '<p>拓展测试独立列示，不改变规定检验。到账异常按原付款义务测算现金，缺少替代条款时不推算完整估值。</p>'+
      button('cash','查看测试现金流')+boundaries()+fold('联合压力 · 各利率下的提款空间',table(['利率冲击','提款日余额','此后最低余额','保留预警缓冲可提'],[-100,0,100,200,300].map(v=>{
        const t=calculate(c,v,{...s,withdraw:0}),min=Math.min(...t.path.slice(s.when/30).map(r=>r.balance));
        return [v+' bp',t.path[s.when/30].balance,min,Math.max(0,Math.min(min-rules.cash,a.deposit_noninterest_b-a.d0_withdrawal_b))];
      })));
  }
  function cash(){
    const t=custom,first=t.path.find(r=>r.balance< -1e-9);
    const rows=[['期初现金及本金净额','principal'],['D0 手续费及保费','fees'],['固定资产利息','fixed'],['浮动净息','variable'],['融资利息','finance'],['互换合同净息','swap'],['互换延期调整','lag'],['期权赔付','option'],['额外提款','extra'],['当期净现金','cash'],['累计可用现金','balance']];
    if(f.sale)rows.splice(3,0,['冲回售券已含应计息','accrued']);
    return heading('提款与资金缺口')+table(['D0 余额','最低余额','首次缺口','最大缺口','最迟启动核查'],[[t.path[0].balance,t.low.balance,first?'D'+first.m*30:'无',Math.max(0,-t.low.balance),first?'D'+Math.max(0,first.m*30-rules.lead):'—']])+
      desc+caution+button('stress','调整到账及提款条件')+
      heading('逐期现金流')+table(['现金流项目',...months.map(m=>'D'+30*m)],rows.map(([name,k])=>[name,...t.path.map(r=>k==='accrued'?(r.m===3?-a.asset_terms[2].amount_b*.02/4:0):r[k])]))+
      '<p>D90 预计净到账 '+fmt(t.net90*s.arrival/100)+'，'+esc(fundingName(f))+'本息 '+fmt(f.due)+'。同日先付款、后到账时，偿还贷款后余额为 '+fmt(t.path[2].balance-f.due)+'（不计当日其他收支）。</p>'+heading('累计可用现金变化图')+plotCash(t,'压力测试');
  }
  function monitor(){
    const m=a.nii_limit_b+test.nii-base.nii,v=a.eve_limit_b+test.eve-base.eve;
    const by=d=>'D'+Math.max(0,d-rules.lead);
    const alert=custom.path.find(r=>r.balance<=rules.cash+1e-9);
    const loan=a.asset_terms[3].amount_b, bond=a.asset_terms[2].amount_b;
    function dialog(id,title,day,checks){
      return '<dialog class="rreview" id="'+id+'" aria-labelledby="'+id+'-title"><h3 id="'+id+'-title">'+title+' · 待确认</h3>'+
        '<p>最迟 '+by(day)+' 启动核查，D'+day+' 付款前复核实际到账。金额单位为十亿美元。</p>'+
        '<h4>建议确认岗位与核查事项</h4><dl>'+checks.map(([role,task],index)=>
          '<dt>'+esc(role)+'<button type="button" data-confirm-role="'+index+'" aria-pressed="false" aria-label="'+
          esc(role)+'，已确认">已确认</button></dt><dd>'+esc(task)+'</dd>').join('')+
        '</dl><p>如金额不足或到账晚于付款截止时间，请资金负责人复核缺口并上报。核查完成后点击岗位旁的“已确认”，再次点击可撤销。</p><button type="button" data-close>关闭</button></dialog>';
    }
    const reviews=dialog('d90',f.sale?'售券回款':'接续融资',90,[
      f.sale?['金融市场部 · 证券交易岗','确认面值 '+fmt(bond)+' 的短期证券可按期出售，核实解押条件、成交净价、应计利息与卖券费用。']:
        ['资金管理部 · 融资经办岗','核实授信额度、合同签署和提款条件，确认可按期提取 '+fmt(f.rollover)+'，复核'+(f.floating?'浮动利率及利差':'固定利率')+'和手续费。'],
      ['资金管理部 · 资金结算岗','核对'+(f.sale?'交割单':'放款通知')+'和银行流水。预计净到账 '+fmt(test.net90)+'，确认实际可用金额及入账时间能否覆盖 '+fundingName(f)+' 到期本息 '+fmt(f.due)+'。']
    ])+dialog('d360','到期本金回收',360,[
      ['资金管理部 · 贷款管理岗','与借款人核对固定贷款本金 '+fmt(loan)+' 的还款安排、回款账户和预计到账时间。'],
      ...(!f.sale?[['资金管理部 · 证券结算岗','与托管方核对短期证券本金 '+fmt(bond)+' 的兑付通知和入账时间，票息另列。']]:[]),
      ['资金管理部 · 资金结算岗','对照银行流水核实本金合计 '+fmt(loan+(f.sale?0:bond))+' 是否足额到账。核对短债本金 '+fmt(a.short_debt_b)+(f.sale?'':'、接续融资本金 '+fmt(f.rollover))+' 及当日利息的支付顺序，逐笔检查可用余额。']
    ]);
    const checks=[
      ['提款后现金',test.path[0].balance,status(test.path[0].balance,rules.cash),'资金管理部 · 资金结算岗','D0','核实净到账和保费支出'],
      [f.sale?'售券回款':'接续融资',test.net90,'待确认',f.sale?'金融市场部 · 证券交易岗':'资金管理部 · 融资经办岗',by(90),'核实到账顺序与'+fundingName(f)+'偿付','d90'],
      ['NII* 余量',m,status(m,rules.margin),'风险管理部 · 利率管理岗','定息前 / 报价变化','核查利差和本金匹配'],
      ['EVE 余量',v,status(v,rules.margin),'风险管理部 · 利率管理岗','曲线变化 / 每月','同口径重估资产与负债'],
      ['到期本金回收',loan+(f.sale?0:bond),'待确认','资金管理部 · 贷款管理岗',by(360),'核对回款及偿债先后','d360'],
      ['压力测试最低现金',custom.low.balance,status(custom.low.balance,rules.cash),'风险管理部 · 流动性管理岗',alert?by(alert.m*30):'逐日','核查资金缺口，必要时返回 S2']
    ];
    const grid='<div class="rscroll rchecks"><table><thead><tr>'+
      ['监测事项','测算值','状态','建议负责人（部门 / 岗位）','核查时点','应对'].map(h=>'<th>'+h+'</th>').join('')+
      '</tr></thead><tbody>'+checks.map(([name,value,level,owner,time,action,id])=>{
        const badge=id?'<button type="button" class="rcheck" data-review="'+id+'" aria-haspopup="dialog" aria-label="'+esc(name)+'待确认，查看分工">待确认</button>':'<b>'+level+'</b>';
        return '<tr data-level="'+level+'"><td>'+esc(name)+'</td><td>'+fmt(value)+'</td><td>'+badge+'</td><td>'+owner.split(' · ').map(esc).join('<br>')+'</td><td><span>'+esc(time)+'</span></td><td><span>'+esc(action)+'</span></td></tr>';
      }).join('')+'</tbody></table></div>';
    return '<div class="rmonitor">'+heading('预警设置')+
      '<form>'+field('margin','NII* / EVE 余量 ≤',rules.margin)+field('cash','现金余额 ≤',rules.cash)+field('lead','提前核查天数',rules.lead,0,360,1)+'<button>更新预警</button></form><p>负值表示不满足，零为临界。预警参数不修改 S1 目标。</p>'+
      heading('目标预警状态')+cards(a,base,test)+'<p>S1 '+shockText+' · 根据本次测算提示，未接入实际到账或实时行情。</p>'+
      heading('关键时点与应对')+grid+reviews+desc+button('cash','核对资金路径')+button('s2','回到 S2 查看方案')+'</div>';

  }
  const actions=page==='overview'?'<div class="rquick">'+button('stress','测试其他情景')+button('cash','查看逐期现金流')+button('monitor','查看预警')+'</div>':'';
  root.innerHTML=actions+note+mismatch+({overview,sensitivity,stress,cash,monitor}[page])()+contract;
  if(page==='monitor'){
    for(const trigger of root.querySelectorAll?.('[data-review]')||[]){
      const dialog=root.querySelector('#'+trigger.dataset.review);
      const roles = [...dialog.querySelectorAll('[data-confirm-role]')];
      const title = dialog.querySelector('h3');
      const name = title.textContent.split(' · ')[0];
      const reviewKey = JSON.stringify([c, dialog.id, dialog.querySelector('dl').textContent]);
      function syncReview(){
        const complete = roles.every(role => role.getAttribute('aria-pressed') === 'true');
        const level = complete ? '已确认' : '待确认';
        title.textContent = name+' · '+level;
        trigger.textContent = level;
        trigger.setAttribute('aria-label',name+level+'，查看分工');
        trigger.closest('tr').dataset.level = level;
      }
      for(const role of roles){
        const key = reviewKey+':'+role.dataset.confirmRole;
        role.setAttribute('aria-pressed',String(confirmedChecks.has(key)));
        role.onclick=()=>{
          if(confirmedChecks.has(key)) confirmedChecks.delete(key);
          else confirmedChecks.add(key);
          role.setAttribute('aria-pressed',String(confirmedChecks.has(key)));
          syncReview();
        };
      }
      syncReview();
      trigger.onclick=()=>dialog.showModal();
      dialog.querySelector('[data-close]').onclick=()=>dialog.close();
      dialog.onclick=e=>{
        if(e.target!==dialog)return;
        const box=dialog.getBoundingClientRect();
        if(e.clientX<box.left||e.clientX>box.right||e.clientY<box.top||e.clientY>box.bottom)dialog.close();
      };
    }
  }
  const form=root.querySelector('form');
  if(form && page==='stress')form.onclick=e=>{
    const source=e.target.closest('[data-help]');
    if(!source)return;
    const box=form.querySelector('#stress-help');
    const open=source.getAttribute('aria-expanded')!=='true';
    for(const b of form.querySelectorAll('[data-help]'))b.setAttribute('aria-expanded',String(open&&b===source));
    box.hidden=!open;
    box.textContent='';
    if(open)box.textContent='〔'+source.textContent+'〕'+source.closest('.rparam').querySelector('label').textContent+'　'+source.dataset.help;
  };
  if(form)form.onsubmit=e=>{
    e.preventDefault();
    const values=Object.fromEntries([...new FormData(form)].map(([k,v])=>[k,Number(v)]));
    Object.assign(page==='monitor'?rules:scenario,values);
    window.activity?.record(page==='monitor'?'更新预警参数':e.submitter?.hasAttribute('data-reselect')?'保留情景并重选方案':'运行压力测试',f.label+' · '+window.activity.fields(form));
    if(e.submitter?.hasAttribute('data-reselect')){
      go('s2');
      const heading=document.querySelector('#s2-funding-heading');
      if(heading){
        const back=document.createElement('button');
        back.type='button';
        back.className='button secondary';
        back.textContent='返回 S4.03 · 用原情景复测';
        back.onclick=()=>go('stress');
        heading.before(back);
      }
      return;
    }
    show(root,page,go);
  };
  root.querySelector('[data-reset]')?.addEventListener('click',()=>{scenario=null;show(root,page,go)});
}
window.S4Risk={show,calculate,targets};
})();
