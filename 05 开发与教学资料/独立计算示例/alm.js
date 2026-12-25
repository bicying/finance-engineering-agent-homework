const sharedAlmRates = {};

function renderAlm(block) {
  const controls = block.components.find((component) => component.type === 'controls');
  const esc = escapeHtml;
  return `<div class="alm"><section class="decision-summary" aria-labelledby="s1-summary-title"><h3 id="s1-summary-title">当前风险概况</h3><dl class="decision-grid"></dl></section><p class="note">${esc(block.intro)}</p><div class="alm-grid">${block.components.map((component) => `<section class="block alm-card ${component.wide ? 'alm-wide' : ''}" id="${esc(component.id)}" tabindex="-1"><h3 class="block-title">${esc(component.title)}</h3>${component === controls ? `<div class="alm-sliders">${controls.items.map((item) => `<label class="param-control"><span><b>${esc(item.name)}</b><output></output></span><input type="range" data-key="${esc(item.key)}" data-unit="${esc(item.unit)}" min="${Number(item.min)}" max="${Number(item.max)}" step="${Number(item.step)}" value="${sharedAlmRates[item.key] ?? Number(item.default)}"></label>`).join('')}</div>` : ''}<div class="alm-content"></div></section>`).join('')}</div></div>`;
}

function calculateAlm(common, inputs) {
  const values = { ...common, ...inputs };
  const { d0_withdrawal_b: withdrawal, cash_b: cash, confirmed_funding_b: funding,
    rate_shock_bp: shock, l_float_pct: rate, deposit_interest_bearing_b: interestDeposits,
    deposit_noninterest_b: deposits, short_debt_b: debt, book_equity_b: equity,
    asset_repricing_b: asset, liab_repricing_b: liability } = values;
  const annualShock = shock / 10000;
  const quartersNet = (percent) => 0.3775 - 15 * percent / 100;
  return Object.assign(values, {
    available_b: cash + funding, gap_b: Math.max(0, withdrawal - cash - funding),
    deposit_noninterest_after_b: deposits - withdrawal,
    deposit_total_after_b: interestDeposits + deposits - withdrawal,
    funding_stack_base_b: [interestDeposits, deposits - withdrawal, debt, equity],
    funding_stack_withdrawn_b: [0, withdrawal, 0, 0],
    post_withdrawal_assets_b: values.asset_total_b - withdrawal,
    principal_net_b: 50 - withdrawal - debt,
    repricing_net_gap_b: asset - liability,
    nii_asset_b: asset * annualShock, nii_liab_b: liability * annualShock,
    nii_first_order_b: (asset - liability) * annualShock,
    a_q: 13.75 * (rate / 100 + 0.01), b_m: 8 * (rate / 100 - 0.01),
    c_q: 4.75 * rate / 100, float_net_q: quartersNet(rate),
    l_shock_pct: rate + shock / 100, float_net_q_shock: quartersNet(rate + shock / 100),
    float_net_y_shock: 4 * quartersNet(rate + shock / 100),
    float_delta_q: -15 * annualShock, float_delta_y: -60 * annualShock
  });
}

