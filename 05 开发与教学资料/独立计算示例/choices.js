const savedFundingChoices = {};
const savedProtection = {};
let savedFundingScenario = false;
let lastFundingShockBp;

function fundingInputs(){
  const a={...bundledResults.find(t=>t.id==='s1').result.sections[0].blocks[0].data.common,...sharedAlmRates};
  const cash=a.cash_b, withdrawal=a.d0_withdrawal_b, need=Math.max(0,withdrawal+1-cash);
  const balance=cash+need-withdrawal;
  const message='S1 提款 '+withdrawal+'，现金 '+cash+'，留存目标 1，S2 独立方案需净到账 '+need+'。'+
    (a.confirmed_funding_b?'S1 已落实融资 '+a.confirmed_funding_b+'，重叠及成本待核，未叠加。':'');
  return {cash,withdrawal,need,balance,message};
}
function bridge(terms,need){
  const {fee,rate,cap,collateralFactor}=terms;
  const principal=Math.min(need/(1-fee),cap,collateralFactor?40*collateralFactor:Infinity);
  const net=principal*(1-fee),interest=principal*Math.expm1(rate/4),due=principal+interest;
  return {principal,net,interest,due,rollover:due/.9995};
}
// Browsing a plan never changes the selected hedge or its inputs.
let visibleProtection = 's2-option-heading';
function activateProtectionTabs(risk, swaps) {
  const tabs = document.getElementById('s2-option-heading');
  const swapPanel = document.getElementById('s2_swap_risk');
  if (!tabs || !risk || !swaps) return;
  risk.id = 's2-option-panel';
  swapPanel.querySelector('.block-title').hidden = true;
  const views = [
    { id: tabs.id, panel: risk, label: '期权方案' },
    { id: swapPanel.id, panel: swapPanel, label: '互换方案' }
  ];
  function show(id) {
    visibleProtection = id;
    for (const view of views) {
      view.panel.hidden = view.id !== id;
      view.button.setAttribute('aria-pressed', String(view.id === id));
    }
  }
  for (const view of views) {
    const button = view.button = document.createElement('button');
    button.type = 'button';
    button.textContent = view.label;
    button.setAttribute('aria-controls', view.panel.id);
    tabs.append(button);
    const link = document.querySelector('#section-nav [aria-controls="s2-option-heading"]');

    button.addEventListener('click', () => {
      show(view.id);
      link?.click();
      button.focus({ preventScroll: true });
    });
  }
  show(visibleProtection);
}

