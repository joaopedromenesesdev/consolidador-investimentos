const MONTH_FULL = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'
];

const CHART_PALETTE = [
  '#1D4ED8',
  '#0284C7',
  '#059669',
  '#C9A227',
  '#7C3AED',
  '#EA580C',
  '#DB2777',
  '#0D9488'
];

const brlFormatter = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2
});

const pct2Formatter = new Intl.NumberFormat('pt-BR', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2
});

const pct4Formatter = new Intl.NumberFormat('pt-BR', {
  minimumFractionDigits: 4,
  maximumFractionDigits: 4
});

export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function formatBRL(value) {
  const num = Number.isFinite(value) ? value : 0;
  return brlFormatter.format(Object.is(num, -0) ? 0 : num);
}

export function formatPercentPair(value) {
  const num = Number.isFinite(value) ? value : 0;
  const safe = Object.is(num, -0) ? 0 : num;
  const abs = Math.abs(safe);
  const sign = safe < 0 ? '-' : '';
  return {
    short: `${sign}${pct2Formatter.format(abs)}%`,
    exact: `${sign}${pct4Formatter.format(abs)}%`
  };
}

export function formatSignedPp(value) {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  const safe = Object.is(value, -0) ? 0 : value;
  const roundedAbs = Math.round(Math.abs(safe) * 100) / 100;
  if (roundedAbs === 0) {
    return safe < 0 ? '-0,00 p.p.' : '0,00 p.p.';
  }
  const sign = safe < 0 ? '-' : '+';
  return `${sign}${pct2Formatter.format(roundedAbs)} p.p.`;
}

export function formatSignedBps(value) {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  const safe = Object.is(value, -0) ? 0 : value;
  const roundedAbs = Math.round(Math.abs(safe));
  if (roundedAbs === 0) {
    return safe < 0 ? '-0 bps' : '0 bps';
  }
  const sign = safe < 0 ? '-' : '+';
  return `${sign}${roundedAbs} bps`;
}

export function formatPctCdi(value) {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  const safe = Object.is(value, -0) ? 0 : value;
  const sign = safe < 0 ? '-' : '';
  return `${sign}${pct2Formatter.format(Math.abs(safe))}%`;
}

