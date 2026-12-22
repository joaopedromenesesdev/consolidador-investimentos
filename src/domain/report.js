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

function formatIsoDateBR(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso ?? '').trim());
  if (!m) return String(iso ?? '').trim();
  return `${m[3]}/${m[2]}/${m[1]}`;
}

function signToneClass(value) {
  if (value > 0) return 'rpt-pos';
  if (value < 0) return 'rpt-neg';
  return '';
}

export function renderTaxPieSvg(
  tributacaoResumo = {},
  { theme = 'light', size = 64 } = {}
) {
  const isentoPct = Math.max(0, Math.min(100, Number(tributacaoResumo?.isentoPct) || 0));
  const tributavelPct = Math.max(0, Math.min(100, Number(tributacaoResumo?.tributavelPct) || 0));
  const totalPct = isentoPct + tributavelPct;

  const isDark = theme === 'dark';
  const exemptColor = isDark ? '#4ADE80' : '#16A34A';
  const taxableColor = isDark ? '#3F3F46' : '#334155';
  const emptyColor = isDark ? '#1F1F1F' : '#E2E8F0';
  const strokeColor = isDark ? '#0A0A0A' : '#F8FAFC';

  const cx = 50;
  const cy = 50;
  const r = 46;

  const isentoTxt = formatPercentPair(isentoPct).short;
  const tribTxt = formatPercentPair(tributavelPct).short;
  const ariaLabel = `Gráfico de pizza: Isento de Imposto ${isentoTxt} vs. Sujeito a Imposto ${tribTxt}`;

  let body = '';
  if (totalPct <= 0) {
    body = `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${emptyColor}" />`;
  } else if (isentoPct >= 99.9999) {
    body = `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${exemptColor}" />`;
  } else if (tributavelPct >= 99.9999) {
    body = `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${taxableColor}" />`;
  } else {
    const startAngle = -Math.PI / 2;
    const splitAngle = startAngle + (isentoPct / 100) * 2 * Math.PI;
    const x1 = cx + r * Math.cos(startAngle);
    const y1 = cy + r * Math.sin(startAngle);
    const x2 = cx + r * Math.cos(splitAngle);
    const y2 = cy + r * Math.sin(splitAngle);

    const isentoLargeArc = isentoPct > 50 ? 1 : 0;
    const tribLargeArc = tributavelPct > 50 ? 1 : 0;

    const exemptPath = `M ${cx} ${cy} L ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r} ${r} 0 ${isentoLargeArc} 1 ${x2.toFixed(2)} ${y2.toFixed(2)} Z`;
    const taxablePath = `M ${cx} ${cy} L ${x2.toFixed(2)} ${y2.toFixed(2)} A ${r} ${r} 0 ${tribLargeArc} 1 ${x1.toFixed(2)} ${y1.toFixed(2)} Z`;

    body = `
    <path d="${exemptPath}" fill="${exemptColor}" stroke="${strokeColor}" stroke-width="1.4" stroke-linejoin="round" />
    <path d="${taxablePath}" fill="${taxableColor}" stroke="${strokeColor}" stroke-width="1.4" stroke-linejoin="round" />`;
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="${size}" height="${size}" role="img" aria-label="${escapeHtml(ariaLabel)}">${body}
  </svg>`;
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

  const numBancos = resumoMes?.instituicoes?.length || 0;
  const numFundos = resumoMes?.itens?.length || 0;
  const coberturaTxt = `${numBancos} ${numBancos === 1 ? 'banco' : 'bancos'} · ${numFundos} ${numFundos === 1 ? 'fundo' : 'fundos'}`;

  const tax = resumoMes?.tributacaoResumo || {
    patrimonioIsento: 0,
    isentoPct: 0,
    quantidadeIsentos: 0,
    patrimonioTributavel: 0,
    tributavelPct: 0,
    quantidadeTributaveis: 0
  };
  const taxIsentoPctTxt = formatPercentPair(tax.isentoPct).short;
  const taxTribPctTxt = formatPercentPair(tax.tributavelPct).short;
  const taxIsentoCountTxt = `${tax.quantidadeIsentos} ${tax.quantidadeIsentos === 1 ? 'ativo' : 'ativos'}`;
  const taxTribCountTxt = `${tax.quantidadeTributaveis} ${tax.quantidadeTributaveis === 1 ? 'ativo' : 'ativos'}`;
  const taxPieSvg = renderTaxPieSvg(tax, { theme: 'light', size: 54 });

  const donutSvg = renderDonutSvg(resumoMes?.instituicoes || [], resumoMes?.patrimonioTotal || 0);
  const barsSvg = renderBarsVsCdiSvg(resumoMes?.instituicoes || [], bench.cdiPct);

  const instRowsHtml =
    (resumoMes?.instituicoes || []).length === 0
      ? `<tr><td colspan="7" class="rpt-empty">Nenhuma instituição consolidada neste mês.</td></tr>`
      : resumoMes.instituicoes
          .map((inst) => {
            const p = formatPercentPair(inst.retornoConsolidadoPct);
            const peso = formatPercentPair(inst.pesoCarteiraPct).short;
            return `<tr>
              <td><strong>${escapeHtml(inst.instituicao)}</strong></td>
              <td class="rpt-num">${inst.quantidadeFundos}</td>
              <td class="rpt-num">${escapeHtml(formatBRL(inst.patrimonioTotal))}</td>
              <td class="rpt-num">${escapeHtml(peso)}</td>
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
          if (item.tipoAtivo && item.tipoAtivo.toLowerCase() !== String(item.classe || '').toLowerCase()) {
            metaParts.push(item.tipoAtivo);
          }
          if (item.tributacao && item.tributacao !== 'Tributado') metaParts.push(item.tributacao);
          if (item.dataVencimento) {
            const dm = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(item.dataVencimento).trim());
            const formattedVenc = dm ? `${dm[3]}/${dm[2]}/${dm[1]}` : String(item.dataVencimento).trim();
            metaParts.push(`Venc. ${formattedVenc}`);
          }
          if (item.taxaAdminPct !== null && item.taxaAdminPct !== undefined && Number.isFinite(Number(item.taxaAdminPct)) && Number(item.taxaAdminPct) > 0) {
            metaParts.push(`Tx Adm ${formatPercentPair(Number(item.taxaAdminPct)).short} a.a.`);
          }
          if (item.dataVencimento) metaParts.push(`Venc. ${formatIsoDateBR(item.dataVencimento)}`);
          if (item.taxaAdminPct !== null && Number.isFinite(item.taxaAdminPct) && item.taxaAdminPct > 0) {
            metaParts.push(`Tx Adm ${formatPercentPair(item.taxaAdminPct).short} a.a.`);
          }
          if (item.dataVencimento) metaParts.push(`Venc. ${formatIsoDateBR(item.dataVencimento)}`);
          if (item.taxaAdminPct !== null && Number.isFinite(Number(item.taxaAdminPct)) && Number(item.taxaAdminPct) > 0) {
            metaParts.push(`Tx Adm ${formatPercentPair(Number(item.taxaAdminPct)).short} a.a.`);
          }
          if (item.dataVencimento) metaParts.push(`Venc. ${formatIsoDateBR(item.dataVencimento)}`);
          if (item.taxaAdminPct !== null && item.taxaAdminPct !== undefined && Number.isFinite(Number(item.taxaAdminPct)) && Number(item.taxaAdminPct) > 0) {
            metaParts.push(`Tx Adm ${formatPercentPair(Number(item.taxaAdminPct)).short} a.a.`);
          }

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
          <div class="rpt-kpi-sub">${escapeHtml(coberturaTxt)}</div>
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

      <section class="rpt-tax-card">
        <div class="rpt-tax-pie">${taxPieSvg}</div>
        <div class="rpt-tax-info">
          <div class="rpt-card-title rpt-tax-title">Composição Tributária do Patrimônio</div>
          <div class="rpt-tax-metrics">
            <span class="rpt-tax-item">
              <span class="rpt-tax-dot rpt-tax-dot-exempt"></span>
              <span>Isento de Imposto:</span>
              <strong class="rpt-pos">${escapeHtml(taxIsentoPctTxt)}</strong>
              <span class="rpt-muted">(${escapeHtml(formatBRL(tax.patrimonioIsento))} · ${escapeHtml(taxIsentoCountTxt)})</span>
            </span>
            <span class="rpt-tax-item">
              <span class="rpt-tax-dot rpt-tax-dot-taxable"></span>
              <span>Sujeito a Imposto:</span>
              <strong>${escapeHtml(taxTribPctTxt)}</strong>
              <span class="rpt-muted">(${escapeHtml(formatBRL(tax.patrimonioTributavel))} · ${escapeHtml(taxTribCountTxt)})</span>
            </span>
          </div>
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
        <table class="rpt-table">
          <thead>
            <tr>
              <th>Instituição</th>
              <th class="rpt-num">Ativos</th>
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

export const DASHBOARD_PALETTE = Object.freeze([
  '#3478F6',
  '#22A872',
  '#E09B3D',
  '#8C6DF0',
  '#DF665A',
  '#5C7C8E',
  '#C47B65',
  '#6B8EA3'
]);

export function formatCompactBRL(value) {
  const num = Number.isFinite(Number(value)) ? Number(value) : 0;
  const abs = Math.abs(num);
  const sign = num < 0 ? '-' : '';
  if (abs >= 1_000_000_000) {
    return `${sign}R$ ${pct2Formatter.format(abs / 1_000_000_000)}B`;
  }
  if (abs >= 1_000_000) {
    return `${sign}R$ ${pct2Formatter.format(abs / 1_000_000)}M`;
  }
  if (abs >= 1_000) {
    return `${sign}R$ ${pct2Formatter.format(abs / 1_000)}K`;
  }
  return formatBRL(num);
}

export function renderDashboardDonutSvg(items = [], patrimonioTotal = 0, palette = DASHBOARD_PALETTE) {
  const list = Array.isArray(items) ? items : [];
  const cx = 60;
  const cy = 60;
  const r = 46;
  const circumference = 2 * Math.PI * r;
  const centerValue = formatCompactBRL(patrimonioTotal);

  if (list.length === 0 || patrimonioTotal <= 0) {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" role="img" aria-label="Sem dados de alocação">
      <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="#1F1F1C" stroke-width="14" />
      <text x="${cx}" y="${cy - 4}" text-anchor="middle" font-size="9.5" fill="#A8A69E" font-family="Inter, sans-serif">Total</text>
      <text x="${cx}" y="${cy + 11}" text-anchor="middle" font-size="11" font-weight="600" fill="#F5F4F0" font-family="JetBrains Mono, monospace">R$ 0</text>
    </svg>`;
  }

  let offset = 0;
  const arcs = [];
  list.forEach((item, idx) => {
    const color = item.color || palette[idx % palette.length];
    const ratio = Math.max(0, Math.min(1, (Number(item.pesoCarteiraPct) || 0) / 100));
    const sliceLen = ratio * circumference;
    if (list.length === 1) {
      arcs.push(
        `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${color}" stroke-width="14" />`
      );
    } else if (sliceLen > 0) {
      const gap = 1.6;
      const dash = Math.max(0.6, sliceLen - gap);
      arcs.push(
        `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${color}" stroke-width="14" stroke-dasharray="${dash.toFixed(2)} ${(circumference - dash).toFixed(2)}" stroke-dashoffset="${(-offset).toFixed(2)}" transform="rotate(-90 ${cx} ${cy})" />`
      );
      offset += sliceLen;
    }
  });

  const valueFontSize = centerValue.length > 9 ? '10' : '11.5';

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" role="img" aria-label="Gráfico Donut de Alocação">
    <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="#1F1F1C" stroke-width="14" />
    ${arcs.join('\n    ')}
    <text x="${cx}" y="${cy - 5}" text-anchor="middle" font-size="9.5" fill="#A8A69E" font-family="Inter, sans-serif">Total</text>
    <text x="${cx}" y="${cy + 11}" text-anchor="middle" font-size="${valueFontSize}" font-weight="600" fill="#F5F4F0" font-family="JetBrains Mono, monospace" style="font-variant-numeric:tabular-nums">${escapeHtml(centerValue)}</text>
  </svg>`;
}

export function renderTaxSegmentedBarSvg(tributacaoResumo = {}) {
  const isentoPct = Math.max(0, Math.min(100, Number(tributacaoResumo?.isentoPct) || 0));
  const tribPct = Math.max(0, Math.min(100, Number(tributacaoResumo?.tributavelPct) || 0));
  const total = isentoPct + tribPct;
  const aria = `Barra de eficiência tributária: Isento ${formatPercentPair(isentoPct).short}, Tributável ${formatPercentPair(tribPct).short}`;

  if (total <= 0) {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 10" preserveAspectRatio="none" role="img" aria-label="${escapeHtml(aria)}">
      <rect x="0" y="0" width="240" height="10" rx="5" fill="#1F1F1C" />
    </svg>`;
  }

  const wExempt = (isentoPct / 100) * 240;
  const wTax = Math.max(0, 240 - wExempt);

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 10" preserveAspectRatio="none" role="img" aria-label="${escapeHtml(aria)}">
    <rect x="0" y="0" width="240" height="10" rx="5" fill="#1F1F1C" />
    ${wExempt > 0 ? `<rect x="0" y="0" width="${wExempt.toFixed(2)}" height="10" fill="#22A872" />` : ''}
    ${wTax > 0 ? `<rect x="${wExempt.toFixed(2)}" y="0" width="${wTax.toFixed(2)}" height="10" fill="#3478F6" />` : ''}
  </svg>`;
}

const MONTH_ABBR_SHORT = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];

export function renderAnnualCurveSvg(anual = {}, selectedMonth = 1, { mode = 'desktop' } = {}) {
  const meses = Array.isArray(anual?.meses) ? anual.meses : [];
  const active = meses.filter((m) => m.temLancamentos);

  const layout =
    mode === 'mobile'
      ? {
          vbW: 400,
          vbH: 176,
          left: 18,
          right: 382,
          top: 18,
          bottom: 138,
          labelY: 162,
          fontSize: 12.5,
          dotSelR: 5,
          dotR: 3.6,
          lastCdiR: 3.8,
          lastPortR: 4.8,
          strokePort: 2.5,
          strokeCdi: 1.8
        }
      : mode === 'tablet'
        ? {
            vbW: 700,
            vbH: 172,
            left: 22,
            right: 678,
            top: 16,
            bottom: 136,
            labelY: 160,
            fontSize: 12.5,
            dotSelR: 4.8,
            dotR: 3.4,
            lastCdiR: 3.5,
            lastPortR: 4.5,
            strokePort: 2.35,
            strokeCdi: 1.7
          }
        : {
            vbW: 1000,
            vbH: 160,
            left: 26,
            right: 974,
            top: 16,
            bottom: 128,
            labelY: 150,
            fontSize: 11,
            dotSelR: 4.5,
            dotR: 3,
            lastCdiR: 3.2,
            lastPortR: 4.2,
            strokePort: 2.25,
            strokeCdi: 1.6
          };

  const { vbW, vbH, left, right, top, bottom, labelY, fontSize } = layout;

  if (active.length === 0) {
    const midY = Math.round((top + bottom) / 2);
    const emptyText =
      mode === 'mobile'
        ? `<text x="${vbW / 2}" y="${midY - 6}" text-anchor="middle" font-size="12.5" fill="#A8A69E" font-family="Inter, sans-serif">
            <tspan x="${vbW / 2}" dy="0">Adicione lançamentos ou carregue a demo</tspan>
            <tspan x="${vbW / 2}" dy="18">para visualizar a curva acumulada.</tspan>
          </text>`
        : `<text x="${vbW / 2}" y="${midY + 4}" text-anchor="middle" font-size="12" fill="#A8A69E" font-family="Inter, sans-serif">Adicione lançamentos ou carregue a carteira demo para visualizar a curva acumulada.</text>`;

    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${vbW} ${vbH}" role="img" aria-label="Sem dados anuais">
      <line x1="${left}" y1="${bottom}" x2="${right}" y2="${bottom}" stroke="#2A2A27" stroke-width="1" />
      <line x1="${left}" y1="${Math.round(top + (bottom - top) * 0.5)}" x2="${right}" y2="${Math.round(top + (bottom - top) * 0.5)}" stroke="#2A2A27" stroke-width="1" />
      <line x1="${left}" y1="${top}" x2="${right}" y2="${top}" stroke="#2A2A27" stroke-width="1" />
      ${emptyText}
    </svg>`;
  }

  let accPort = 1;
  let accCdi = 1;
  const points = [];
  for (const row of meses) {
    if (row.temLancamentos) {
      accPort *= 1 + (Number(row.retornoConsolidadoPct) || 0) / 100;
      if (row.cdiPct !== null && Number.isFinite(Number(row.cdiPct))) {
        accCdi *= 1 + Number(row.cdiPct) / 100;
      }
      points.push({
        mes: row.mes,
        portPct: (accPort - 1) * 100,
        cdiPct: (accCdi - 1) * 100
      });
    }
  }

  const allVals = [0, ...points.flatMap((p) => [p.portPct, p.cdiPct])];
  const minVal = Math.min(...allVals);
  const maxVal = Math.max(...allVals);
  const span = Math.max(0.5, maxVal - minVal);
  const padMin = minVal - span * 0.12;
  const padMax = maxVal + span * 0.15;
  const domainSpan = Math.max(0.5, padMax - padMin);

  const height = bottom - top;

  const toX = (mes) => left + ((mes - 1) / 11) * (right - left);
  const toY = (val) => bottom - ((val - padMin) / domainSpan) * height;
  const zeroY = toY(0);

  const portCoords = points.map((p) => ({ x: toX(p.mes), y: toY(p.portPct), mes: p.mes }));
  const cdiCoords = points.map((p) => ({ x: toX(p.mes), y: toY(p.cdiPct), mes: p.mes }));

  let portPath = '';
  let areaPath = '';
  let cdiPath = '';

  if (portCoords.length === 1) {
    const p0 = portCoords[0];
    const stepX = Math.max(24, (right - left) / 11);
    const startX = Math.max(left, p0.x - stepX);
    portPath = `M ${startX.toFixed(1)} ${zeroY.toFixed(1)} L ${p0.x.toFixed(1)} ${p0.y.toFixed(1)}`;
    areaPath = `${portPath} L ${p0.x.toFixed(1)} ${bottom} L ${startX.toFixed(1)} ${bottom} Z`;
    const c0 = cdiCoords[0];
    cdiPath = `M ${startX.toFixed(1)} ${zeroY.toFixed(1)} L ${c0.x.toFixed(1)} ${c0.y.toFixed(1)}`;
  } else {
    portPath = portCoords.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
    areaPath = `${portPath} L ${portCoords[portCoords.length - 1].x.toFixed(1)} ${bottom} L ${portCoords[0].x.toFixed(1)} ${bottom} Z`;
    cdiPath = cdiCoords.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
  }

  const lastPort = portCoords[portCoords.length - 1];
  const lastCdi = cdiCoords[cdiCoords.length - 1];

  const xLabels = MONTH_ABBR_SHORT.map((lbl, idx) => {
    const mes = idx + 1;
    const isSel = mes === selectedMonth;
    const x = toX(mes);
    return `<text x="${x.toFixed(1)}" y="${labelY}" text-anchor="middle" font-size="${fontSize}" font-weight="${isSel ? '600' : '400'}" fill="${isSel ? '#F5F4F0' : '#A8A69E'}" font-family="Inter, sans-serif">${lbl}</text>`;
  }).join('\n    ');

  const dotsMarkup = portCoords
    .map((p) => `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${p.mes === selectedMonth ? layout.dotSelR : layout.dotR}" fill="#22A872" stroke="#161615" stroke-width="1.5" />`)
    .join('\n    ');

  const gridY1 = Math.round(top + height * 0.33);
  const gridY2 = Math.round(top + height * 0.67);

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${vbW} ${vbH}" role="img" aria-label="Curva de retorno acumulado Carteira vs CDI">
    <defs>
      <linearGradient id="areaCarteiraGrad" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#22A872" stop-opacity="0.24" />
        <stop offset="100%" stop-color="#22A872" stop-opacity="0" />
      </linearGradient>
    </defs>
    <line x1="${left}" y1="${bottom}" x2="${right}" y2="${bottom}" stroke="#2A2A27" stroke-width="1" />
    <line x1="${left}" y1="${gridY2}" x2="${right}" y2="${gridY2}" stroke="#2A2A27" stroke-width="1" />
    <line x1="${left}" y1="${gridY1}" x2="${right}" y2="${gridY1}" stroke="#2A2A27" stroke-width="1" />
    <line x1="${left}" y1="${top}" x2="${right}" y2="${top}" stroke="#2A2A27" stroke-width="1" />
    <path d="${areaPath}" fill="url(#areaCarteiraGrad)" />
    <path d="${cdiPath}" fill="none" stroke="#D6D5CE" stroke-width="${layout.strokeCdi}" stroke-dasharray="5 4" />
    <path d="${portPath}" fill="none" stroke="#22A872" stroke-width="${layout.strokePort}" stroke-linecap="round" stroke-linejoin="round" />
    ${dotsMarkup}
    <circle cx="${lastCdi.x.toFixed(1)}" cy="${lastCdi.y.toFixed(1)}" r="${layout.lastCdiR}" fill="#D6D5CE" />
    <circle cx="${lastPort.x.toFixed(1)}" cy="${lastPort.y.toFixed(1)}" r="${layout.lastPortR}" fill="#22A872" />
    ${xLabels}
  </svg>`;
}