function activateFundingChoices() {
  const output = document.querySelector('#s2_funding_3 .note');
  if (!output) return;
  const results = document.createElement('div');
  output.after(results);
  const decision = document.createElement('section');
  decision.className = 'decision-summary';
  decision.setAttribute('aria-labelledby', 'funding-summary-title');
  document.querySelector('#s2-funding-heading').after(decision);
  const risk = document.querySelector('#s2_rate_risk .note');
  const swaps = document.querySelector('#s2_swap_risk .note');
  activateProtectionTabs(risk, swaps);
  const choices = savedFundingChoices;
  const {cash,withdrawal,need,balance,message:fundingNote}=fundingInputs();
  const intro=document.querySelector('#main-content .content-head p');
  if(intro) intro.textContent=fundingNote;
  const caseAlm = bundledResults.find((entry) => entry.id === 's1').result.sections[0].blocks[0];
  const almDefaults = caseAlm.data.common;
  const scenarioBp = sharedAlmRates.rate_shock_bp ?? Number(almDefaults.rate_shock_bp);
  const baseRate = (sharedAlmRates.l_float_pct ?? Number(almDefaults.l_float_pct)) / 100;
  const shockChanged = scenarioBp !== (lastFundingShockBp ?? Number(almDefaults.rate_shock_bp));
  let useShock = savedFundingScenario = shockChanged || savedFundingScenario;
  lastFundingShockBp = scenarioBp;
  const shockLabel = (scenarioBp > 0 ? '+' : scenarioBp < 0 ? '−' : '') + Math.abs(scenarioBp) + ' bp';
  const priceAt = (bp) => 99.25 - 1.5 * Math.max(0, bp) / 200;
  const terms = [
    { cap: 5, rate: 0.06, fee: 0.001 },
    { cap: 30, rate: 0.04, fee: 0.0005, collateralFactor: 0.9 },
    { cap: 30, rate: 0.06, fee: 0.001 }
  ];
  const fmt = (amount) => amount.toFixed(4);
  const pct = (rate) => Number((rate * 100).toFixed(4)) + '%';
  const pricingShock = () => useShock ? scenarioBp : 0;
  let brief;
  const hedges = {};

  function renderDecision(message = '') {
    decision.innerHTML = '<h3 id="funding-summary-title">融资与对冲决策摘要</h3>' +
      '<p>金额单位为十亿美元。'+fundingNote+'</p>';
    if (!brief) {
      const status = document.createElement('p');
      status.textContent = message;
      decision.append(status);
      return;
    }
    const { net, sale, floating, interest, initialFee, rollover, baseFlows, shockedFlows, exposure } = brief;
    decision.insertAdjacentHTML('beforeend', '<p><strong>' + escapeHtml(choices.initial.name + '＋' + choices.later.name) +
      '</strong> · 有条件可行 · 当前现金流表使用' + (useShock ? escapeHtml(shockLabel) : '基准') + '情景。</p>');
    const financingRows = [baseFlows, shockedFlows].map((flows, index) => {
      const rate = baseRate + (index ? scenarioBp / 10000 : 0);
      const cost = initialFee + interest + (sale ? 0 : rollover * (0.0005 + 0.75 * (floating ? rate + 0.01 : 0.045)));
      let balance = flows[0];
      let lowest = Infinity;
      let lowestDay = 0;
      for (let month = 1; month < flows.length; month++) {
        balance += flows[month];
        if (balance < lowest) {
          lowest = balance;
          lowestDay = month * 30;
        }
      }
      return [index ? shockLabel + ' 压力' : '基准', fmt(net), fmt(flows[0]), fmt(cost),
        'D' + lowestDay + ' · ' + fmt(lowest), fmt(balance)];
    });
    const decisionTable = (label, headers, rows) => '<div class="table-wrap" tabindex="0" aria-label="' + label +
      '"><table><thead><tr>' + headers.map((header) => '<th scope="col">' + header).join('') +
      '</tr></thead><tbody>' + rows.map(([name, ...values]) => '<tr><th scope="row">' + escapeHtml(name) + '</th>' +
        values.map((value) => '<td>' + escapeHtml(value) + '</td>').join('') + '</tr>').join('') + '</tbody></table></div>';
    const contracts = savedProtection.optionPortfolio?.contracts || [];
    const optionSummary = contracts.length ? contracts.map((t, index) => {
      const cap = t.instrument.startsWith('cap');
      const frequency = t.instrument.endsWith('M') ? '月付' : '季付';
      const name = cap ? 'Cap（利率上限）' : 'Floor（利率下限）';
      const trigger = cap ? '高于' : '低于';
      const number = contracts.length > 1 ? '第 ' + (index + 1) + ' 笔 · ' : '';
      return '<p>' + escapeHtml(number + '买入' + frequency + ' ' + name + '，名义本金 ' +
        Number(t.notional) + ' 十亿美元，保费率 ' + pct(t.quoteRate) + '。季初参考利率' +
        trigger + '执行利率 ' + t.strike + '% 时获得赔付。') + '</p>';
    }).join('') : '<p>尚未选择期权。请在下方期权方案中选择工具并填写名义本金。</p>';
    decision.insertAdjacentHTML('beforeend', decisionTable('融资情景对比',
      ['融资情景', 'D0 净到账', 'D0 现金', '首年融资利息及手续费', 'D0 后最低期末现金', 'D360 现金'], financingRows) +
      '<p>现金按逐期净流量累计。融资费用含借款利息与手续费。卖券情景的折价和费用计入回款。</p>' +
      '<h4>所选期权方案</h4>' + optionSummary);
  }

  function showFeasibility(status, text) {
    const badge = document.createElement('strong');
    badge.className = 'funding-verdict';
    badge.dataset.state = status === '不可行' ? 'blocked' : status === '有条件可行' ? 'conditional' : 'ready';
    badge.textContent = status;
    output.replaceChildren(badge, text);
  }

  function update(keepPosition = false) {
    if (!keepPosition) {
      brief = undefined;
      delete hedges.option;
      delete hedges.swap;
      results.replaceChildren();
      if (risk) risk.textContent = '请先选择可行的融资组合。';
      if (swaps) swaps.textContent = '请先选择可行的融资组合。';
    }
    delete savedProtection.funding;
    const { initial, later } = choices;
    if (!initial) {
      output.textContent = later ? later.name + '已选择。选定 D0 工具后，才能按旧贷应还金额判断组合是否可行。' : '先选择 D0 融资工具，再选择 D90 偿债安排。';
      renderDecision(output.textContent);
      return;
    }
    const { cap, rate, fee, collateralFactor } = terms[initial.index];
    const {principal,net,interest,due,rollover}=bridge(terms[initial.index],need);
    if (net < need - 1e-8) {
      showFeasibility('不可行', '｜' + initial.name + '最多净到账 ' + fmt(net) + '，距离 D0 提款后保留现金 1 的要求仍差 ' + fmt(need - net) + '。');
      renderDecision(output.textContent);
      return;
    }
    if (!later) {
      showFeasibility('D0 可行', '（按题设到账假设）｜' + initial.name + '净到账 '+net.toFixed(4)+'，提款及扣费后现金 '+balance+'。请选择 D90 偿债安排。');
      renderDecision(output.textContent);
      return;
    }
    const sale = later.index === 0;
    const floating = later.index === 2;
    const scenarioRate = baseRate + (useShock ? scenarioBp / 10000 : 0);
    const scenarioPrice = priceAt(useShock ? scenarioBp : 0);
    const scenarioLabel = useShock ? shockLabel : '基准';
    const accrued = 30 * 0.02 * 90 / 360;
    const proceeds = (price) => (30 * price / 100 + accrued) * (1 - 0.0005);

    const collateral = collateralFactor ? '强化 A 需占用合格抵押品市值 ' + fmt(principal / collateralFactor) + '，在题设可用市值 40 以内。' : '';
    const status = sale && proceeds(priceAt(scenarioBp)) < due ? '不可行' : '有条件可行';
    const explanation = sale
      ? '基准和 ' + shockLabel + ' 情景的卖券净款分别为 ' + fmt(proceeds(99.25)) + '、' + fmt(proceeds(priceAt(scenarioBp))) + '，旧贷应还 ' + fmt(due) + '。须确认 D90 回款先于旧贷扣款，涉及抵押时须落实解押。'
      : 'D90 接续需借款 ' + fmt(rollover) + '，扣费后可覆盖旧贷。须确认授信、抵押和按时到账，并核对 D360 偿债现金。';
    showFeasibility(status, '｜' + initial.name + '＋' + later.name + '\nD0 提款及扣费后现金 '+balance+'。' + collateral + '\n' + explanation);
    if (status === '不可行') {
      renderDecision(output.textContent);
      return;
    }

    const matrix = caseAlm.components.find((component) => component.type === 'matrix');
    const rows = matrix.rows.map((row) => ({
      ...row, cells: row.cells.map((cell) => cell.split('\n')[0])
    }));
    const makeRow = (label, group = '固定金额') => ({ label, group, cells: Array(13).fill('') });
    const notes = [];
    function cite(row, day, value, explanation) {
      notes.push(explanation);
      row.cells[day / 30] = { value, number: notes.length };
    }
    rows[0].label = '本金流入（含借款）';
    rows[1].label = '本金流出（含提款）';
    rows[1].cells[0] = '−'+withdrawal;
    cite(rows[0], 0, '+' + fmt(principal), 'D0 借款本金 Q：净需求 '+need+'，Q = '+need+' ÷ (1 − ' + pct(fee) + ') = ' + fmt(principal) + '。');
    const fees = makeRow('融资手续费');
    cite(fees, 0, '−' + fmt(principal * fee), 'D0 手续费 = Q × ' + pct(fee) + ' = ' + fmt(principal * fee) + '。');
    const oldInterest = makeRow(initial.name + '利息');
    cite(oldInterest, 90, '−' + fmt(interest), 'D90 旧贷利息 = Q × [exp(' + pct(rate) + ' × 90/360) − 1] = ' + fmt(interest) + '。');
    rows[1].cells[3] = { value: '−' + fmt(principal), number: 1 };
    rows.splice(2, 0, fees);
    rows.splice(6, 0, oldInterest);
    if (sale) {
      const saleRow = makeRow('售券净回款（' + scenarioLabel + '）');
      cite(saleRow, 90, '+' + fmt(proceeds(scenarioPrice)), 'D90 ' + scenarioLabel + '售券净款 = [30 × ' + scenarioPrice + '/100 + (30 × 2% × 90/360)] × (1 − 0.05%) = ' + fmt(proceeds(scenarioPrice)) + '。');
      rows.splice(7, 0, saleRow);
      cite(rows[0], 360, '+20', '短期证券已出售，D360 资产本金回收只剩固定贷款 20。');
      const coupon = rows.find((row) => row.label === '较短期证券票息');
      cite(coupon, 180, '0', '出售后不再收取 D180、D360 短期证券票息。D0 至 D90 的应计利息已计入卖券全价。');
      coupon.cells[12] = coupon.cells[6];
    } else {
      cite(rows[0], 90, '+' + fmt(rollover), 'D90 接续本金 = 旧贷本息 ' + fmt(due) + ' ÷ (1 − 0.05%) = ' + fmt(rollover) + '。');
      cite(fees, 90, '−' + fmt(rollover * 0.0005), 'D90 接续手续费 = 接续本金 × 0.05% = ' + fmt(rollover * 0.0005) + '。');
      cite(rows[1], 360, '−' + fmt(19 + rollover), 'D360 本金流出 = 原浮动短债本金 19 + 接续融资本金 ' + fmt(rollover) + '。');
      const newInterest = makeRow('接续融资利息', floating ? '浮动利息' : '固定金额');
      cite(newInterest, 180, floating ? '−' + fmt(rollover * (scenarioRate + 0.01) / 4) : '−' + fmt(rollover * 0.045 / 4), floating
        ? 'Fᵢ = 接续本金 ' + fmt(rollover) + ' × (' + pct(scenarioRate) + ' + 1%) × 90/360 = ' + fmt(rollover * (scenarioRate + 0.01) / 4) + '。第 2 至第 4 季按此情景利率计息。'
        : '每季接续利息 = 接续本金 ' + fmt(rollover) + ' × 4.5% × 90/360 = ' + fmt(rollover * 0.045 / 4) + '。');
      for (const index of [9, 12]) newInterest.cells[index] = newInterest.cells[6];
      rows.splice(floating ? rows.length : 7, 0, newInterest);
    }
    const opening = makeRow('期初可动用现金');
    opening.cells[0] = '+'+cash;
    rows.unshift(opening);
    const floatingFlows = [
      { symbol: 'Aᵢ', amount: (rate) => 55 * (rate + 0.01) / 4, sign: '+', formula: '55 × (Lᵢ + 1%) ÷ 4' },
      { symbol: 'Bᵢ', amount: (rate) => 96 * (rate - 0.01) / 12, sign: '−', formula: '96 × (Lᵢ − 1%) ÷ 12' },
      { symbol: 'Cᵢ', amount: (rate) => 19 * rate / 4, sign: '−', formula: '19 × Lᵢ ÷ 4' }
    ];
    for (const flow of floatingFlows) {
      const row = rows.find((item) => item.label.includes(flow.symbol));
      const first = fmt(flow.amount(baseRate));
      const rest = fmt(flow.amount(scenarioRate));
      notes.push(flow.symbol + ' = ' + flow.formula + '。Q1 季初已锁定 ' + pct(baseRate) + '，每期 ' + first + '。Q2 至 Q4 按 ' + pct(scenarioRate) + '，每期 ' + rest + '。');
      row.cells = row.cells.map((cell, index) => cell
        ? { value: flow.sign + (index <= 3 ? first : rest), number: notes.length } : cell);
    }
    const cellHtml = (cell) => typeof cell === 'object'
      ? '<td class="funding-new"><span class="funding-figure">' + escapeHtml(cell.value) + '<sup><button type="button" data-note="' + cell.number + '" aria-label="查看计算 ' + cell.number + '">' + cell.number + '</button></sup></span></td>'
      : '<td class="' + (cell.startsWith('+') ? 'alm-in' : cell.startsWith('−') ? 'alm-out' : '') + '">' + (escapeHtml(cell) || '–') + '</td>';
    const body = rows.map((row, index) => '<tr>' + (row.group !== rows[index - 1]?.group
      ? '<th class="alm-rowgroup" scope="rowgroup" rowspan="' + rows.filter((item) => item.group === row.group).length + '">' + row.group.slice(0, 2) + '<br>' + row.group.slice(2) + '</th>' : '')
      + '<th scope="row">' + escapeHtml(row.label) + '</th>' + row.cells.map(cellHtml).join('') + '</tr>').join('');
    const netFlows = matrix.cols.map((_, index) => rows.reduce((sum, row) => {
      const cell = row.cells[index];
      const value = typeof cell === 'object' ? cell.value : cell;
      return sum + (Number(value.replace('−', '-')) || 0);
    }, 0));
    if (risk) {
      const quarterEnds = [3, 6, 9, 12];
      const signed = (amount) => {
        const rounded = Number(fmt(amount));
        return (rounded > 0 ? '+' : rounded < 0 ? '−' : '') + fmt(Math.abs(rounded));
      };
      const scenarioFlows = (basisPoints) => netFlows.map((amount, index) => {
        const requestedRate = baseRate + basisPoints / 10000;
        let adjusted = amount;
        if (index > 3) {
          floatingFlows.forEach((flow) => {
            if (flow.symbol !== 'Bᵢ' && !quarterEnds.includes(index)) return;
            const difference = Number(fmt(flow.amount(requestedRate))) - Number(fmt(flow.amount(scenarioRate)));
            adjusted += flow.sign === '+' ? difference : -difference;
          });
          if (floating && quarterEnds.includes(index)) {
            const coupon = (rate) => Number(fmt(rollover * (rate + 0.01) / 4));
            adjusted += coupon(scenarioRate) - coupon(requestedRate);
          }
        }
        if (sale && index === 3) {
          adjusted += Number(fmt(proceeds(priceAt(basisPoints)))) - Number(fmt(proceeds(scenarioPrice)));
        }
        return Number(fmt(adjusted));
      });
      const baseFlows = scenarioFlows(0);
      const shockedFlows = scenarioFlows(scenarioBp);
      const changes = shockedFlows.map((value, index) => Number(fmt(value - baseFlows[index])));
      const exposure = 60 + (floating ? rollover : 0);
      savedProtection.funding = { ...terms[initial.index], principal, interest, net, due, fee, sale, floating, rollover, exposure,
        saleNet: bp => proceeds(priceAt(bp)), label: initial.name + ' ＋ ' + later.name, baseRate, scenarioBp, shock: pricingShock() };
      if (keepPosition) {
        for (const key of ['optionPortfolio', 'swapPortfolio']) {
          if (savedProtection[key]) savedProtection[key] = { ...savedProtection[key], shock: pricingShock() };
        }
      }
      brief = { net, sale, floating, interest, initialFee: principal * fee, rollover, baseFlows, shockedFlows, exposure };
      renderDecision();
      if (!keepPosition) {
        const riskRows = [
          ['季度净浮动付息本金敞口', matrix.cols.map((_, index) => quarterEnds.includes(index)
            ? fmt(96 + 19 - 55 + (floating && index > 3 ? rollover : 0)) : '–')],
          ['现金净流量｜基准 Lᵢ', baseFlows.map(signed)],
          ['现金净流量｜Lᵢ ' + shockLabel, shockedFlows.map(signed)],
          ['现金净流量变动｜变化情景 − 基准', changes.map(signed)]
        ];
        risk.innerHTML = '<p class="risk-selection"><strong>D0 融资</strong> ' + escapeHtml(initial.name) + '　·　<strong>D90 偿债</strong> ' + escapeHtml(later.name) + '</p><div class="table-wrap alm-matrix funding-matrix"><table><colgroup><col class="risk-label-col"><col span="13"></colgroup><thead><tr><th rowspan="2">项目</th>' +
          matrix.colGroups.map((group) => '<th colspan="' + group.span + '">' + escapeHtml(group.name) + '</th>').join('') +
          '</tr><tr>' + matrix.cols.map((col) => '<th>' + escapeHtml(col) + '</th>').join('') + '</tr></thead><tbody>' +
          riskRows.map(([label, cells], index) => {
            const total = index === 3 ? '<span id="risk-nii-total" class="risk-nii-total" role="tooltip">NII = ' +
              signed(changes.reduce((sum, value) => sum + value, 0)) + ' 十亿美元</span>' : '';
            return (index === 3 ? '<tr class="risk-change-row" tabindex="0" aria-describedby="risk-nii-total">' : '<tr>') +
              '<th scope="row">' + escapeHtml(label) + total + '</th>' +
            cells.map((value) => '<td class="' + (index !== 3 ? '' : value.startsWith('+') ? 'alm-in' : value.startsWith('−') ? 'alm-out' : '') + '">' + escapeHtml(value) + '</td>').join('') + '</tr>'; }).join('') + '</tbody></table></div>' +
          '<p class="risk-caption">金额单位为十亿美元。敞口按各季度计息本金列示。Q1 两个情景均按已锁定的 ' + pct(baseRate) + ' 计息，利率变化自 Q2 起生效。D0 净流量含期初现金 '+cash+'。</p>';
        const updateHedge = (key, value) => {
          hedges[key] = value;
          renderDecision();
        };
        const clearSelection = {};
        if (swaps) clearSelection.swap = activateSwapProtection(swaps, risk, baseRate, changes, exposure, scenarioBp / 10000, shockLabel, pricingShock, updateHedge, clearSelection);
        clearSelection.option = activateRateProtection(risk, baseRate, changes, exposure, scenarioBp / 10000, shockLabel, pricingShock, updateHedge, clearSelection);
      }
    }
    const netRow = '<tfoot><tr><th colspan="2" scope="row">现金净流量（D0 含期初现金）</th>' +
      netFlows.map((value) => {
        const rounded = Number(fmt(value));
        return '<td class="' + (rounded > 0 ? 'alm-in' : rounded < 0 ? 'alm-out' : '') + '">' +
          (rounded > 0 ? '+' : rounded < 0 ? '−' : '') + fmt(Math.abs(rounded)) + '</td>';
      }).join('') + '</tr></tfoot>';
    const view = keepPosition ? document.createElement('div') : results;
    view.innerHTML = '<h4>逐期现金流（十亿美元）</h4><div class="table-wrap alm-matrix funding-matrix"><table><colgroup><col class="funding-group-col"><col class="funding-label-col"><col span="13"></colgroup><thead><tr><th colspan="2" rowspan="2">现金流项目</th>' +
      matrix.colGroups.map((group) => '<th colspan="' + group.span + '">' + escapeHtml(group.name) + '</th>').join('') +
      '</tr><tr>' + matrix.cols.map((col) => '<th>' + escapeHtml(col) + '</th>').join('') + '</tr></thead><tbody>' + body +
      '</tbody>' + netRow + '</table></div><fieldset class="funding-scenarios"><legend>利率情景 · Q1 Lᵢ ' + pct(baseRate) + '，Q2–Q4 Lᵢ ' + pct(scenarioRate) + '</legend>' +
      [['base', '基准 Lᵢ'], ['shock', '浮动利率 Lᵢ ' + shockLabel]].map(([value, label]) =>
        '<label class="funding-choice"><input type="radio" name="funding-scenario" value="' + value + '"' + (useShock === (value === 'shock') ? ' checked' : '') + '>' + label + '</label>').join('') +
      '</fieldset><ol class="funding-calculations" aria-label="计算说明" hidden>' + notes.map((text, index) =>
        '<li hidden tabindex="-1" value="' + (index + 1) + '" data-calculation="' + (index + 1) + '">' + escapeHtml(text) + '</li>').join('') + '</ol>';
    if (keepPosition) {
      const selector = '.funding-scenarios';
      const controls = results.querySelector(selector);
      const top = controls.getBoundingClientRect().top;
      for (const part of ['.funding-matrix', '.funding-calculations']) {
        results.querySelector(part).replaceWith(view.querySelector(part));
      }
      controls.querySelector('legend').textContent = view.querySelector(selector + ' legend').textContent;
      const shift = controls.getBoundingClientRect().top - top;
      if (Math.abs(shift) >= 1) window.scrollBy({ top: shift, behavior: 'instant' });
    } else {
      results.querySelectorAll('[name="funding-scenario"]').forEach((input) => input.addEventListener('change', () => {
        useShock = savedFundingScenario = input.value === 'shock';
        update(true);
      }));
    }
    results.querySelectorAll('[data-note]').forEach((button) => button.addEventListener('click', () => {
      const detail = results.querySelector('[data-calculation="' + button.dataset.note + '"]');
      const calculations = detail.parentElement;
      calculations.querySelectorAll('li').forEach((item) => { item.hidden = item !== detail; });
      calculations.hidden = false;
      detail.focus({ preventScroll: true });
      detail.scrollIntoView({ block: 'center' });
    }));
  }

  for (const [key, id] of [['initial', 's2_funding_1'], ['later', 's2_funding_2']]) {
    const group = document.getElementById(id);
    group.querySelectorAll('tbody tr').forEach((row, index) => {
      const cell = row.cells[0];
      const name = cell.textContent;
      const input = document.createElement('input');
      input.type = 'radio';
      input.name = 'funding-' + key;
      input.checked = choices[key]?.index === index;
      const label = document.createElement('label');
      label.className = 'funding-choice';
      label.append(input, name);
      cell.replaceChildren(label);
      input.addEventListener('change', () => keepFundingControlPosition(input, () => {
        choices[key] = { name, index };
        delete savedProtection.optionPortfolio;
        delete savedProtection.swapPortfolio;
        update();
      }));
    });
  }
  const reminder = document.createElement('p');
  reminder.className = 'note';
  reminder.textContent = fundingNote;
  document.querySelector('#s2_funding_1 .block').append(reminder);
  update();
}