function truncateLabel(text, maxLen = 12) {
  const clean = String(text ?? '').trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen - 1)}…`;
}

function signToneClass(value) {
  if (value > 0) return 'rpt-pos';
  if (value < 0) return 'rpt-neg';
  return '';
}

export function renderDonutSvg(instituicoes = [], patrimonioTotal = 0) {
  const items = Array.isArray(instituicoes)
    ? [...instituicoes].sort((a, b) => b.pesoCarteiraPct - a.pesoCarteiraPct)
    : [];

  if (items.length === 0 || patrimonioTotal <= 0) {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 156" width="100%" height="156" role="img" aria-label="Sem alocação por instituição">
      <circle cx="70" cy="78" r="48" fill="none" stroke="#E2E8F0" stroke-width="16" />
      <text x="70" y="81" text-anchor="middle" font-size="9" fill="#64748B">Sem dados</text>
    </svg>`;
  }

  const rowHeight = 20;
  const legendStartY = Math.max(24, 78 - ((items.length - 1) * rowHeight) / 2);
  const svgHeight = Math.max(156, Math.ceil(legendStartY + items.length * rowHeight + 14));
  const cy = Math.round(svgHeight / 2);
  const cx = 70;
  const radius = 50;
  const circumference = 2 * Math.PI * radius;

  let offset = 0;
  const slices = [];
  const legendRows = [];

  items.forEach((inst, idx) => {
    const color = CHART_PALETTE[idx % CHART_PALETTE.length];
    const ratio = Math.max(0, Math.min(1, (inst.pesoCarteiraPct || 0) / 100));
    const sliceLen = ratio * circumference;

    if (items.length === 1) {
      slices.push(
        `<circle cx="${cx}" cy="${cy}" r="${radius}" fill="none" stroke="${color}" stroke-width="16" />`
      );
    } else if (sliceLen > 0) {
      const gap = 1.4;
      const dash = Math.max(0.5, sliceLen - gap);
      slices.push(
        `<circle cx="${cx}" cy="${cy}" r="${radius}" fill="none" stroke="${color}" stroke-width="16" stroke-dasharray="${dash.toFixed(2)} ${(circumference - dash).toFixed(2)}" stroke-dashoffset="${(-offset).toFixed(2)}" transform="rotate(-90 ${cx} ${cy})" />`
      );
      offset += sliceLen;
    }

    const rowY = legendStartY + idx * rowHeight;
    const pesoTxt = formatPercentPair(inst.pesoCarteiraPct).short;
    const valTxt = formatBRL(inst.patrimonioTotal);
    legendRows.push(`
      <rect x="142" y="${(rowY - 8).toFixed(1)}" width="8" height="8" rx="2" fill="${color}" />
      <text x="155" y="${rowY.toFixed(1)}" font-size="9" font-weight="600" fill="#0F172A">${escapeHtml(truncateLabel(inst.instituicao, 12))}</text>
      <text x="262" y="${rowY.toFixed(1)}" text-anchor="end" font-size="8.5" font-weight="600" fill="#334155" style="font-variant-numeric:tabular-nums">${escapeHtml(pesoTxt)}</text>
      <text x="356" y="${rowY.toFixed(1)}" text-anchor="end" font-size="8.2" fill="#64748B" style="font-variant-numeric:tabular-nums">${escapeHtml(valTxt)}</text>
    `);
  });

  const totalFormatted = formatBRL(patrimonioTotal);
  const centerFontSize = totalFormatted.length > 15 ? '7.2' : '8';

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 ${svgHeight}" width="100%" height="${svgHeight}" role="img" aria-label="Gráfico Donut de Alocação por Instituição">
    <circle cx="${cx}" cy="${cy}" r="${radius}" fill="none" stroke="#F1F5F9" stroke-width="16" />
    ${slices.join('\n    ')}
    <text x="${cx}" y="${cy - 5}" text-anchor="middle" font-size="6.8" font-weight="700" fill="#64748B" letter-spacing="0.7">TOTAL</text>
    <text x="${cx}" y="${cy + 8}" text-anchor="middle" font-size="${centerFontSize}" font-weight="700" fill="#0F172A" style="font-variant-numeric:tabular-nums">${escapeHtml(totalFormatted)}</text>
    ${legendRows.join('\n')}
  </svg>`;
}

export function renderBarsVsCdiSvg(instituicoes = [], cdiPct = null) {
  const items = Array.isArray(instituicoes)
    ? [...instituicoes].sort((a, b) => b.retornoConsolidadoPct - a.retornoConsolidadoPct)
    : [];

  if (items.length === 0) {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 156" width="100%" height="156" role="img" aria-label="Sem retorno por instituição">
      <text x="180" y="80" text-anchor="middle" font-size="9" fill="#64748B">Sem dados no mês</text>
    </svg>`;
  }

  const hasCdi = cdiPct !== null && Number.isFinite(Number(cdiPct));
  const cdiNum = hasCdi ? Number(cdiPct) : 0;

  const values = items.map((i) => Number(i.retornoConsolidadoPct) || 0);
  const rawMin = Math.min(0, ...values);
  const rawMax = Math.max(0, hasCdi ? cdiNum : 0, ...values);
  const padMax = rawMax === 0 && rawMin === 0 ? 1 : Math.max(0.15, (rawMax - rawMin) * 0.18);
  const domainMin = rawMin < 0 ? rawMin - Math.abs(rawMin) * 0.25 : 0;
  const domainMax = rawMax + padMax;
  const span = Math.max(0.01, domainMax - domainMin);

  const plotLeft = 72;
  const plotRight = 304;
  const plotWidth = plotRight - plotLeft;
  const topPad = 24;
  const rowHeight = 22;
  const barHeight = 12;
  const plotBottom = topPad + items.length * rowHeight + 4;
  const svgHeight = Math.max(156, plotBottom + 24);

  const toX = (val) => plotLeft + ((val - domainMin) / span) * plotWidth;
  const zeroX = toX(0);
  const cdiX = hasCdi ? toX(cdiNum) : null;

  const barsMarkup = items.map((inst, idx) => {
    const ret = Number(inst.retornoConsolidadoPct) || 0;
    const y = topPad + idx * rowHeight;
    const barY = y + (rowHeight - barHeight) / 2;
    const valX = toX(ret);
    const barStart = Math.min(zeroX, valX);
    const barWidth = Math.max(2, Math.abs(valX - zeroX));

    let barColor = '#D97706';
    if (ret < 0) {
      barColor = '#DC2626';
    } else if (hasCdi && ret >= cdiNum) {
      barColor = '#16A34A';
    }

    const labelX = ret >= 0 ? Math.min(354, valX + 5) : Math.min(354, zeroX + 5);
    const labelTxt = formatPercentPair(ret).short;

    return `
      <text x="66" y="${(y + rowHeight / 2 + 3).toFixed(1)}" text-anchor="end" font-size="9" font-weight="600" fill="#0F172A">${escapeHtml(truncateLabel(inst.instituicao, 10))}</text>
      <rect x="${barStart.toFixed(1)}" y="${barY.toFixed(1)}" width="${barWidth.toFixed(1)}" height="${barHeight}" rx="3" fill="${barColor}" />
      <text x="${labelX.toFixed(1)}" y="${(y + rowHeight / 2 + 3).toFixed(1)}" font-size="8.5" font-weight="600" fill="${barColor}" stroke="#F8FAFC" stroke-width="3.5" stroke-linejoin="round" paint-order="stroke" style="font-variant-numeric:tabular-nums">${escapeHtml(labelTxt)}</text>
    `;
  });

  const cdiLabel = hasCdi ? `CDI ${formatPercentPair(cdiNum).short}` : '';
  const cdiTextX = cdiX !== null ? Math.max(plotLeft + 24, Math.min(plotRight - 24, cdiX)) : 0;
  const cdiLineMarkup =
    cdiX !== null
      ? `<line x1="${cdiX.toFixed(1)}" y1="${topPad - 4}" x2="${cdiX.toFixed(1)}" y2="${plotBottom}" stroke="#0F172A" stroke-width="1.2" stroke-dasharray="3,3" />
         <text x="${cdiTextX.toFixed(1)}" y="13" text-anchor="middle" font-size="8" font-weight="700" fill="#0F172A" style="font-variant-numeric:tabular-nums">${escapeHtml(cdiLabel)}</text>`
      : '';

  const legendY = svgHeight - 7;

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 ${svgHeight}" width="100%" height="${svgHeight}" role="img" aria-label="Gráfico de Barras Horizontais — Retorno por Instituição vs. CDI">
    <line x1="${zeroX.toFixed(1)}" y1="${topPad - 2}" x2="${zeroX.toFixed(1)}" y2="${plotBottom}" stroke="#CBD5E1" stroke-width="1" />
    ${cdiLineMarkup}
    ${barsMarkup.join('\n')}
    <circle cx="76" cy="${legendY - 3}" r="3" fill="#16A34A" />
    <text x="83" y="${legendY}" font-size="7.5" fill="#475569">&gt;= CDI</text>
    <circle cx="136" cy="${legendY - 3}" r="3" fill="#D97706" />
    <text x="143" y="${legendY}" font-size="7.5" fill="#475569">&lt; CDI</text>
    <circle cx="192" cy="${legendY - 3}" r="3" fill="#DC2626" />
    <text x="199" y="${legendY}" font-size="7.5" fill="#475569">Negativo</text>
  </svg>`;
}

export function renderExecutiveReportHtml({
  clientName = 'Carteira Principal',
  year = 2026,
  month = 1,
  generatedDate = '',
  resumoMes,
  resumoAno,
  alertasConcentracao = [],
  limiteConcentracaoPct = 35,
  aliquotaIrPct = 15
} = {}) {
  const mesLabel = MONTH_FULL[(Number(month) || 1) - 1] || 'Janeiro';
  const competencia = `${mesLabel} de ${year}`;
  const bench = resumoMes?.benchmarks || {};
  const hasItems = (resumoMes?.itens?.length || 0) > 0;

  const pctMes = formatPercentPair(resumoMes?.retornoConsolidadoPct ?? 0);
  const cdiLabel =
    bench.cdiPct !== null && bench.cdiPct !== undefined
      ? formatPercentPair(bench.cdiPct).short
      : '—';
  const ipcaLabel =
    bench.ipcaPct !== null && bench.ipcaPct !== undefined
      ? formatPercentPair(bench.ipcaPct).short
      : '—';

  const alphaPp = hasItems ? formatSignedPp(bench.alphaCdiPct) : '—';
  const alphaBps = hasItems ? formatSignedBps(bench.alphaCdiBps) : '—';
  const alphaLine = hasItems && bench.alphaCdiPct !== null ? `Alpha: ${alphaPp} (${alphaBps})` : 'Alpha: —';
  const pctCdiTxt = hasItems && bench.pctCdi !== null ? `${formatPctCdi(bench.pctCdi)} CDI` : '—';
  const realMesTxt = hasItems ? formatPercentPair(bench.retornoRealPct ?? 0).short : '0,00%';

  const movVal = resumoMes?.movimentacaoLiquidaTotal ?? 0;
  const movPrefix = movVal > 0 ? '+' : '';
  const movTxt = `Mov. líquida: ${movPrefix}${formatBRL(movVal)}`;

  const numBancos = resumoMes?.instituicoes?.length || 0;
  const numFundos = resumoMes?.itens?.length || 0;
  const coberturaTxt = `${numBancos} ${numBancos === 1 ? 'banco' : 'bancos'} · ${numFundos} ${numFundos === 1 ? 'fundo' : 'fundos'}`;

  const donutSvg = renderDonutSvg(resumoMes?.instituicoes || [], resumoMes?.patrimonioTotal || 0);
  const barsSvg = renderBarsVsCdiSvg(resumoMes?.instituicoes || [], bench.cdiPct);

  const alertBankSet = new Set((alertasConcentracao || []).map((a) => a.instituicao));
  const alertBannerHtml =
    alertasConcentracao && alertasConcentracao.length > 0
      ? `<div class="rpt-alert">
          <strong>Alerta de Concentração (&gt;${escapeHtml(String(limiteConcentracaoPct))}%):</strong>
          ${alertasConcentracao
            .map(
              (a) =>
                `${escapeHtml(a.instituicao)} com ${escapeHtml(formatPercentPair(a.pesoCarteiraPct).short)} (+${escapeHtml(formatPercentPair(a.excessoPct).short)} acima do limite)`
            )
            .join(' · ')}
        </div>`
      : '';

  const instRowsHtml =
    (resumoMes?.instituicoes || []).length === 0
      ? `<tr><td colspan="7" class="rpt-empty">Nenhuma instituição consolidada neste mês.</td></tr>`
      : resumoMes.instituicoes
          .map((inst) => {
            const p = formatPercentPair(inst.retornoConsolidadoPct);
            const peso = formatPercentPair(inst.pesoCarteiraPct).short;
            const isAlert = alertBankSet.has(inst.instituicao);
            const badge = isAlert
              ? ` <span class="rpt-badge-warn">&gt;${escapeHtml(String(limiteConcentracaoPct))}%</span>`
              : '';
            return `<tr>
              <td><strong>${escapeHtml(inst.instituicao)}</strong>${badge}</td>
              <td class="rpt-num">${inst.quantidadeFundos}</td>
              <td class="rpt-num">${escapeHtml(formatBRL(inst.patrimonioTotal))}</td>
              <td class="rpt-num ${isAlert ? 'rpt-warn-txt' : ''}">${escapeHtml(peso)}</td>
              <td class="rpt-num ${signToneClass(inst.retornoConsolidadoPct)}">${escapeHtml(p.short)} <span class="rpt-muted">(${escapeHtml(p.exact)})</span></td>
              <td class="rpt-num ${signToneClass(inst.contribuicaoPct)}">${escapeHtml(formatSignedPp(inst.contribuicaoPct))}</td>
              <td class="rpt-num">${escapeHtml(formatPctCdi(inst.pctCdi))}</td>
            </tr>`;
          })
          .join('');

  const instTotalFootHtml = hasItems
    ? `<tfoot>
        <tr>
          <td>Total Consolidado</td>
          <td class="rpt-num">${numFundos}</td>
          <td class="rpt-num">${escapeHtml(formatBRL(resumoMes.patrimonioTotal))}</td>
          <td class="rpt-num">100,00%</td>
          <td class="rpt-num ${signToneClass(resumoMes.retornoConsolidadoPct)}">${escapeHtml(pctMes.short)} <span class="rpt-muted">(${escapeHtml(pctMes.exact)})</span></td>
          <td class="rpt-num ${signToneClass(resumoMes.retornoConsolidadoPct)}">${escapeHtml(formatSignedPp(resumoMes.retornoConsolidadoPct))}</td>
          <td class="rpt-num">${escapeHtml(formatPctCdi(bench.pctCdi))}</td>
        </tr>
      </tfoot>`
    : '';

  const entryRowsHtml = !hasItems
    ? `<tr><td colspan="7" class="rpt-empty">Nenhum lançamento registrado neste mês.</td></tr>`
    : resumoMes.itens
        .map((item) => {
          const rPair = formatPercentPair(item.retornoPct);
          const metaParts = [item.classe];
          if (item.tributacao && item.tributacao !== 'Tributado') metaParts.push(item.tributacao);
          if (item.regimeIrPrevidencia) metaParts.push(`IR ${item.regimeIrPrevidencia}`);
          if (item.taxaAdminPct !== null) metaParts.push(`Tx ${formatPercentPair(item.taxaAdminPct).short}`);
          if (item.liquidez) metaParts.push(item.liquidez);

          const grossUpSub =
            item.grossUpPct !== null
              ? `<span class="rpt-sub-num">Eq. Trib. ${escapeHtml(formatPercentPair(item.grossUpPct).short)}</span>`
              : '';

          return `<tr>
            <td class="rpt-bank-cell">${escapeHtml(item.instituicao)}</td>
            <td class="rpt-fund-cell">
              <div class="rpt-fund-name">${escapeHtml(item.fundo)}</div>
              <div class="rpt-fund-meta">${escapeHtml(metaParts.join(' · '))}</div>
            </td>
            <td class="rpt-num">${escapeHtml(formatBRL(item.valor))}</td>
            <td class="rpt-num">${escapeHtml(formatPercentPair(item.pesoCarteiraPct).short)}</td>
            <td class="rpt-num ${signToneClass(item.retornoPct)}">${escapeHtml(rPair.short)}${grossUpSub}</td>
            <td class="rpt-num ${signToneClass(item.contribuicaoPct)}">${escapeHtml(formatSignedPp(item.contribuicaoPct))}<span class="rpt-sub-num">${escapeHtml(formatSignedBps(item.contribuicaoBps))}</span></td>
            <td class="rpt-num">${escapeHtml(formatPctCdi(item.pctCdi))}</td>
          </tr>`;
        })
        .join('');

  const entryFootHtml = hasItems
    ? `<tfoot>
        <tr>
          <td colspan="2">Total da Carteira (${numFundos} ${numFundos === 1 ? 'ativo' : 'ativos'})</td>
          <td class="rpt-num">${escapeHtml(formatBRL(resumoMes.patrimonioTotal))}</td>
          <td class="rpt-num">100,00%</td>
          <td class="rpt-num ${signToneClass(resumoMes.retornoConsolidadoPct)}">${escapeHtml(pctMes.short)}</td>
          <td class="rpt-num ${signToneClass(resumoMes.retornoConsolidadoPct)}">${escapeHtml(formatSignedPp(resumoMes.retornoConsolidadoPct))}</td>
          <td class="rpt-num">${escapeHtml(formatPctCdi(bench.pctCdi))}</td>
        </tr>
      </tfoot>`
    : '';

  const classesList = resumoMes?.classes || [];
  const classRowsHtml =
    classesList.length === 0
      ? `<tr><td colspan="7" class="rpt-empty">Nenhuma classe consolidada.</td></tr>`
      : classesList
          .map((cls) => {
            const cPct = formatPercentPair(cls.retornoConsolidadoPct);
            return `<tr>
              <td><strong>${escapeHtml(cls.classe)}</strong></td>
              <td class="rpt-num">${cls.quantidadeFundos}</td>
              <td class="rpt-num">${escapeHtml(formatBRL(cls.patrimonioTotal))}</td>
              <td class="rpt-num">${escapeHtml(formatPercentPair(cls.pesoCarteiraPct).short)}</td>
              <td class="rpt-num ${signToneClass(cls.retornoConsolidadoPct)}">${escapeHtml(cPct.short)} <span class="rpt-muted">(${escapeHtml(cPct.exact)})</span></td>
              <td class="rpt-num ${signToneClass(cls.contribuicaoPct)}">${escapeHtml(formatSignedPp(cls.contribuicaoPct))}</td>
              <td class="rpt-num">${escapeHtml(formatPctCdi(cls.pctCdi))}</td>
            </tr>`;
          })
          .join('');

  // Omite linha repetida "Total por Classe" quando há <= 1 classe cadastrada
  const classFootHtml =
    classesList.length > 1
      ? `<tfoot>
          <tr>
            <td>Total por Classe</td>
            <td class="rpt-num">${numFundos}</td>
            <td class="rpt-num">${escapeHtml(formatBRL(resumoMes.patrimonioTotal))}</td>
            <td class="rpt-num">100,00%</td>
            <td class="rpt-num ${signToneClass(resumoMes.retornoConsolidadoPct)}">${escapeHtml(pctMes.short)} <span class="rpt-muted">(${escapeHtml(pctMes.exact)})</span></td>
            <td class="rpt-num ${signToneClass(resumoMes.retornoConsolidadoPct)}">${escapeHtml(formatSignedPp(resumoMes.retornoConsolidadoPct))}</td>
            <td class="rpt-num">${escapeHtml(formatPctCdi(bench.pctCdi))}</td>
          </tr>
        </tfoot>`
      : '';

  const activeAnnualMonths = (resumoAno?.meses || []).filter((m) => m.temLancamentos);
  const annualPctPair = formatPercentPair(resumoAno?.rendimentoAnualCompostoPct ?? 0);
  const annualBench = resumoAno?.benchmarks || {};
  const annualPctCdiTxt =
    annualBench.pctCdiAnual !== null && annualBench.pctCdiAnual !== undefined
      ? `${formatPctCdi(annualBench.pctCdiAnual)} CDI`
      : '—';
  const annualRealTxt =
    activeAnnualMonths.length > 0
      ? formatPercentPair(annualBench.retornoRealAnualPct ?? 0).short
      : '0,00%';

  const annualRowsHtml =
    activeAnnualMonths.length === 0
      ? `<tr><td colspan="6" class="rpt-empty">Nenhum mês com lançamentos no ano de ${escapeHtml(String(year))}.</td></tr>`
      : activeAnnualMonths
          .map((row) => {
            const rp = formatPercentPair(row.retornoConsolidadoPct);
            return `<tr data-annual-active-row="${row.mes}">
              <td><strong>${escapeHtml(MONTH_FULL[row.mes - 1])}</strong></td>
              <td class="rpt-num">${escapeHtml(formatBRL(row.patrimonioTotal))}</td>
              <td class="rpt-num ${signToneClass(row.retornoConsolidadoPct)}">${escapeHtml(rp.short)} <span class="rpt-muted">(${escapeHtml(rp.exact)})</span></td>
              <td class="rpt-num">${row.cdiPct !== null ? escapeHtml(formatPercentPair(row.cdiPct).short) : '—'}</td>
              <td class="rpt-num">${escapeHtml(formatPctCdi(row.pctCdi))}</td>
              <td class="rpt-num ${signToneClass(row.retornoRealPct)}">${escapeHtml(formatPercentPair(row.retornoRealPct).short)}</td>
            </tr>`;
          })
          .join('');

  const annualCountNote = `${activeAnnualMonths.length} de 12 meses com lançamentos no ano de ${year}`;

  return `
    <div class="rpt-page rpt-page-1">
      <header class="rpt-header">
        <div class="rpt-header-left">
          <div class="rpt-eyebrow">RELATÓRIO EXECUTIVO DE CARTEIRA</div>
          <h1 class="rpt-client">${escapeHtml(clientName)}</h1>
        </div>
        <div class="rpt-header-right">
          <div class="rpt-period">${escapeHtml(competencia)}</div>
          <div class="rpt-issued">Emissão: ${escapeHtml(generatedDate)}</div>
          <div class="rpt-bench-pill">CDI ${escapeHtml(cdiLabel)} · IPCA ${escapeHtml(ipcaLabel)}</div>
        </div>
      </header>

      <section class="rpt-kpi-grid">
        <div class="rpt-kpi-card">
          <div class="rpt-kpi-label">Patrimônio Total</div>
          <div class="rpt-kpi-value rpt-num-left">${escapeHtml(formatBRL(resumoMes?.patrimonioTotal ?? 0))}</div>
          <div class="rpt-kpi-sub">${escapeHtml(movTxt)}</div>
        </div>
        <div class="rpt-kpi-card">
          <div class="rpt-kpi-label">Retorno Ponderado</div>
          <div class="rpt-kpi-value rpt-num-left ${signToneClass(resumoMes?.retornoConsolidadoPct ?? 0)}">${escapeHtml(pctMes.short)}</div>
          <div class="rpt-kpi-sub">${escapeHtml(pctMes.exact)} exato</div>
        </div>
        <div class="rpt-kpi-card">
          <div class="rpt-kpi-label">vs. CDI do Mês</div>
          <div class="rpt-kpi-value rpt-num-left ${hasItems && bench.pctCdi !== null ? signToneClass(bench.pctCdi - 100) : ''}">${escapeHtml(pctCdiTxt)}</div>
          <div class="rpt-kpi-sub ${hasItems && bench.alphaCdiPct !== null ? signToneClass(bench.alphaCdiPct) : ''}">${escapeHtml(alphaLine)}</div>
        </div>
        <div class="rpt-kpi-card">
          <div class="rpt-kpi-label">Retorno Real (IPCA)</div>
          <div class="rpt-kpi-value rpt-num-left ${hasItems ? signToneClass(bench.retornoRealPct ?? 0) : ''}">${escapeHtml(realMesTxt)}</div>
          <div class="rpt-kpi-sub">${escapeHtml(coberturaTxt)}</div>
        </div>
      </section>

      <section class="rpt-charts-grid">
        <div class="rpt-chart-card">
          <div class="rpt-card-title">Alocação por Instituição</div>
          <div class="rpt-chart-wrap">${donutSvg}</div>
        </div>
        <div class="rpt-chart-card">
          <div class="rpt-card-title">Retorno por Instituição vs. CDI</div>
          <div class="rpt-chart-wrap">${barsSvg}</div>
        </div>
      </section>

      <section class="rpt-section">
        <div class="rpt-section-header">
          <h2>Consolidado por Instituição (Banco)</h2>
          <span class="rpt-section-meta">${escapeHtml(coberturaTxt)}</span>
        </div>
        ${alertBannerHtml}
        <table class="rpt-table">
          <thead>
            <tr>
              <th>Instituição</th>
              <th class="rpt-num">Fundos</th>
              <th class="rpt-num">Patrimônio (R$)</th>
              <th class="rpt-num">Peso (%)</th>
              <th class="rpt-num">Retorno (%)</th>
              <th class="rpt-num">Contrib.</th>
              <th class="rpt-num">% CDI</th>
            </tr>
          </thead>
          <tbody>${instRowsHtml}</tbody>
          ${instTotalFootHtml}
        </table>
      </section>

      <footer class="rpt-page-foot">
        <span>${escapeHtml(clientName)} · ${escapeHtml(competencia)}</span>
        <span class="rpt-num">Página 1 de 2</span>
      </footer>
    </div>

    <div class="rpt-page rpt-page-2">
      <div class="rpt-running-header">
        <span>RELATÓRIO EXECUTIVO · ${escapeHtml(clientName)}</span>
        <span>${escapeHtml(competencia)} · IR Gross-Up ${escapeHtml(formatPercentPair(aliquotaIrPct).short)}</span>
      </div>

      <section class="rpt-section">
        <div class="rpt-section-header">
          <h2>Lançamentos do Mês</h2>
          <span class="rpt-section-meta">${numFundos} ${numFundos === 1 ? 'ativo' : 'ativos'}</span>
        </div>
        <table class="rpt-table rpt-table-entries">
          <colgroup>
            <col style="width:11%" />
            <col style="width:32%" />
            <col style="width:16%" />
            <col style="width:8%" />
            <col style="width:13%" />
            <col style="width:12%" />
            <col style="width:8%" />
          </colgroup>
          <thead>
            <tr>
              <th>Instituição</th>
              <th>Fundo / Ativo</th>
              <th class="rpt-num">Valor (R$)</th>
              <th class="rpt-num">Peso</th>
              <th class="rpt-num">Retorno</th>
              <th class="rpt-num">Contrib.</th>
              <th class="rpt-num">% CDI</th>
            </tr>
          </thead>
          <tbody>${entryRowsHtml}</tbody>
          ${entryFootHtml}
        </table>
      </section>

      <section class="rpt-section">
        <div class="rpt-section-header">
          <h2>Consolidado por Classe de Ativo</h2>
          <span class="rpt-section-meta">${classesList.length} ${classesList.length === 1 ? 'classe' : 'classes'}</span>
        </div>
        <table class="rpt-table">
          <thead>
            <tr>
              <th>Classe</th>
              <th class="rpt-num">Ativos</th>
              <th class="rpt-num">Patrimônio (R$)</th>
              <th class="rpt-num">Peso (%)</th>
              <th class="rpt-num">Retorno (%)</th>
              <th class="rpt-num">Contrib.</th>
              <th class="rpt-num">% CDI</th>
            </tr>
          </thead>
          <tbody>${classRowsHtml}</tbody>
          ${classFootHtml}
        </table>
      </section>

      <section class="rpt-section">
        <div class="rpt-section-header">
          <h2>Histórico Anual — ${escapeHtml(String(year))}</h2>
          <span class="rpt-section-meta">${escapeHtml(annualCountNote)}</span>
        </div>
        <div class="rpt-annual-kpis">
          <div class="rpt-mini-kpi">
            <span class="rpt-kpi-label">Retorno Anual Composto</span>
            <strong class="rpt-mini-val ${signToneClass(resumoAno?.rendimentoAnualCompostoPct ?? 0)}">${escapeHtml(annualPctPair.short)} <span class="rpt-muted">(${escapeHtml(annualPctPair.exact)})</span></strong>
          </div>
          <div class="rpt-mini-kpi">
            <span class="rpt-kpi-label">vs. CDI Anual</span>
            <strong class="rpt-mini-val ${annualBench.pctCdiAnual !== null && annualBench.pctCdiAnual !== undefined ? signToneClass(annualBench.pctCdiAnual - 100) : ''}">${escapeHtml(annualPctCdiTxt)}</strong>
          </div>
          <div class="rpt-mini-kpi">
            <span class="rpt-kpi-label">Retorno Real Anual (IPCA)</span>
            <strong class="rpt-mini-val ${activeAnnualMonths.length > 0 ? signToneClass(annualBench.retornoRealAnualPct ?? 0) : ''}">${escapeHtml(annualRealTxt)}</strong>
          </div>
        </div>
        <table class="rpt-table">
          <thead>
            <tr>
              <th>Mês</th>
              <th class="rpt-num">Patrimônio Total (R$)</th>
              <th class="rpt-num">Retorno Consolidado (%)</th>
              <th class="rpt-num">CDI (%)</th>
              <th class="rpt-num">% CDI</th>
              <th class="rpt-num">Retorno Real</th>
            </tr>
          </thead>
          <tbody>${annualRowsHtml}</tbody>
          <tfoot>
            <tr class="rpt-annual-note-row">
              <td colspan="6">${escapeHtml(annualCountNote)}</td>
            </tr>
          </tfoot>
        </table>
      </section>

      <footer class="rpt-editorial-footer">
        <div class="rpt-methodology">
          <strong>Nota metodológica:</strong> retorno consolidado ponderado pelo valor de mercado de cada ativo em aritmética determinística de centavos; atribuição de retorno por produto peso × retorno; retorno anual composto geometricamente apenas sobre meses com lançamentos; retorno real apurado pela equação de Fisher ((1 + r) / (1 + IPCA) − 1); benchmarks CDI/IPCA informados pelo usuário.
        </div>
        <div class="rpt-page-foot rpt-page-foot-inline">
          <span>${escapeHtml(clientName)} · ${escapeHtml(competencia)}</span>
          <span class="rpt-num">Página 2 de 2</span>
        </div>
      </footer>
    </div>
  `;
}