function activateAlm(root, block) {
  const inputs = [...root.querySelectorAll('input[type=range]')];
  const esc = escapeHtml;
  const number = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 4, useGrouping: false });
  function update() {
    const values = calculateAlm(block.data.common, Object.fromEntries(inputs.map((input) => {
      if (['l_float_pct', 'rate_shock_bp', 'd0_withdrawal_b', 'cash_b', 'confirmed_funding_b'].includes(input.dataset.key)) {
        sharedAlmRates[input.dataset.key] = Number(input.value);
      }
      const sign = input.dataset.key === 'rate_shock_bp' && Number(input.value) > 0 ? '+' : '';
      input.parentElement.querySelector('output').textContent = `${sign}${input.value} ${input.dataset.unit}`;
      return [input.dataset.key, Number(input.value)];
    })));
    const show = (text) => esc(String(text ?? '').replace(/{{(\w+)}}/g, (_, key) =>
      typeof values[key] === 'number' ? number.format(values[key]) : values[key] ?? '待确认'));
    root.querySelector('.decision-grid').innerHTML = [
      ['D0 当日资金缺口', '{{gap_b}} 十亿美元', '提款 {{d0_withdrawal_b}}，可用资金 {{available_b}}'],
      ['提款前净重定价缺口', '{{repricing_net_gap_b}} 十亿美元', '浮动资产 {{asset_repricing_b}} 减浮动负债 {{liab_repricing_b}}'],
      ['一年净利息收入（NII）', '{{nii_first_order_b}} 十亿美元', '{{rate_shock_bp}} bp 冲击下的一阶变动'],
      ['权益经济价值（EVE）', '待确认', '需核实存款行为期限与估值口径']
    ].map(([label, value, detail]) => `<div><dt>${label}</dt><dd><strong>${show(value)}</strong><small>${show(detail)}</small></dd></div>`).join('');
    const emphasis = /\bD(?:0|360)\b|提款/;
    const highlight = (text, enabled) => enabled && emphasis.test(String(text))
      ? `<mark class="alm-timing-mark">${show(text)}</mark>` : show(text);
    const detail = (data, highlightTiming = false) => data ? `<details><summary>查看依据</summary><dl>${Object.entries(data).map(([key, value]) => `<dt>${highlight(key, highlightTiming)}</dt><dd>${highlight(value, highlightTiming)}</dd>`).join('')}</dl></details>` : '';
    for (const group of block.components) {
      const [component, mix] = group.type === 'pair' ? group.items : [group];
      const content = document.getElementById(group.id).querySelector('.alm-content');
      const opened = [...content.querySelectorAll('details')].map((item) => item.open);
      let body = '';
      if (component.type === 'table') {
        const highlightTiming = ['s1_asset_terms', 's1_funding_terms'].includes(component.id);
        const rows = values[component.rowsField];
        const max = mix && Math.max(1, ...rows.map(row => row.amount_b));
        function amountCell(row) {
          const i = mix.x.indexOf(row.item);
          if (i < 0) return show(row.amount_b);
          const bars = mix.series.map(series => {
            const amount = values[series.field][i];
            return `<span title="${show(series.name)} ${show(amount)}" style="width:${100 * amount / max}%"></span>`;
          }).join('');
          return `<div class="alm-amount"><b>${show(row.amount_b)}</b><div class="alm-track">${bars}</div></div>`;
        }
        const legend = mix?.series.length > 1
          ? `<span class="alm-amount-key">${mix.series.map(series => `<span>${show(series.name)}</span>`).join('')}</span>` : '';
        const headers = component.columns.map(column =>
          `<th>${show(column.name)}${column.key === 'amount_b' ? legend : ''}</th>`).join('');
        const tableRows = rows.map(row => {
          const cells = component.columns.map((column, index) => {
            if (mix && column.key === 'amount_b') return `<td>${amountCell(row)}</td>`;
            const text = highlight(row[column.key], highlightTiming && column.key !== 'yield_text');
            return `<td>${text}${index === 0 && !mix ? detail(row.detail, highlightTiming) : ''}</td>`;
          }).join('');
          return `<tr>${cells}</tr>`;
        }).join('');
        body = `<div class="table-wrap"><table><thead><tr>${headers}</tr></thead><tbody>${tableRows}</tbody></table></div>`;
      }
      if (component.type === 'matrix') {
        body = `<p>${show(component.subTitle)}</p><div class="table-wrap alm-matrix"><table><thead><tr><th rowspan="2" colspan="2">${show(component.labelName)}</th>${component.colGroups.map((group) => `<th colspan="${Number(group.span)}">${show(group.name)}</th>`).join('')}</tr><tr>${component.cols.map((col) => `<th>${show(col)}</th>`).join('')}</tr></thead><tbody>${component.rows.map((row, index) => `<tr>${row.group !== component.rows[index - 1]?.group ? `<th class="alm-rowgroup" scope="rowgroup" rowspan="${component.rows.filter((entry) => entry.group === row.group).length}">${show(row.group.slice(0, 2))}<br>${show(row.group.slice(2))}</th>` : ''}<th scope="row">${show(row.label)}<small>${show(row.hint)}</small></th>${row.cells.map((cell) => `<td class="${cell.startsWith('+') ? 'alm-in' : cell.startsWith('−') ? 'alm-out' : ''}">${show(cell) || '–'}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
      }
      if (component.type === 'chart') {
        const color = (series) => /^#[0-9a-f]{6}$/i.test(series.color) ? series.color : '#3a4a6a';
        const palette = ['#315e86', '#849ab1', '#bc812c', '#28736a', '#a7b3c4'];
        const seriesColor = (series) => component.id === 's1_funding_mix' && series === component.series[1]
          ? '#bc812c' : palette[component.series.indexOf(series)] || color(series);
        const totals = component.x.map((_, index) => component.series.reduce((sum, series) => sum + values[series.field][index], 0));
        const max = Math.max(1, ...totals);
        body = `<div class="alm-chart"><div class="alm-legend">${component.series.map((series) => `<span><i style="background:${seriesColor(series)}"></i>${show(series.name)}</span>`).join('')}</div>${component.x.map((label, index) => `<div class="alm-bar"><div>${show(label)}<small>${show(component.sub?.[index])}</small></div><div class="alm-track" role="img" aria-label="${show(component.series.map((series) => series.name + ' ' + values[series.field][index]).join('，'))}">${component.series.map((series) => {
          const amount = values[series.field][index];
          return amount ? `<span title="${show(series.name)} ${amount}" style="width:${amount / max * 100}%;background:${seriesColor(series)}">${amount / max >= 0.14 ? amount : ''}</span>` : '';
        }).join('')}</div><b>${totals[index]}</b></div>${detail(values[component.series[0].field + '_detail']?.[label])}`).join('')}</div>`;
      }
      const noteText = mix?.note ?? component.note;
      const note = noteText ? `<p class="note alm-note">${show(noteText)}</p>` : '';
      content.innerHTML = component.type === 'chart' ? body.slice(0, -6) + note + '</div>' : body + note;
      content.querySelectorAll('details').forEach((item, index) => { item.open = Boolean(opened[index]); });
    }
  }
  inputs.forEach((input) => input.addEventListener('input', () => {
    update();
    window.S2Pricing?.syncS1(input.dataset.key);
    window.S3Pricing?.syncS1(input.dataset.key,sharedAlmRates);
  }));
  update();
}