function hedgeSummary(kind, before, after, format) {
  const option = kind === '期权';
  const formula = option
    ? '原现金净流量变动 + 变化情景期权赔付 − 基准期权赔付 − 当期保费及手续费（仅 D0 扣除）。'
    : '原现金净流量变动 + 变化情景互换净现金流 − 基准互换净现金流。';
  const effective = after > before;
  const card = document.createElement('p');
  card.className = 'option-effectiveness';
  card.setAttribute('aria-live', 'polite');
  card.innerHTML = `
    <span class="quote-rule"><b>逐期计算：</b><span>${formula}</span></span>
    <span class="quote-rule"><b>判断规则：</b><span>加入${kind}后的全年合计严格大于原现金净流量变动的全年合计时，判为有效。</span></span>
    <span class="quote-totals">
      <span>原全年合计 <b>${format(before / 10000)}</b></span>
      <span>加入${kind}后全年合计 <b>${format(after / 10000)}</b></span>
      <span>${option ? '差额' : '改善'} <b>${format((after - before) / 10000)} <small>十亿美元</small></b></span>
      <span class="quote-status">当前${kind}<strong data-state="${effective ? 'ready' : 'blocked'}">${effective ? '有效' : '无效'}</strong></span>
    </span>`;
  return card;
}

function activateRateProtection(risk, baseRate, changes, exposure, rateDelta, shockLabel, pricingShock, updateHedge, clearSelection) {
  const quotes = [
    [1, 2.15, 0.05], [2, 1.25, 0.15], [3, 0.55, 0.45],
    [4, 0.25, 1.15], [5, 0.10, 2.00]
  ];
  const monthlyFactor = (1 + Math.exp(0.02 / 12) + Math.exp(0.02 / 6)) / 3;
  const tools = [4, 12].flatMap((frequency) => quotes.flatMap(([strike, cap, floor]) => {
    const factor = frequency === 12 ? monthlyFactor : 1;
    return [
      { kind: 'Cap', strike, premium: cap * factor, frequency },
      { kind: 'Floor', strike, premium: floor * factor, frequency }
    ];
  }));
  const panel = document.createElement('fieldset');
  panel.className = 'funding-scenarios protection-controls';
  panel.innerHTML = '<legend>期权保护</legend><div class="protection-modes">' +
    [['net', '净额保护'], ['group', '分组保护']].map(([value, label]) =>
      '<label class="funding-choice"><input type="radio" name="protection-mode" value="' + value + '">' + label + '</label>').join('') +
    '</div><p>净额保护针对季度敞口。分组保护可同时管理月度和季度敞口。填写名义本金即可选用对应工具。月付保费率为对应季付工具的保费率 × [1 + exp(2%/12) + exp(2%/6)] ÷ 3。每笔工具另收名义本金的 0.025% 作为手续费。</p>' +
    '<div class="table-wrap protection-quotes" hidden><table><thead><tr><th>工具</th><th>执行利率</th><th>保费率</th><th>名义本金</th><th>责任人</th><th>操作</th></tr></thead><tbody></tbody></table><button type="button" class="button secondary" data-add-tool>添加工具</button></div>' +
    '<p class="protection-status" aria-live="polite"></p>';
  risk.querySelector('.funding-matrix').before(panel);
  const body = risk.querySelector('.funding-matrix table');
  const summary = panel.querySelector('.protection-status');
  const editor = panel.querySelector('.protection-quotes');
  const editorRows = editor.querySelector('tbody');
  const examples = document.createElement('div');
  examples.className = 'protection-examples';
  risk.append(examples);
  let mode;
  const strategies = [
    ['季付低成本', 'net', [[4, 4, exposure]]],
    ['季付较强保护', 'net', [[4, 3, exposure]]],
    ['月付低成本', 'group', [[12, 4, exposure]]],
    ['月付较强保护', 'group', [[12, 3, exposure]]],
    ['月付 Cap＋季付 Floor', 'group', [[12, 4, 96], [4, 3, 96 - exposure, 'Floor']]],
    ['季付 Cap 2%', 'net', [[4, 2, exposure]]],
    ['月付 Cap 2%', 'group', [[12, 2, exposure]]]
  ];
  const toolAt = (frequency, kind, strike) => tools.find((tool) =>
    tool.frequency === frequency && tool.kind === kind && tool.strike === strike);
  const exampleMetrics = (legs) => legs.reduce(({ cost, spread }, [frequency, strike, notional, kind = 'Cap']) => {
    const tool = toolAt(frequency, kind, strike);
    const payoffAt = (rate) => Math.max(kind === 'Cap' ? rate - strike / 100 : strike / 100 - rate, 0);
    return {
      cost: cost + notional * (tool.premium / 100 + 0.00025),
      spread: spread + notional * 0.75 * (payoffAt(baseRate + rateDelta) - payoffAt(baseRate))
    };
  }, { cost: 0, spread: 0 });
  examples.innerHTML = '<h4>备选方案（' + strategies.length + ' 个）</h4><p>按当前融资组合 Q2–Q4 的净浮息本金敞口 ' + exposure.toFixed(4) +
    ' 设置单工具备选的名义本金。Cap＋Floor 组合按月付存款本金 96 配置 Cap，Floor 本金为 96 减净浮息敞口。比较全年净改善及 D0 现金，点击即可填入并继续编辑。付费后核对留存目标 1。</p><ol>' +
    strategies.map(([label, , legs], index) => {
      const { cost, spread } = exampleMetrics(legs);
      const instruments = legs.map(([frequency, strike, notional, kind = 'Cap']) =>
        (frequency === 12 ? '月付' : '季付') + ' ' + kind + ' ' + strike + '% × ' + notional.toFixed(4)).join(' + ');
      return `<li>
        <span class="quote-index">${index + 1}.</span>
        <button type="button" class="button secondary" data-example="${index}">填入${label}</button>
        <span class="quote-legs">${instruments}</span>
        <span class="quote-value">全年净改善 <b>${(spread - cost).toFixed(4)}</b></span>
        <span class="quote-value">D0 现金 <b>${(fundingInputs().balance - cost).toFixed(4)}</b></span>
      </li>`;
    }).join('') + '</ol>';
  function addTool({ frequency = 4, kind = 'Cap', strike = 4, notional = '', owner = '' } = {}) {
    const row = editorRows.insertRow();
    const kinds = mode === 'group' ? ['4-Cap', '4-Floor', '12-Cap', '12-Floor'] : ['4-Cap', '4-Floor'];
    row.innerHTML = '<td><select aria-label="期权工具" data-instrument>' + kinds.map((value) =>
      '<option value="' + value + '">' + (value.startsWith('4') ? '季付 ' : '月付 ') + value.split('-')[1] + '</option>').join('') +
      '</select></td><td><select aria-label="执行利率" data-strike>' + quotes.map(([k]) =>
      '<option value="' + k + '">' + k + '%</option>').join('') + '</select></td><td data-premium></td>' +
      '<td><input type="number" min="0" max="10000" step="any" aria-label="名义本金" data-notional></td>' +
      '<td><input type="text" aria-label="责任人" placeholder="填写责任人" data-owner></td>' +
      '<td><button type="button" class="button secondary" data-price-option disabled>带入 S3 定价</button> ' +
      '<button type="button" class="button secondary" data-remove-tool aria-label="删除工具">删除</button></td>';
    row.querySelector('[data-instrument]').value = frequency + '-' + kind;
    row.querySelector('[data-strike]').value = strike;
    row.querySelector('[data-notional]').value = notional;
    row.querySelector('[data-owner]').value = owner;
  }

  function readTool(row) {
    const [frequency, kind] = row.querySelector('[data-instrument]').value.split('-');
    const notional = row.querySelector('[data-notional]');
    return {
      ...toolAt(Number(frequency), kind, Number(row.querySelector('[data-strike]').value)),
      notional: notional.value,
      owner: row.querySelector('[data-owner]').value
    };
  }

  function saveDraft() {
    savedProtection.option = { mode, tools: [...editorRows.rows].map(readTool) };
  }

  function update() {
    editor.hidden = !mode;
    body.querySelector('.option-cash-rows')?.remove();
    risk.querySelector('.option-note')?.remove();
    risk.querySelector('.option-effectiveness')?.remove();
    delete savedProtection.optionPortfolio;
    if (!mode) {
      delete savedProtection.option;
      summary.textContent = '';
      updateHedge('option', null);
      return;
    }
    saveDraft();
    const selected = [...editorRows.rows].flatMap((row) => {
      const tool = readTool(row);
      row.querySelector('[data-premium]').textContent = Number(tool.premium.toFixed(6)) + '%';
      const notional = row.querySelector('[data-notional]');
      const valid = notional.validity.valid && notional.valueAsNumber > 0;
      const button = row.querySelector('[data-price-option]');
      button.disabled = !valid;
      button.hidden = !hasS3Pricing('options');
      return valid ? [{ ...tool, notional: notional.valueAsNumber }] : [];
    });
    if (!selected.length) {
      summary.textContent = '输入所选工具的名义本金后，表中将显示期权现金流。';
      updateHedge('option', null);
      return;
    }
    const premium = selected.reduce((sum, tool) => sum + tool.notional * tool.premium / 100, 0);
    const fee = selected.reduce((sum, tool) => sum + tool.notional * 0.00025, 0);
    const cost = premium + fee;
    savedProtection.optionPortfolio = {
      label: 'S2 已选期权组合', shock: pricingShock(), firstFixing: baseRate, openingCash: cost, skipped: 0,
      contracts: selected.map((tool) => ({
        instrument: (tool.frequency === 12 ? (tool.kind === 'Cap' ? 'capM' : 'floorM') :
          (tool.kind === 'Cap' ? 'capQ' : 'floor')),
        side: 1, quoteRate: tool.premium / 100, strike: tool.strike, notional: tool.notional
      }))
    };
    const months = Array.from({ length: 13 }, (_, index) => index);
    const format = (amount) => Number(amount).toFixed(4);
    const payoff = (shock, month) => {
      const rate = baseRate + (month > 3 ? shock : 0);
      const legs = selected.filter((tool) => month && (tool.frequency === 12 || month % 3 === 0)).map((tool) => {
        const strike = tool.strike / 100;
        const spread = tool.kind === 'Cap' ? rate - strike : strike - rate;
        return { tool, amount: tool.notional * Math.max(spread, 0) / tool.frequency };
      }).filter((leg) => leg.amount > 0);
      const rateLabel = Number((rate * 100).toFixed(4)) + '%';
      return {
        value: legs.reduce((sum, leg) => sum + leg.amount, 0),
        detail: legs.map(({ tool, amount }) => {
          const diff = tool.kind === 'Cap' ? rateLabel + ' − ' + tool.strike + '%' : tool.strike + '% − ' + rateLabel;
          return (tool.frequency === 4 ? '季付 ' : '月付 ') + tool.kind + '：' + tool.notional +
            ' ÷ ' + tool.frequency + ' × max(' + diff + ', 0) = ' + format(amount);
        }).join('；')
      };
    };
    const base = months.map((month) => payoff(0, month));
    const higher = months.map((month) => payoff(rateDelta, month));
    const costNote = selected.map((tool) => (tool.frequency === 4 ? '季付 ' : '月付 ') + tool.kind + '（K = ' + tool.strike +
      '%）：' + tool.notional + ' ×（' + Number(tool.premium.toFixed(6)) + '% + 0.025%）').join(' + ') +
      '。保费 ' + format(premium) + ' + 手续费 ' + format(fee) + ' = ' + format(cost) + '，D0 记为支出。';
    const rows = [
      ['D0 保费 + 手续费', months.map((month) => month === 0 ? { value: -cost, detail: costNote } : null)],
      ['基准：期权赔付', base.map((cell, month) => month ? cell : null)],
      [shockLabel + '：期权赔付', higher.map((cell, month) => month ? cell : null)],
      ['加入期权后的利率风险敞口', months.map((month) => ({
        value: changes[month] + higher[month].value - base[month].value - (month === 0 ? cost : 0)
      }))]
    ];
    const section = body.createTBody();
    section.className = 'option-cash-rows';
    const footnotes = [];
    section.innerHTML = rows.map(([label, values], index) => {
      const isImpact = index === 3;
      const total = isImpact ? values.reduce((sum, cell) => sum + Number(format(cell.value)), 0) : 0;
      const tooltip = isImpact ? '<span id="option-impact-total" class="risk-nii-total" role="tooltip">全年合计 = ' +
        (total > 0 ? '+' : total < 0 ? '−' : '') + format(Math.abs(total)) + ' 十亿美元</span>' : '';
      return '<tr' + (isImpact ? ' class="option-impact-row risk-change-row" tabindex="0" aria-describedby="option-impact-total"' : '') +
      '><th scope="row">' + label + tooltip + '</th>' + values.map((cell) => {
        if (cell === null) return '<td>–</td>';
        const rounded = Number(format(cell.value));
        const sign = rounded > 0 ? '+' : rounded < 0 ? '−' : '';
        const note = rounded && cell.detail ?
          '<sup><button type="button" data-option-note="' + (footnotes.push(cell.detail) - 1) + '" aria-label="查看期权计算">' + footnotes.length + '</button></sup>' : '';
        return '<td class="' + (rounded > 0 ? 'alm-in' : rounded < 0 ? 'alm-out' : '') + '">' +
          '<span class="funding-figure">' + sign + format(Math.abs(rounded)) + note + '</span></td>';
      }).join('') + '</tr>';
    }).join('');
    // Compare the same four-decimal amounts users see in the two table rows.
    const sumDisplayed = (amounts) => amounts.reduce((sum, value) => sum + Math.round(Number(format(value)) * 10000), 0);
    const before = sumDisplayed(changes);
    const after = sumDisplayed(rows[3][1].map((cell) => cell.value));
    updateHedge('option', { cost, impact: after / 10000 });
    const effectiveness = hedgeSummary('期权', before, after, format);
    body.parentElement.after(effectiveness);
    const explanation = document.createElement('p');
    explanation.className = 'option-note';
    explanation.hidden = true;
    explanation.tabIndex = -1;
    body.parentElement.after(explanation);
    section.querySelectorAll('[data-option-note]').forEach((button) => button.addEventListener('click', () => {
      explanation.textContent = button.textContent + '｜' + footnotes[Number(button.dataset.optionNote)];
      explanation.hidden = false;
      explanation.focus();
    }));
    summary.textContent = 'D0 支付保费 ' + premium.toFixed(4) + '、手续费 ' + fee.toFixed(4) +
      '。原融资额下，付费后 D0 现金为 ' + (fundingInputs().balance - cost).toFixed(4) +
      (fundingInputs().balance-cost<1?'，低于留存目标 1。':'。') + (cost > fundingInputs().balance ? '现有 D0 现金也不足以支付全部期权费用。' : '');
  }
  function chooseMode(value, legs) {
    if (savedProtection.swap != null) clearSelection.swap?.();
    mode = value;
    panel.querySelector('[name="protection-mode"][value="' + mode + '"]').checked = true;
    editorRows.replaceChildren();
    if (legs) legs.forEach(([frequency, strike, notional, kind]) => addTool({ frequency, strike, kind, notional: Number(notional.toFixed(8)) }));
    else addTool();
    update();
  }
  const modes = panel.querySelectorAll('[name="protection-mode"]');
  function clearOption() {
    mode = undefined;
    modes.forEach(radio => { radio.checked = false; });
    editorRows.replaceChildren();
    update();
  }
  modes.forEach(radio => radio.addEventListener('click', () => {
    if (mode === radio.value) clearOption();
    else chooseMode(radio.value);
  }));
  editor.addEventListener('input', (event) => {
    if (event.target.matches('[data-instrument], [data-strike], [data-notional]')) update();
    if (event.target.matches('[data-owner]')) saveDraft();
  });
  editor.addEventListener('click', (event) => {
    if (event.target.matches('[data-price-option]')) {
      const tool = readTool(event.target.closest('tr'));
      const monthly = tool.frequency === 12;
      const instrument = tool.kind === 'Cap' ? (monthly ? 'capM' : 'capQ') : (monthly ? 'floorM' : 'floor');
      openS3Pricing('options', {
        instrument, side: 1, strike: tool.strike, notional: tool.notional, shock: pricingShock()
      }, { label: (monthly ? '月付 ' : '季付 ') + tool.kind, firstFixing: baseRate, quoteRate: tool.premium / 100 });
      return;
    }
    if (event.target.matches('[data-add-tool]')) addTool();
    else if (event.target.matches('[data-remove-tool]')) event.target.closest('tr').remove();
    else return;
    update();
  });
  examples.querySelectorAll('[data-example]').forEach((button) => button.addEventListener('click', () => {
    const [, value, legs] = strategies[Number(button.dataset.example)];
    keepFundingControlPosition(button, () => chooseMode(value, legs));
  }));
  const draft = savedProtection.option;
  if (draft?.mode) {
    mode = draft.mode;
    panel.querySelector('[name="protection-mode"][value="' + mode + '"]').checked = true;
    draft.tools.forEach(addTool);
    update();
  }
  return clearOption;
}

