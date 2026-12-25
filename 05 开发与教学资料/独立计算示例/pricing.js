(() => {
  'use strict';

  const sum = (values) => values.reduce((total, value) => total + value, 0);
  const fixed = (value, digits = 4) => Number(value.toFixed(digits)).toFixed(digits);
  const percent = (value, digits = 4) => fixed(value * 100, digits) + '%';
  const money = (value) => fixed(value, 6);
  const day = (value) => 'D' + value;

  function logDiscount(nodes, payment, shock = 0) {
    if (payment === 0) return 0;
    const index = nodes.findIndex(([node]) => node >= payment);
    if (index === -1 || payment < 0) throw new RangeError('期限超出 D0 曲线范围');
    const [end, endRate] = nodes[index];
    const [start, startRate] = nodes[index - 1] || [0, 0];
    const weight = (payment - start) / (end - start);
    return -((1 - weight) * start * startRate + weight * end * endRate + payment * shock) / 360;
  }

  function historicalStats(history) {
    return [0, 1, 2].map((offset) => {
      const start = (offset + 1) / 4;
      const end = start + 0.25;
      const rates = history.map((row) => Math.expm1(row[offset + 2] * end - row[offset + 1] * start) / 0.25);
      const changes = rates.slice(1).map((rate, i) => Math.log(rate / rates[i]));
      const mean = sum(changes) / changes.length;
      const squaredDeviations = sum(changes.map((change) => (change - mean) ** 2));
      return { daily: Math.sqrt(squaredDeviations / (changes.length - 1)), observations: changes.length, squaredDeviations };
    });
  }

  function schedule(inputs, { start, frequency, shock }) {
    const interval = frequency === 'monthly' ? 30 : 90;
    const rows = [];
    for (let pay = start + interval; pay <= 360; pay += interval) {
      const fixing = Math.floor((pay - 1) / 90) * 90;
      const rate = fixing === 0 ? inputs.fixedFirst :
        Math.expm1(logDiscount(inputs.nodes, fixing, shock) - logDiscount(inputs.nodes, fixing + 90, shock)) / 0.25;
      rows.push({ pay, fixing, rate, discount: Math.exp(logDiscount(inputs.nodes, pay, shock)), accrual: interval / 360 });
    }
    return rows;
  }

  // Evaluate the smaller normal tail to preserve precision for deep OTM options.
  function cdf(value) {
    if (value === 0) return 0.5;
    const z = Math.abs(value);
    if (z > 37) return value < 0 ? 0 : 1;
    const numerator = [0.0352624965998911, 0.700383064443688, 6.37396220353165, 33.912866078383,
      112.079291497871, 221.213596169931, 220.206867912376];
    const denominator = [0.0883883476483184, 1.75566716318264, 16.064177579207, 86.7807322029461,
      296.564248779674, 637.333633378831, 793.826512519948, 440.413735824752];
    const evaluate = (terms) => terms.reduce((total, term) => total * z + term, 0);
    const ratio = z < 7.07106781186547 ? evaluate(numerator) / evaluate(denominator) :
      1 / (Math.sqrt(2 * Math.PI) * (z + 1 / (z + 2 / (z + 3 / (z + 4 / (z + 0.65))))));
    const tail = Math.exp(-z * z / 2) * ratio;
    return value < 0 ? tail : 1 - tail;
  }

  function optionPayoff(rate, strike, sigmaRootTime, kind, payout) {
    const side = kind === 'floor' ? -1 : 1;
    if (sigmaRootTime === 0) {
      const factor = kind === 'digital' ? (rate > strike ? payout : 0) : Math.max(side * (rate - strike), 0);
      return { factor, d1: null, d2: null };
    }
    const d1 = Math.log(rate / strike) / sigmaRootTime + sigmaRootTime / 2;
    const d2 = d1 - sigmaRootTime;
    if (kind === 'digital') return { factor: payout * cdf(d2), d1, d2 };
    // Use the out-of-the-money price and put-call parity to avoid tail cancellation.
    const outOfMoney = rate >= strike ? -1 : 1;
    const timeValue = Math.max(0, outOfMoney * (rate * cdf(outOfMoney * d1) - strike * cdf(outOfMoney * d2)));
    return { factor: timeValue + Math.max(side * (rate - strike), 0), d1, d2 };
  }

  const instruments = {
    capQ: { name: '季付 Cap', kind: 'cap', frequency: 'quarterly', quote: 1 },
    capM: { name: '月付 Cap', kind: 'cap', frequency: 'monthly', quote: 3 },
    floor: { name: '季付 Floor', kind: 'floor', frequency: 'quarterly', quote: 2 },
    floorM: { name: '月付 Floor', kind: 'floor', frequency: 'monthly' },
    digital: { name: '季付数字利息补偿', kind: 'digital', frequency: 'quarterly' }
  };

  function priceOption(inputs, params) {
    const instrument = instruments[params.instrument];
    const digital = instrument.kind === 'digital';
    const strike = digital ? inputs.digital.strike : params.strike;
    const quoteRate = params.quoteRate ?? (digital ? inputs.digital.quote :
      inputs.quotes.find(([quotedStrike]) => Math.abs(quotedStrike - strike) < 1e-10)?.[instrument.quote]);
    const rows = optionCashFlows(inputs, params, instrument, strike, 0)
      .map((row) => ({ ...row, pv: row.cash * row.discount }));
    return {
      rows, pv: sum(rows.map((row) => row.pv)), strike, quoteRate,
      fee: params.notional * inputs.fee,
      marketCash: quoteRate === undefined ? null : -params.side * params.notional * quoteRate - params.notional * inputs.fee
    };
  }

  function optionCashFlows(inputs, params, instrument, strike, valuationDay) {
    const stats = historicalStats(inputs.history);
    return schedule(inputs, { start: 0, frequency: instrument.frequency, shock: params.shock }).map((row) => {
      const expiry = Math.max(0, row.fixing - valuationDay) / 360;
      const sigma = expiry > 0 ? stats[row.fixing / 90 - 1].daily * Math.sqrt(252) * params.volScale : null;
      const payoff = optionPayoff(row.rate, strike, (sigma || 0) * Math.sqrt(expiry), instrument.kind, inputs.digital.payout);
      const cash = params.side * params.notional * row.accrual * payoff.factor;
      return { ...row, ...payoff, expiry, sigma, cash };
    });
  }

  function priceSwap(inputs, params) {
    const rows = schedule(inputs, { start: 90, frequency: params.frequency, shock: params.shock }).map((row) => {
      const weight = row.accrual * row.discount;
      return { ...row, weight, weightedRate: weight * row.rate };
    });
    const annuity = sum(rows.map((row) => row.weight));
    const floatingFactor = sum(rows.map((row) => row.weightedRate));
    const par = floatingFactor / annuity;
    const fixedRate = params.mode === 'par' ? par : params.fixedRate;
    const legs = rows.map((row) => {
      const float = params.side * params.notional * row.accrual * row.rate;
      const fixedCash = -params.side * params.notional * row.accrual * fixedRate;
      return { ...row, float, fixedCash, pv: (float + fixedCash) * row.discount };
    });
    return { rows: legs, annuity, floatingFactor, par, fixedRate, pv: sum(legs.map((row) => row.pv)),
      floatPv: sum(legs.map((row) => row.float * row.discount)),
      fixedPv: sum(legs.map((row) => row.fixedCash * row.discount)) };
  }

  const optionsList = Object.entries(instruments).map(([id, instrument]) => [id, instrument.name]);
  const select = (name, label, items) => '<label><span>' + label + '</span><select name="' + name + '">' +
    items.map(([value, text]) => '<option value="' + value + '">' + text + '</option>').join('') + '</select></label>';
  const numeric = (name, label, min, max, step) => '<label><span>' + label + '</span><input type="number" name="' + name +
    '" min="' + min + '" max="' + max + '" step="' + step + '" required></label>';
  const shift = () => '<label class="pricing-shift"><span>D0 零息曲线平移 <output data-shock></output></span>' +
    '<input type="range" name="shock" min="-200" max="300" step="1"></label>';
  const notional = () => numeric('notional', '名义本金（十亿美元）', 0, 10000, 'any');
  const sharedDefaults = { shock: 0, volScale: 100 };
  const shared = { ...sharedDefaults };
  let curveSource = '默认基准曲线';
  const shockLabel = (bp) => (bp > 0 ? '+' : '') + bp + ' bp';
  const defaults = {
    options: { instrument: 'capQ', side: '1', notional: 60, strike: 4 },
    swaps: { frequency: '', side: '', notional: '', mode: '', fixedRate: '' },
    curve: { years: '1', series: 'rates' }
  };
  const memory = {};
  const transferMemory = {};
  const controls = {
    options: () => select('instrument', '期权工具', optionsList) + select('side', '银行头寸', [['1', '买入'], ['-1', '卖出']]) +
      notional() + numeric('strike', '执行利率（%）', 0.01, 30, 'any'),
    swaps: () => select('frequency', '付款频率', [['quarterly', '季付'], ['monthly', '月付']]) +
      select('side', '银行收付方向', [['1', '收浮动、付固定'], ['-1', '收固定、付浮动']]) + notional() +
      select('mode', '固定腿利率模式', [['contract', '按合同利率估值'], ['par', '按当前平价利率订约']]) +
      numeric('fixedRate', '合同固定利率（%）', 0, 30, 'any'),
    curve: () => shift() + numeric('volScale', '期权历史波动率倍率（%）', 0, 500, 'any') +
      select('years', '图表期限', [['1', '首年 · D0–D360'], ['7', '全部 · D0–D2520']]) +
      select('series', '图表指标', [['rates', '零息利率与季度远期'], ['discount', '贴现因子']])
  };

  const metric = (label, value, detail = '') => '<div class="pricing-metric"><span>' + label + '</span><strong>' +
    value + '</strong><small>' + detail + '</small></div>';
  const metrics = (...items) => '<div class="pricing-metrics">' + items.join('') + '</div>';
  const table = (headers, rows) => '<div class="table-wrap pricing-table" tabindex="0" aria-label="定价明细表">' +
    '<table><thead><tr>' + headers.map((header) => '<th scope="col">' + header + '</th>').join('') +
    '</tr></thead><tbody>' + rows.map(([first, ...row]) => '<tr><th scope="row">' + first + '</th>' +
      row.map((value) => '<td>' + value + '</td>').join('') + '</tr>').join('') + '</tbody></table></div>';
  const details = (title, content, open = false) => '<details class="pricing-details"' + (open ? ' open' : '') +
    '><summary>' + title + '</summary>' + content + '</details>';
  const process = (title, steps, open = true) => details('定价计算过程', '<div class="pricing-method"><p>' + title + '</p><ol>' +
    steps.map(([heading, calculation]) => '<li><strong>' + heading + '</strong><br>' + calculation + '</li>').join('') +
    '</ol><p>页面按显示精度四舍五入，计算与加总使用原精度。金额单位为十亿美元。</p></div>', open);
  const precise = (value, digits = 8) => value !== 0 && Math.abs(value) < 10 ** -digits ? value.toExponential(3) : fixed(value, digits);
  const amountFormat = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 1 });
  const amount = (value) => {
    const scaled = value * 100000;
    return (scaled !== 0 && Math.abs(scaled) < 0.1 ? scaled.toExponential(3) : amountFormat.format(scaled)) + ' 万美元';
  };
  const swapAmount = (value) => Math.abs(value) < 1e-12 ? amount(0) : (value > 0 ? '+' : '') + amount(value);
  const swapDirection = (side) => side === 1 ? '收浮动、付固定' : '收固定、付浮动';
  const swapFrequency = (frequency) => frequency === 'monthly' ? '月付' : '季付';
  const paymentPV = (cash, discount, pv) => precise(cash) + ' × ' + fixed(discount, 8) + ' ≈ ' + precise(pv);

  function forwardCalculation(inputs, row, shock) {
    const start = fixed(Math.exp(logDiscount(inputs.nodes, row.fixing, shock)), 8);
    const end = fixed(Math.exp(logDiscount(inputs.nodes, row.fixing + 90, shock)), 8);
    return 'F = [P(' + day(row.fixing) + ') / P(' + day(row.fixing + 90) + ') − 1] / 0.25 = (' +
      start + ' / ' + end + ' − 1) / 0.25 ≈ ' + percent(row.rate, 6) + '。';
  }

  function payoffFormula(kind, deterministic) {
    if (kind === 'digital') return deterministic ? '定额利率 × 1{F &gt; K}' : '定额利率 × Φ(d₂)';
    if (kind === 'floor') return deterministic ? 'max(K − F, 0)' : 'K Φ(−d₂) − F Φ(−d₁)';
    return deterministic ? 'max(F − K, 0)' : 'F Φ(d₁) − K Φ(d₂)';
  }

  function optionProcess(inputs, params, result) {
    const first = result.rows[0];
    const future = result.rows.find((row) => row.fixing > 0);
    const kind = instruments[params.instrument].kind;
    const payout = kind === 'digital' ? '，定额利率 = ' + percent(inputs.digital.payout) : '';
    const futurePayoff = future.d1 === null ? '当前波动率为 0，按确定性远期补偿计算。' :
      'σ = ' + percent(future.sigma, 6) + '，τ = ' + fixed(future.expiry, 2) +
      '，d₁ = [ln(F/K) + σ²τ/2] / (σ√τ) ≈ ' + fixed(future.d1, 6) +
      '，d₂ = d₁ − σ√τ ≈ ' + fixed(future.d2, 6) + '。';
    return process('以首笔付款和首笔尚未定息的付款为例。下方明细列出全部 ' + result.rows.length + ' 笔付款。', [
      ['首笔付款（' + day(first.pay) + '）', '首季利率已在 D0 定为 ' + percent(first.rate) +
        '，K = ' + percent(result.strike) + payout + '。补偿率 = ' + payoffFormula(kind, true) + ' = ' +
        precise(first.factor) + '。付款 = ' + params.side + ' × ' + params.notional + ' × ' + fixed(first.accrual, 8) +
        ' × ' + precise(first.factor) + ' ≈ ' + precise(first.cash) +
        '，现值 = ' + paymentPV(first.cash, first.discount, first.pv) + '。'],
      ['从贴现因子推导季度远期', forwardCalculation(inputs, future, params.shock)],
      ['计算 ' + day(future.pay) + ' 付款的期望补偿率', 'K = ' + percent(result.strike) + payout +
        '。' + futurePayoff + ' 期望补偿率 = ' + payoffFormula(kind, future.d1 === null) + ' ≈ ' + precise(future.factor) + '。'],
      ['计算期望付款并折现', '期望付款 = 头寸方向 × 本金 × 计息因子 × 期望补偿率 = ' +
        params.side + ' × ' + params.notional + ' × ' + fixed(future.accrual, 8) + ' × ' +
        precise(future.factor) + ' ≈ ' + precise(future.cash) + '。' + day(future.pay) +
        ' 现值 = ' + paymentPV(future.cash, future.discount, future.pv) + '。'],
      ['汇总理论现值', 'Σ（各笔期望付款 × 各付款日贴现因子） = ' + precise(result.pv) + '。']
    ], false);
  }

  function swapProcess(inputs, params, result) {
    const first = result.rows[0];
    return process('以首笔 ' + day(first.pay) + ' 付款为例。下方明细列出全部 ' + result.rows.length + ' 笔付款。', [
      ['推导远期并计算贴现权重', forwardCalculation(inputs, first, params.shock) +
        '付款日贴现因子 P = ' + fixed(first.discount, 8) + '。权重 αP = ' + fixed(first.accrual, 8) +
        ' × ' + fixed(first.discount, 8) + ' ≈ ' + fixed(first.weight, 8) + '。'],
      ['汇总权重并求平价固定利率', 'K* = Σ(αPF) / Σ(αP) = ' + fixed(result.floatingFactor, 8) + ' / ' +
        fixed(result.annuity, 8) + ' ≈ ' + percent(result.par, 6) + '。'],
      ['按采用的固定利率计算两腿付款', '头寸方向 s = ' + params.side + '，本金 N = ' + params.notional +
        '，计息因子 α = ' + fixed(first.accrual, 8) + '，K = ' + percent(result.fixedRate, 6) + '。浮动腿 = s × N × α × F ≈ ' +
        precise(first.float) + '，固定腿 = −s × N × α × K ≈ ' + precise(first.fixedCash) + '。'],
      ['贴现并加总', day(first.pay) + ' 净现值 = (' + precise(first.float) + ' + (' + precise(first.fixedCash) +
        ')) × ' + fixed(first.discount, 8) + ' ≈ ' + precise(first.pv) + '。各期净现值合计 = ' + money(result.pv) + '。']
    ], false);
  }

  function flowChart(rows, label) {
    const max = Math.max(0, ...rows.map((row) => Math.abs(row.pv)));
    return '<figure class="pricing-flow"><figcaption>' + label +
      '<span>单位：十亿美元</span></figcaption><div class="pricing-bars">' + rows.map(({ pay, pv }) => {
        const scale = max === 0 ? 0 : Math.abs(pv) / max * 50;
        return '<div class="pricing-bar-row"><span>' + day(pay) + '</span><div class="pricing-track" aria-hidden="true"><i class="' +
          (pv < 0 ? 'negative' : '') + '" style="width:' + scale + '%"></i></div><b>' + money(pv) + '</b></div>';
      }).join('') + '</div></figure>';
  }

  function quoteTable(inputs, instrument, strike, fromS2) {
    const mark = (rate, selected) => {
      const value = percent(rate);
      return selected ? '<mark class="pricing-quote-current">' + value + '（所选合约）</mark>' : value;
    };
    const rows = inputs.quotes.map(([quotedStrike, ...rates]) => [percent(quotedStrike, 0),
      ...rates.map((rate, i) => mark(rate, instrument.quote === i + 1 && Math.abs(quotedStrike - strike) < 1e-10))]);
    const digital = inputs.digital;
    return details('查看课件报价表', '<p class="pricing-explainer">报价为 D0 一次性保费，占名义本金的比例，手续费另计。' +
      (fromS2 ? '上方金额采用 S2 方案报价。此处供对照课件。' : '') + '</p>' +
      table(['执行利率', '季付 Cap', '季付 Floor', '月付 Cap'], rows) +
      '<p class="pricing-explainer">季付数字利息补偿（触发利率 ' + percent(digital.strike, 0) + '）的报价为 ' +
      mark(digital.quote, instrument.kind === 'digital') + '。标准期权表来源为课件第 72–73 页。</p>');
  }

  function optionView(inputs, params) {
    const result = priceOption(inputs, params);
    const instrument = instruments[params.instrument];
    const hasQuote = result.quoteRate !== undefined;
    const fromS2 = params.quoteRate !== undefined;
    const quoteName = fromS2 ? 'S2 方案报价' : '课件报价';
    const modelValue = Math.abs(result.pv);
    const quoteValue = hasQuote ? params.notional * result.quoteRate : null;
    const gap = hasQuote ? quoteValue - modelValue : null;
    const buying = params.side === 1;
    const cashLabel = buying ? '买入当天需支付' :
      result.marketCash < 0 ? '卖出当天需净支付' : '卖出当天净收取';
    const quoteRate = hasQuote ? percent(result.quoteRate, fromS2 ? 6 : 4) : '';
    const asRate = value => params.notional > 0
      ? '名义本金 × ' + percent(value / params.notional, fromS2 ? 6 : 4)
      : '本金为零，无法折算';
    const gapLabel = gap > 0 ? '报价高于模型估值' :
      gap < 0 ? '报价低于模型估值' : '报价与模型估值差额';
    const rows = result.rows.map((r) => [day(r.pay), day(r.fixing), percent(r.rate) + (r.fixing === 0 ? '（已定）' : ''),
      fixed(r.accrual, 6), fixed(r.expiry, 2), r.sigma === null ? '—' : percent(r.sigma),
      r.d1 === null ? '—' : fixed(r.d1, 4), r.d2 === null ? '—' : fixed(r.d2, 4), precise(r.factor),
      fixed(r.discount, 8), precise(r.cash), precise(r.pv)]);
    return metrics(
      metric('模型估值（不含手续费）', asRate(modelValue), amount(modelValue)),
      metric(quoteName + '（不含手续费）', hasQuote ? '名义本金 × ' + quoteRate : '无对应课件报价',
        hasQuote ? amount(quoteValue) : '此合约仍可查看模型估值'),
      metric(gapLabel, hasQuote ? asRate(Math.abs(gap)) : '—', hasQuote ? amount(Math.abs(gap)) : ''),
      metric(hasQuote ? cashLabel : 'D0 交易金额', hasQuote ? amount(Math.abs(result.marketCash)) : '—',
        hasQuote ? (buying ? '报价金额 + 手续费 ' : '报价金额扣除手续费 ') + amount(result.fee) : '需要对应报价才能计算')
    ) + '<p class="pricing-explainer">执行利率 ' + percent(result.strike, 2) + ' 决定何时触发赔付。' +
      (hasQuote ? '报价费率 ' + quoteRate + ' 用于计算 D0 保费。调整曲线或波动率会重算模型估值，' + quoteName + '保持原值。' :
        '课件没有列出这份合约的报价，可以单独查看模型估值。') + '</p>' +
      quoteTable(inputs, instrument, result.strike, fromS2) +
      optionProcess(inputs, params, result) +
      details('付款日明细', table(['付款日', '定息日', '定息 / 远期', '计息因子 α', '定息期限 τ', '年化波动率', 'd₁', 'd₂',
        '期望补偿率（小数）', '贴现因子 P', '模型期望付款（十亿美元）', '理论现值（十亿美元）'], rows)) +
      details('查看逐笔付款现值图', flowChart(result.rows, '逐笔付款现值')) +
      details('定价公式与口径', '<div class="pricing-method"><p>Caplet 现值 = N × α × P × [F Φ(d₁) − K Φ(d₂)]。Floorlet 现值 = N × α × P × [K Φ(−d₂) − F Φ(−d₁)]。</p>' +
        '<p>d₁ = [ln(F/K) + σ²τ/2] / (σ√τ)，d₂ = d₁ − σ√τ。τ 到季初定息日，P 到实际付款日。数字期权以 Φ(d₂) 乘 1% 定额利率，触发条件为 L &gt; 4%。</p>' +
        '<p>首季 L₁＝' + percent(inputs.fixedFirst) + ' 已确定，直接折现实际补偿。月付期权每季三笔付款共享该季的远期、波动率和定息日。卖出头寸的理论现值反号，报价现金流按保费收入减手续费计算。</p>' +
        '<p>计算明细的金额单位为十亿美元。历史模拟波动率和课件报价分别来自 Excel 及课件第72–75页。</p></div>');
  }

  function swapView(inputs, params) {
    const result = priceSwap(inputs, params);
    const alternativeFrequency = params.frequency === 'monthly' ? 'quarterly' : 'monthly';
    const other = priceSwap(inputs, { ...params, frequency: alternativeFrequency });
    const gap = (result.fixedRate - result.par) * 10000;
    const asRate = value => params.notional > 0
      ? '名义本金 × ' + percent(value / params.notional, fromS2 ? 6 : 4)
      : '本金为零，无法折算';
    const gapLabel = Math.abs(gap) < 1e-8 ? '与当前平价相同' :
      '较平价' + (gap > 0 ? '高 ' : '低 ') + fixed(Math.abs(gap), 3) + ' bp';
    const outcome = params.mode === 'par' ? '按当前平价订约，固定腿和浮动腿现值相抵，D0 净现值约为 0。' :
      params.notional === 0 ? '名义本金为 0，两条腿没有现金流。' :
      Math.abs(result.pv) < 1e-12 ? '合同净现值约为 0。' :
      '银行' + swapDirection(params.side) + '。合同固定利率' + gapLabel + '，因此对银行的模型估值为' +
      (result.pv > 0 ? '正。' : '负。');
    const rows = result.rows.map((r) => [day(r.pay), day(r.fixing), percent(r.rate), fixed(r.accrual, 6), fixed(r.discount, 8),
      fixed(r.weight, 8), fixed(r.weightedRate, 8),
      money(r.float), money(r.fixedCash), money(r.pv)]);
    return metrics(
      metric('当前平价固定利率（' + swapFrequency(params.frequency) + '）', percent(result.par, 6),
        swapFrequency(alternativeFrequency) + '平价 ' + percent(other.par, 6)),
      metric(params.mode === 'par' ? '订约采用的固定利率' : '合同固定利率',
        percent(result.fixedRate, 6), params.contractSource + ' · ' + gapLabel),
      metric('银行合同净现值', swapAmount(result.pv), swapDirection(params.side))
    ) + '<p class="note pricing-explainer">' + outcome + 'D0 定价，D90 起息，' + day(result.rows[0].pay) +
      ' 首次付款，D360 到期。</p>' +
      details('查看两条腿现值', table(['现金流方向', 'D0 现值'], [
        ['浮动腿（' + (params.side === 1 ? '收款' : '付款') + '）', swapAmount(result.floatPv)],
        ['固定腿（' + (params.side === 1 ? '付款' : '收款') + '）', swapAmount(result.fixedPv)]
      ])) + swapProcess(inputs, params, result) +
      details('付款日明细', table(['付款日', '定息日', '季度远期', '计息因子 α', '贴现因子 P', 'αP', 'αPF',
        '浮动现金流（十亿美元）', '固定现金流（十亿美元）', '净现值（十亿美元）'], rows)) +
      details('查看逐笔净现金流现值图', flowChart(result.rows, '逐笔净现金流现值')) +
      details('定价公式与口径', '<div class="pricing-method"><p>平价固定利率 K* = Σ(αᵢPᵢFᵢ) / Σ(αᵢPᵢ)。收浮付固时，互换现值 = N × Σ[αᵢPᵢ(Fᵢ − K)]。收固付浮时符号相反。</p>' +
        '<p>D0 签约、D90 起息、D360 到期。每季初定息，按实际付款日贴现。两腿均不交换本金。默认 3.13% 是课件既有合同示例，选择平价模式可检验起始净现值为零。</p>' +
        '<p>净现值为 D0 模型估值。逐笔明细的金额单位为十亿美元。来源为课件第59–63页及第74页。</p></div>');
  }

  function swapGroupView(inputs, contracts) {
    const contractsPriced = contracts.map((contract) => {
      const fixedRate = Number(contract.fixedRate) / 100;
      return { ...contract, ...priceSwap(inputs, { ...contract, fixedRate, shock: shared.shock / 10000 }) };
    });
    const total = sum(contractsPriced.map((contract) => contract.pv));
    return metrics(metric('银行组合净现值', swapAmount(total), '同一 D0 曲线下的各笔互换净现值之和')) +
      table(['交易', '收付方向', '名义本金（十亿美元）', '合同固定利率', '当前平价', '银行净现值'],
        contractsPriced.map((contract, index) => ['第 ' + (index + 1) + ' 笔 · ' + swapFrequency(contract.frequency),
          swapDirection(contract.side), fixed(contract.notional), percent(contract.fixedRate),
          percent(contract.par, 6), swapAmount(contract.pv)])) +
      '<p class="pricing-explainer">各笔合同均沿用 S2 的固定利率。手续费和保证金按题设暂未计入。</p>';
  }

  function curveView(inputs, params) {
    const stats = historicalStats(inputs.history);
    const quarters = schedule(inputs, { start: 0, frequency: 'quarterly', shock: params.shock });
    const rates = quarters.slice(1).map((r, i) => {
      const annual = stats[i].daily * Math.sqrt(252);
      return [day(r.fixing) + '–' + day(r.pay), percent(r.rate), percent(stats[i].daily, 6),
        percent(annual, 6), percent(annual * params.volScale, 6), stats[i].observations];
    });
    const nodeRows = inputs.nodes.map(([node, rate]) => [day(node), fixed(node / 360, 2), percent(rate, 6),
      percent(rate + params.shock, 6), fixed(Math.exp(logDiscount(inputs.nodes, node, params.shock)), 8)]);
    const logStart = logDiscount(inputs.nodes, 90, params.shock);
    const logEnd = logDiscount(inputs.nodes, 180, params.shock);
    const logMonthly = logDiscount(inputs.nodes, 120, params.shock);
    const volatility = stats[0];
    return details('季度远期与定价波动率', table(['起息至付款', '情景远期', '日样本标准差', '历史年化波动率',
      '期权定价波动率', '日变化样本数'], rates), true) +
      process('以 D90–D180 季度和该季度内 D120 的贴现为例。', [
      ['将零息节点换成贴现因子', 'P = exp(−z × T)。P(D90) = exp(−' + percent(inputs.nodes[0][1] + params.shock, 6) +
        ' × 90/360) ≈ ' + fixed(Math.exp(logStart), 8) + '，P(D180) = exp(−' +
        percent(inputs.nodes[1][1] + params.shock, 6) + ' × 180/360) ≈ ' + fixed(Math.exp(logEnd), 8) + '。'],
      ['插值求月度贴现因子', 'D120 的插值权重 = (120 − 90) / (180 − 90) = 1/3。ln P(D120) = 2/3 × (' +
        fixed(logStart, 8) + ') + 1/3 × (' + fixed(logEnd, 8) + ') ≈ ' + fixed(logMonthly, 8) +
        '，因此 P(D120) ≈ ' + fixed(Math.exp(logMonthly), 8) + '。'],
      ['由节点贴现因子推导季度远期', forwardCalculation(inputs, quarters[1], params.shock)],
      ['从模拟历史远期估计年化波动率', '逐日计算 ln(Fₜ/Fₜ₋₁)，得到 ' + volatility.observations +
        ' 个对数变化。日样本标准差 = √(' + precise(volatility.squaredDeviations) + ' / ' +
        (volatility.observations - 1) + ') ≈ ' + percent(volatility.daily, 6) + '，乘 √252 得年化波动率 ' +
        percent(volatility.daily * Math.sqrt(252), 6) + '。乘当前倍率 ' + percent(params.volScale, 2) +
        ' 后，期权定价采用 ' + percent(volatility.daily * Math.sqrt(252) * params.volScale, 6) + '。']
    ]) + '<figure class="pricing-curve"><figcaption>' + (params.series === 'rates' ? '零息利率与季度远期' : 'D0 贴现因子') +
      '</figcaption><div class="pricing-canvas-wrap"><canvas role="img" aria-label="D0 曲线图，数据见下方定价节点表"></canvas></div>' +
      (params.series === 'rates' ? '<div class="pricing-legend"><span>零息利率（月度插值）</span><span>首年远期（按季度起息日）</span></div>' : '') + '</figure>' +
      details('D0 曲线节点', table(['节点', '年限', 'Excel 零息利率', '情景零息利率', '情景贴现因子'], nodeRows), true) +
      details('数据来源与计算', '<div class="pricing-method"><p>以 Excel「D0曲线」为准。P(0,T) = exp(−z(T)T)，相邻给定节点之间对 ln P 做线性插值。季度远期 = [P(0,T₁) / P(0,T₂) − 1] / 0.25。</p>' +
        '<p>Excel「模拟历史曲线」有 31 个样本日，各段季度远期形成 30 个日对数变化。年化波动率 = STDEV.S × √252。首期采用「D0定价输入」中的已定息 3%。</p></div>');
  }

  function drawCurve(canvas, inputs, params) {
    const box = canvas.getBoundingClientRect();
    if (box.width === 0) return;
    const ratio = window.devicePixelRatio || 1;
    const width = box.width;
    const height = box.height;
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    const context = canvas.getContext('2d');
    context.scale(ratio, ratio);
    const discount = params.series === 'discount';
    const end = 360 * params.years;
    const monthly = Array.from({ length: end / 30 + 1 }, (_, i) => {
      const pay = i * 30;
      const log = logDiscount(inputs.nodes, pay, params.shock);
      return [pay, discount ? Math.exp(log) : (pay === 0 ? inputs.nodes[0][1] + params.shock : -log * 360 / pay) * 100];
    });
    const forwards = discount ? [] : schedule(inputs, { start: 90, frequency: 'quarterly', shock: params.shock })
      .map((r) => [r.fixing, r.rate * 100]);
    const values = [...monthly, ...forwards].map((point) => point[1]);
    const bottom = Math.min(...values);
    const top = Math.max(...values);
    const padding = Math.max((top - bottom) * 0.13, 0.005);
    const low = bottom - padding;
    const high = top + padding;
    const left = 53, right = width - 25, yTop = 13, yBottom = height - 31;
    const x = (n) => left + (right - left) * n / end;
    const y = (v) => yBottom - (yBottom - yTop) * (v - low) / (high - low);
    const { fontSize, fontFamily } = window.getComputedStyle(canvas);
    context.font = fontSize + ' ' + fontFamily;
    for (let i = 0; i <= 4; i++) {
      const value = low + (high - low) * i / 4;
      const row = y(value);
      context.strokeStyle = '#e4e9f2';
      context.beginPath();
      context.moveTo(left, row);
      context.lineTo(right, row);
      context.stroke();
      context.fillStyle = '#4c5c74';
      context.textAlign = 'right';
      context.fillText(discount ? fixed(value, 3) : fixed(value, 2) + '%', left - 7, row + 4);
    }
    const ticks = params.years === 1 ? [0, 90, 180, 270, 360] : [0, 720, 1440, 2160, 2520];
    context.textAlign = 'center';
    ticks.forEach((n) => context.fillText(day(n), x(n), height - 10));
    function line(points, color, dashed) {
      if (!points.length) return;
      context.strokeStyle = color;
      context.lineWidth = 2.5;
      context.setLineDash(dashed ? [5, 4] : []);
      context.beginPath();
      points.forEach(([px, py], i) => i === 0 ? context.moveTo(x(px), y(py)) : context.lineTo(x(px), y(py)));
      context.stroke();
      context.setLineDash([]);
      if (dashed) points.forEach(([px, py]) => {
        context.beginPath();
        context.arc(x(px), y(py), 4, 0, 2 * Math.PI);
        context.fillStyle = color;
        context.fill();
      });
    }
    line(monthly, '#305c9a', false);
    line(forwards, '#9a581a', true);
  }

  const views = { options: optionView, swaps: swapView, curve: curveView };
  const futurePanels = ['option-future', 'swap-future'];
  const valuationDays = Array.from({ length: 13 }, (_, index) => 30 * index);
  const valuationMemory = { 'option-future': 90, 'swap-future': 90 };

  function estimateFutureValue(inputs, contracts, valuationDay, isOption, settings = shared) {
    const shock = settings.shock / 10000;
    const rollDenominator = Math.exp(logDiscount(inputs.nodes, valuationDay, shock));
    const trades = contracts.map((contract) => {
      const strike = contract.strike / 100;
      const fixedRate = Number(contract.fixedRate) / 100;
      const params = { ...contract, shock, strike, fixedRate, volScale: settings.volScale / 100 };
      // S2 保护组合仅买入期权，已保存的合约可能没有方向字段。
      if (isOption) params.side ??= 1;
      const cashFlows = isOption
        ? optionCashFlows(inputs, params, instruments[contract.instrument], strike, valuationDay)
        : priceSwap(inputs, params).rows.map((row) => ({ ...row, cash: row.float + row.fixedCash }));
      const remaining = cashFlows.filter((row) => row.pay > valuationDay).map((row) => {
        const discount = row.discount / rollDenominator;
        return { ...row, discount, pv: row.cash * discount };
      });
      const settledCash = sum(cashFlows.filter((row) => row.pay <= valuationDay).map((row) => row.cash));
      return { contract, remaining, settledCash, pv: sum(remaining.map((row) => row.pv)) };
    });
    return { trades, pv: sum(trades.map((trade) => trade.pv)), settledCash: sum(trades.map((trade) => trade.settledCash)) };
  }

  const linked = {};
  function syncPortfolios() {
    for (const panel of ['options', 'swaps']) {
      const portfolio = window.S2Pricing?.portfolio(panel === 'options' ? 'option-future' : 'swap-future');
      if (linked[panel] === portfolio) continue;
      linked[panel] = portfolio;
      delete transferMemory[panel];
      delete memory[panel];
      if (!portfolio?.contracts.length) continue;
      const { contracts, shock, ...source } = portfolio;
      shared.shock = Number(shock ?? 0);
      curveSource = '由 S2 浮息情景带入';
      let values = { contracts, shock: shared.shock };
      if (contracts.length === 1) {
        const { quoteRate, ...contract } = contracts[0];
        source.quoteRate = quoteRate;
        memory[panel] = { ...defaults[panel], ...contract };
        values = { ...contract, shock: shared.shock };
      }
      transferMemory[panel] = { values, source };
    }
  }

  function optionGroupView(inputs, group) {
    const data = { ...inputs, fixedFirst: group.source.firstFixing };
    const trades = group.values.contracts.map(contract => ({
      ...contract, strike: contract.strike / 100, shock: shared.shock / 10000, volScale: shared.volScale / 100
    }));
    const total = sum(trades.map(params => priceOption(data, params).pv));
    return metrics(metric('期权组合模型估值（不含手续费）', amount(total), '按 S2 各笔期权合计')) +
      trades.map((params, index) => details('第 ' + (index + 1) + ' 笔 · ' + instruments[params.instrument].name +
        ' · 行权 ' + percent(params.strike, 2) + ' · 本金 ' + params.notional + ' 十亿美元',
        optionView(data, params))).join('');
  }

  function activateFuture(root, panel, inputs, portfolio, openInputs, openS2) {
    syncPortfolios();
    const isOption = panel === 'option-future';
    const product = isOption ? '期权' : '互换';
    const context = describePricingInputs(isOption ? 'options' : 'swaps');
    root.innerHTML = '<div class="note pricing-transfer pricing-context"><span>' + escapeHtml(context) + '</span><div class="pricing-context-actions">' +
      '<button type="button" class="button secondary" data-edit-inputs>修改定价输入</button>' +
      '<button type="button" class="button secondary" data-back-s2>返回 S2 选择方案</button></div></div>';
    root.querySelector('[data-edit-inputs]').addEventListener('click', openInputs);
    root.querySelector('[data-back-s2]').addEventListener('click', openS2);
    if (!portfolio?.contracts.length) {
      root.insertAdjacentHTML('beforeend', '<p class="note">请在 S2 先选择可行的融资组合，再' +
        (isOption ? '配置期权并填写有效的正数本金。' : '选择季度净额互换或分组互换。') + '</p>');
      return;
    }

    const pricingInputs = isOption ? { ...inputs, fixedFirst: portfolio.firstFixing } : inputs;
    const timeline = valuationDays.map((valuationDay) =>
      estimateFutureValue(pricingInputs, portfolio.contracts, valuationDay, isOption));
    root.insertAdjacentHTML('beforeend', '<div class="pricing-controls"><div class="pricing-inputs">' +
      select('valuationDay', '估值日（当日付款结算后）', valuationDays.map((value) => [value, day(value)])) +
      '</div><p class="pricing-explainer">来自 S2 · ' + escapeHtml(portfolio.label) + ' · ' + portfolio.contracts.length + ' 笔' +
      (isOption ? ' · 首季定盘 ' + percent(portfolio.firstFixing) : '') + '。</p>' +
      (portfolio.skipped ? '<p class="pricing-warning">有 ' + portfolio.skipped + ' 行期权本金为空、为零或超出范围，未计入本次估值。</p>' : '') +
      '</div><p class="pricing-explainer">以下为沿 D0 曲线推演的情景估值。后续定盘按曲线远期实现的路径假设，实际未来利率与成交价格会变化。</p>' +
      '<div data-future-selection></div>' +
      '<h3 class="pricing-subtitle">各估值日组合结果</h3>' +
      table(['估值日', '剩余合约价值（万美元）', '情景累计结算现金流（万美元）'],
        timeline.map((estimate, index) => [day(valuationDays[index]), swapAmount(estimate.pv), swapAmount(estimate.settledCash)])) +
      details('查看剩余价值变化图', flowChart(timeline.map((estimate, index) =>
        ({ pay: valuationDays[index], pv: estimate.pv })), '各估值日剩余合约价值')) +
      details('估值约定与公式', '<div class="pricing-method"><p>估值日为 t，未来付款日为 T。使用 D0 曲线隐含的折现因子 P(t,T)=P(0,T)/P(0,t)，每笔未付款的情景现金流按此贴现后加总。</p>' +
        '<p>未来季度按 D0 曲线推导远期。估值日恰逢定息日时，按当日定息已完成处理。已结算款项按名义金额累计，未做再投资。</p>' +
        (isOption ? '<p>尚未定息的期权仍用 Black–76，期限为估值日至定息日，波动率沿用 S3.01 的相应季度参数。已定息的付款使用情景定盘计算补偿。D0 保费和手续费单列。</p>' :
          '<p>互换沿用 S2 固定利率、方向和本金，只交换利息。没有计入手续费和保证金。互换价值独立于期权波动率。</p>') +
        '<p>D360 付款结算后，剩余合约价值为零。</p></div>'));

    const control = root.querySelector('[name=valuationDay]');
    const selection = root.querySelector('[data-future-selection]');
    control.value = valuationMemory[panel];
    function update() {
      const valuationDay = Number(control.value);
      valuationMemory[panel] = valuationDay;
      const estimate = timeline[valuationDay / 30];
      const tradeName = ({ contract }, index) => '第 ' + (index + 1) + ' 笔 · ' +
        (isOption ? instruments[contract.instrument].name : swapFrequency(contract.frequency) + '互换');
      const tradeRows = estimate.trades.map((trade, index) => [tradeName(trade, index),
        isOption ? '买入，行权 ' + percent(trade.contract.strike / 100, 2) :
          swapDirection(trade.contract.side) + '，固定 ' + percent(trade.contract.fixedRate / 100),
        fixed(trade.contract.notional), swapAmount(trade.pv), swapAmount(trade.settledCash)]);
      const paymentRows = estimate.trades.flatMap((trade, index) => trade.remaining.map((row) => [
        tradeName(trade, index), day(row.fixing), day(row.pay), percent(row.rate, 6),
        row.fixing > valuationDay ? '待定息' : row.fixing === 0 ? 'S2 首季定盘' : '情景已定息',
        fixed(row.discount, 8), swapAmount(row.cash), swapAmount(row.pv)]));
      const paymentDetails = paymentRows.length ? details('查看当前估值日的剩余付款明细',
        table(['交易', '定息日', '付款日', '定盘或远期', '定息状态', '估值日贴现因子', '付款（万美元）', '现值（万美元）'], paymentRows)) :
        '<p class="pricing-explainer">所有合约付款已结算。</p>';
      selection.innerHTML = metrics(
        metric(day(valuationDay) + ' 剩余' + product + '价值', swapAmount(estimate.pv), '银行口径，估值日现值'),
        metric('情景累计结算现金流', swapAmount(estimate.settledCash), '截至估值日，含当日付款'),
        ...(isOption ? [metric('D0 保费及手续费', swapAmount(portfolio.openingCash), 'S2 案例支出，独立列示')] : [])
      ) + '<h3 class="pricing-subtitle">' + day(valuationDay) + ' 逐笔价值</h3>' +
        table(['交易', '银行方向及条款', '本金（十亿美元）', '剩余价值（万美元）', '累计结算（万美元）'], tradeRows) + paymentDetails;
    }
    control.addEventListener('change', update);
    update();
  }

  function describePricingInputs(panel) {
    const curve = 'D0 零息曲线平移 ' + shockLabel(shared.shock) + '（' + curveSource + '）。';
    if (panel === 'curve') return curve + '该曲线供期权和互换共用。';
    return curve + (panel === 'options' ? '期权波动率采用历史年化值的 ' + shared.volScale + '%。' :
      '普通固定对浮动互换无需波动率。');
  }

  function activate(root, block, inputs, transfer, openInputs) {
    if (!root || !inputs || !views[block.panel]) return;
    syncPortfolios();
    if(typeof sharedAlmRates!=='undefined' && sharedAlmRates.l_float_pct!=null)
      inputs={...inputs,fixedFirst:sharedAlmRates.l_float_pct/100};
    const panel = block.panel;
    if (panel === 'swaps' && !linked.swaps?.contracts.length) {
      root.innerHTML = '<p class="note">请先在 S2 选择可行的融资组合和互换方案。</p>' +
        '<button type="button" class="button secondary" data-back-s2>返回 S2 选择方案</button>';
      root.querySelector('[data-back-s2]').addEventListener('click', () => openBoardStep('s2', 'funding', 's2_swap_risk'));
      return;
    }
    if (transfer) {
      transferMemory[panel] = transfer;
      const { shock, contracts, ...contract } = transfer.values;
      shared.shock = Number(shock);
      curveSource = '由 S2 浮息情景带入';
      if (!contracts) memory[panel] = { ...defaults[panel], ...contract };
    }
    const isCurve = panel === 'curve';
    root.innerHTML = '<p class="note pricing-transfer" data-transfer hidden></p>' +
      '<div class="note pricing-transfer pricing-context"><span data-pricing-inputs></span>' +
      (isCurve || !openInputs ? '' : '<button type="button" class="button secondary" data-edit-inputs>修改定价输入</button>') + '</div>';
    root.querySelector('[data-edit-inputs]')?.addEventListener('click', openInputs);
    const transferNote = root.querySelector('[data-transfer]');
    const inputNote = root.querySelector('[data-pricing-inputs]');
    const group = transferMemory[panel];
    if (group?.values.contracts) {
      transferNote.hidden = false;
      transferNote.textContent = '来自 S2 · ' + group.source.label;
      inputNote.textContent = describePricingInputs(panel);
      const options = panel === 'options';
      root.insertAdjacentHTML('beforeend', (options ? optionGroupView(inputs, group) : swapGroupView(inputs, group.values.contracts)) +
        '<button type="button" class="button secondary" data-single-swap>' + (options ? '返回单笔期权定价' : '查看第 1 笔互换定价') + '</button>');
      root.querySelector('[data-single-swap]').addEventListener('click', () => {
        if (options) {
          delete transferMemory[panel];
        } else {
          const values = { ...group.values.contracts[0], shock: group.values.shock };
          transferMemory.swaps = { values, source: { label: group.source.label + ' · 第 1 笔' } };
          memory.swaps = group.values.contracts[0];
        }
        activate(root, block, inputs, undefined, openInputs);
        root.querySelector('select').focus();
      });
      return;
    }
    root.insertAdjacentHTML('beforeend', '<form class="pricing-controls"><div class="pricing-inputs">' + controls[panel]() +
      '</div><button type="button" class="button secondary" data-reset>' +
      (isCurve ? '恢复默认定价输入' : panel === 'swaps' ? '恢复 S2 合约' : '恢复默认合约') + '</button></form>' +
      '<p class="pricing-error" role="alert" hidden>请输入各字段范围内的有效数字。</p><div class="pricing-results"></div>');
    const form = root.querySelector('form');
    const results = root.querySelector('.pricing-results');
    const fields = form.elements;
    const error = root.querySelector('.pricing-error');
    const disabledField = panel === 'options' ? fields.strike : fields.fixedRate;
    let observer;
    const setValues = (data) => Object.entries(data).forEach(([key, value]) => { fields[key].value = value; });

    function update() {
      if (disabledField) {
        disabledField.disabled = panel === 'options' ? fields.instrument.value === 'digital' : fields.mode.value === 'par';
        if (panel === 'options' && disabledField.disabled) {
          if (disabledField.dataset.previous === undefined) disabledField.dataset.previous = disabledField.value;
          disabledField.value = inputs.digital.strike * 100;
        } else if (disabledField.dataset.previous !== undefined) {
          disabledField.value = disabledField.dataset.previous;
          delete disabledField.dataset.previous;
        }
      }
      const values = Object.fromEntries(Object.keys(defaults[panel]).map((key) => [key, fields[key].value]));
      memory[panel] = { ...values };
      if (disabledField?.dataset.previous !== undefined) memory[panel].strike = disabledField.dataset.previous;
      if (isCurve) {
        if (Number(fields.shock.value) !== shared.shock) curveSource = '在 S3.01 手动设置';
        shared.shock = Number(fields.shock.value);
        if (fields.volScale.validity.valid) shared.volScale = Number(fields.volScale.value);
        root.querySelector('[data-shock]').textContent = shockLabel(shared.shock);
      }
      inputNote.textContent = describePricingInputs(panel);
      const transferred = transferMemory[panel];
      transferNote.hidden = !transferred;
      if (transferred) {
        transferNote.textContent = '从 S2 带入：' + transferred.source.label +
          '。带入时 S2 浮息情景为 ' + shockLabel(transferred.values.shock) + '，用于初始化共享的 D0 曲线平移。' +
          (panel === 'options' ? '首季沿用 S2 已定利率 ' + percent(transferred.source.firstFixing) + '。' : '');
      }
      const valid = form.checkValidity();
      error.hidden = valid;
      results.hidden = !valid;
      if (!valid) return;

      const params = { ...values, side: Number(values.side), notional: Number(values.notional), strike: Number(values.strike) / 100,
        fixedRate: Number(values.fixedRate) / 100, volScale: shared.volScale / 100, shock: shared.shock / 10000, years: Number(values.years) };
      const pricingInputs = transferred?.source.firstFixing === undefined ? inputs :
        { ...inputs, fixedFirst: transferred.source.firstFixing };
      if (transferred && values.instrument === transferred.values.instrument && Number(values.strike) === transferred.values.strike) {
        params.quoteRate = transferred.source.quoteRate;
      }
      if (panel === 'swaps') {
        const contract = transferred.values;
        const edited = Object.keys(defaults.swaps).some((key) => Number.isFinite(Number(contract[key]))
          ? Number(values[key]) !== Number(contract[key]) : values[key] !== contract[key]);
        params.contractSource = values.mode === 'par' ? '采用当前 D0 曲线' :
          edited ? '以 S2 条款为基础调整' : '来自 S2 的合同';
      }
      const disclosure = [...results.querySelectorAll('details')].map((item) => item.open);
      results.innerHTML = views[panel](pricingInputs, params);
      disclosure.forEach((open, index) => { results.querySelectorAll('details')[index].open = open; });
      if (isCurve) {
        observer?.disconnect();
        const canvas = results.querySelector('canvas');
        drawCurve(canvas, inputs, params);
        if (typeof ResizeObserver !== 'undefined') {
          observer = new ResizeObserver(() => {
            if (canvas.isConnected) drawCurve(canvas, inputs, params);
            else observer.disconnect();
          });
          observer.observe(canvas);
        }
      }
    }

    setValues(memory[panel] || defaults[panel]);
    if (isCurve) setValues(shared);
    form.addEventListener('submit', (event) => event.preventDefault());
    form.addEventListener('input', update);
    form.querySelector('[data-reset]').addEventListener('click', () => {
      if (disabledField) delete disabledField.dataset.previous;
      if (panel === 'swaps') {
        const { shock, ...contract } = transferMemory.swaps.values;
        setValues(contract);
      } else {
        delete transferMemory[panel];
        setValues(defaults[panel]);
      }
      if (isCurve) {
        Object.assign(shared, sharedDefaults);
        curveSource = '默认基准曲线';
        setValues(sharedDefaults);
      }
      update();
    });
    update();
  }

  window.S3Pricing = {
    syncS1(key,rates) {
      const previous=shared.shock, source=curveSource;
      syncPortfolios();
      shared.shock=key==='rate_shock_bp'?rates.rate_shock_bp:previous;
      curveSource=key==='rate_shock_bp'?'由 S1 利率情景带入':source;
    },
    settings() { syncPortfolios(); return { ...shared, curveSource }; },
    activate, activateFuture, futurePanels, panels: [...Object.keys(views), ...futurePanels],
    priceOption, priceSwap, logDiscount, historicalStats, estimateFutureValue
  };
})();