function activateSwapProtection(panel, original, baseRate, changes, exposure, rateDelta, shockLabel, pricingShock, updateHedge, clearSelection) {
  const fixedRate = 0.031333;
  const swaps = [
    { name: 'A｜季度净额', legs: [
      { label: '季付收浮动、付固定', notional: exposure, periods: 4, direction: 1 }
    ] },
    { name: 'B｜分组互换', legs: [
      { label: '月付存款：收浮动、付固定', notional: 96, periods: 12, direction: 1 },
      { label: '季付净收息：收固定、付浮动', notional: 96 - exposure, periods: 4, direction: -1 }
    ] }
  ];
  const format = (value) => Number(value).toFixed(4);
  panel.innerHTML = '<p>D0 签约，D90 起息，D360 到期。合同固定利率 KQ = KM = 3.1333%，季初统一定息。首笔互换现金流从 D120（月付）或 D180（季付）开始。两腿只交换利息。S2 按题设初始净价为零测算现金流，手续费及保证金暂未计入。可将合同带入 S3 查看基于 D0 曲线的模型估值。</p>' +
    '<fieldset class="funding-scenarios"><legend>互换结构</legend>' + swaps.map((swap, index) =>
      '<label class="funding-choice"><input type="radio" name="swap-choice" value="' + index + '">' + swap.name +
      ' · ' + swap.legs.map((leg) => leg.label + '，本金 ' + format(leg.notional)).join('；') + '</label>').join('') +
    '</fieldset><div class="swap-results"></div>';
  const results = panel.querySelector('.swap-results');
  const settles = (leg, month) => month >= 4 && (leg.periods === 12 || month % 3 === 0);
  const legFlow = (leg, rate) => leg.direction * leg.notional / leg.periods * (rate - fixedRate);
  const swapFlows = (swap, rate) => changes.map((_, month) => swap.legs.reduce((sum, leg) =>
    sum + (settles(leg, month) ? legFlow(leg, rate) : 0), 0));
  const series = swaps.map((swap) => {
    const base = swapFlows(swap, baseRate);
    const higher = swapFlows(swap, baseRate + rateDelta);
    return { name: swap.name, values: changes.map((value, index) => value + higher[index] - base[index]) };
  });
  renderSwapComparison(panel, series);

  const swapChoices = panel.querySelectorAll('[name="swap-choice"]');
  function clearSwap() {
    delete savedProtection.swap;
    delete savedProtection.swapPortfolio;
    swapChoices.forEach(input => { input.checked = false; });
    results.replaceChildren();
    updateHedge('swap', null);
  }
  function selectSwap(index) {
    if (savedProtection.option) clearSelection.option?.();
    savedProtection.swap = index;
    const swap = swaps[index];
    savedProtection.swapPortfolio = {
      label: swap.name, shock: pricingShock(),
      contracts: swap.legs.map((leg) => ({
        frequency: leg.periods === 12 ? 'monthly' : 'quarterly', side: leg.direction,
        notional: leg.notional, mode: 'contract', fixedRate: fixedRate * 100
      }))
    };
    const wrapped = original.querySelector('.funding-matrix').cloneNode(true);
    wrapped.querySelector('.option-cash-rows')?.remove();
    wrapped.querySelector('#risk-nii-total')?.setAttribute('id', 'swap-original-total');
    wrapped.querySelector('[aria-describedby="risk-nii-total"]')?.setAttribute('aria-describedby', 'swap-original-total');
    const table = wrapped.querySelector('table');
    const section = table.createTBody();
    section.className = 'option-cash-rows';
    const base = swapFlows(swap, baseRate);
    const higher = swapFlows(swap, baseRate + rateDelta);
    const after = series[index].values;
    const sum = (values) => values.reduce((total, value) => total + Math.round(Number(format(value)) * 10000), 0);
    const beforeTotal = sum(changes);
    const afterTotal = sum(after);
    updateHedge('swap', { impact: afterTotal / 10000 });
    const rows = [['基准：互换净现金流', base], [shockLabel + '：互换净现金流', higher], ['加入互换后的利率风险敞口', after]];
    section.innerHTML = rows.map(([label, values], row) => '<tr' +
      (row === 2 ? ' class="option-impact-row risk-change-row" tabindex="0" aria-describedby="swap-impact-total"' : '') +
      '><th scope="row">' + label + (row === 2 ? '<span id="swap-impact-total" class="risk-nii-total" role="tooltip">全年合计 = ' +
        format(afterTotal / 10000) + ' 十亿美元</span>' : '') + '</th>' + values.map((value, month) => {
        const number = Number(format(value));
        const sign = number > 0 ? '+' : number < 0 ? '−' : '';
        const note = row < 2 && number ? '<sup><button type="button" data-swap-note="' + row + '" data-month="' + month + '" aria-label="查看互换计算">' + (row + 1) + '</button></sup>' : '';
        return '<td class="' + (number > 0 ? 'alm-in' : number < 0 ? 'alm-out' : '') + '"><span class="funding-figure">' +
          sign + format(Math.abs(number)) + note + '</span></td>';
      }).join('') + '</tr>').join('');
    const note = document.createElement('p');
    note.className = 'option-note';
    note.hidden = true;
    const summary = hedgeSummary('互换', beforeTotal, afterTotal, format);
    results.replaceChildren(wrapped, note, summary);
    if (hasS3Pricing('swaps')) {
      const actions = document.createElement('div');
      actions.className = 'decision-handoff';
      for (const leg of swap.legs) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'button secondary';
        button.textContent = '带入 S3 定价 · ' + leg.label;
        button.addEventListener('click', () => openS3Pricing('swaps', {
          frequency: leg.periods === 12 ? 'monthly' : 'quarterly', side: leg.direction,
          notional: leg.notional, mode: 'contract', fixedRate: (fixedRate * 100).toFixed(4), shock: pricingShock()
        }, { label: swap.name + ' · ' + leg.label }));
        actions.append(button);
      }
      results.prepend(actions);
    }
    section.querySelectorAll('[data-swap-note]').forEach((button) => button.addEventListener('click', () => {
      const rate = baseRate + Number(button.dataset.swapNote) * rateDelta;
      const month = Number(button.dataset.month);
      const legs = swap.legs.filter((leg) => settles(leg, month));
      const rateLabel = Number((rate * 100).toFixed(4)) + '%';
      note.textContent = 'D' + month * 30 + '：' + legs.map((leg) => {
        const spread = leg.direction > 0 ? rateLabel + ' − 3.1333%' : '3.1333% − ' + rateLabel;
        return leg.label + '，' + format(leg.notional) + ' ÷ ' + leg.periods +
          ' ×（' + spread + '）= ' + format(legFlow(leg, rate));
      }).join('；') + '。合计 ' + format(legs.reduce((sum, leg) => sum + legFlow(leg, rate), 0)) + ' 十亿美元。';
      note.hidden = false;
    }));
  }
  swapChoices.forEach((input) => {
    const index = Number(input.value);
    input.checked = index === savedProtection.swap;
    if (input.checked) selectSwap(index);
    input.addEventListener('click', () => keepFundingControlPosition(input, () => {
      if (savedProtection.swap === index) clearSwap();
      else selectSwap(index);
    }));
  });
  return clearSwap;
}

function keepFundingControlPosition(control, update) {
  const top = control.getBoundingClientRect().top;
  update();
  const shift = control.getBoundingClientRect().top - top;
  if (Math.abs(shift) >= 1) window.scrollBy({ top: shift, behavior: 'instant' });
}

function renderSwapComparison(panel, series) {
  const figure = document.createElement('figure');
  figure.className = 'swap-comparison';
  const colors = ['#315e86', '#167567'];
  const dashes = [[], [9, 5]];
  figure.innerHTML = '<figcaption>加入互换后的逐期利率风险敞口（十亿美元）</figcaption>' +
    '<ul class="swap-legend">' + series.map((line, index) => '<li><span style="color:' + colors[index] + '">' +
      ['●', '■'][index] + '</span> ' + escapeHtml(line.name) + '</li>').join('') + '</ul>' +
    '<canvas width="960" height="312" role="img" aria-label="A、B 两种互换方案的逐期利率风险敞口对比图"></canvas>' +
    '<details><summary>查看对比数据</summary><div class="table-wrap alm-matrix funding-matrix"><table><thead><tr><th>互换</th>' +
    Array.from({ length: 13 }, (_, index) => '<th>D' + index * 30 + '</th>').join('') +
    '</tr></thead><tbody>' + series.map((line) => '<tr><th scope="row">' + escapeHtml(line.name) + '</th>' +
      line.values.map((value) => '<td>' + value.toFixed(4) + '</td>').join('') + '</tr>').join('') +
    '</tbody></table></div></details>';
  panel.append(figure);
  const canvas = figure.querySelector('canvas');
  const ctx = canvas.getContext('2d');
  const all = series.flatMap((line) => line.values);
  const low = Math.min(0, ...all);
  const high = Math.max(0, ...all);
  const padding = (high - low || 1) * 0.12;
  const x = (index) => 65 + index * 72;
  const y = (value) => 250 - (value - low + padding) * 228 / (high - low + 2 * padding);
  ctx.font = '13px system-ui, sans-serif';
  ctx.fillStyle = '#52647b';
  ctx.textAlign = 'right';
  const ticks = high === low ? [0] : Array.from({ length: 5 }, (_, index) => low + (high - low) * index / 4);
  if (low < 0 && high > 0 && !ticks.some((value) => Math.abs(value) < 0.000001)) ticks.push(0);
  for (const tick of ticks) {
    ctx.strokeStyle = Math.abs(tick) < 0.000001 ? '#8294aa' : '#dde5ee';
    ctx.beginPath();
    ctx.moveTo(x(0), y(tick));
    ctx.lineTo(x(12), y(tick));
    ctx.stroke();
    ctx.fillText(tick.toFixed(3), x(0) - 8, y(tick) + 5);
  }
  ctx.textAlign = 'center';
  for (let index = 0; index <= 12; index++) ctx.fillText('D' + index * 30, x(index), 278);
  for (const [index, line] of series.entries()) {
    ctx.strokeStyle = colors[index];
    ctx.fillStyle = colors[index];
    ctx.lineWidth = 2.6;
    ctx.setLineDash(dashes[index]);
    ctx.beginPath();
    line.values.forEach((value, day) => {
      if (day === 0) ctx.moveTo(x(day), y(value));
      else ctx.lineTo(x(day), y(value));
    });
    ctx.stroke();
    ctx.setLineDash([]);
    line.values.forEach((value, day) => {
      ctx.beginPath();
      if (index === 1) ctx.rect(x(day) - 3, y(value) - 3, 6, 6);
else ctx.arc(x(day), y(value), 3.5, 0, 2 * Math.PI);
      ctx.fill();
    });
  }
}

window.S2Pricing = {
  syncS1(key){
    const bp=sharedAlmRates.rate_shock_bp;
    if(key==='rate_shock_bp'){savedFundingScenario=true;lastFundingShockBp=bp}
    const f=savedProtection.funding;
    if(!f)return;
    const {need}=fundingInputs();
    const loan=bridge(f,need);
    const shock=savedFundingScenario?bp:0,baseRate=sharedAlmRates.l_float_pct/100;
    Object.assign(f,loan,{shock,scenarioBp:bp,baseRate,exposure:60+(f.floating?loan.rollover:0)});
    f.invalid=loan.net<need-1e-8||(f.sale&&f.saleNet(bp)<loan.due);
    const op=savedProtection.optionPortfolio,sw=savedProtection.swapPortfolio;
    if(op)savedProtection.optionPortfolio={...op,shock,firstFixing:baseRate};
    if(sw)savedProtection.swapPortfolio={...sw,shock,contracts:sw.contracts.map(t=>({...t,
      notional:sw.contracts.length===1?f.exposure:t.side===1?96:96-f.exposure}))};
  },
  funding: () => savedProtection.funding?.invalid ? undefined : savedProtection.funding,
  portfolio(panel) {
    if(!this.funding())return;
    if (panel === 'option-future') return savedProtection.optionPortfolio;
    if (panel === 'swap-future') return savedProtection.swapPortfolio;
    return undefined;
  }
};
