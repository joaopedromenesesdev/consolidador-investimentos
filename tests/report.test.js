import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { consolidarMes, consolidarAno } from '../src/domain/calculator.js';
import { SAMPLE_PORTFOLIO_ENTRIES } from '../src/domain/storage.js';
import {
  formatSignedPp,
  formatSignedBps,
  renderDonutSvg,
  renderBarsVsCdiSvg,
  renderTaxPieSvg,
  renderAnnualCurveSvg,
  renderExecutiveReportHtml
} from '../src/domain/report.js';

test('@spec:AC-019 @principle:P-003 Sinal negativo explícito do Alpha (-0,01 p.p. / -1 bps) e formatação tabular sem quebra', () => {
  // Regressão direta: 1,0415% vs CDI 1,05% => alphaPct = -0.0085, alphaBps = -0.85
  assert.equal(formatSignedPp(-0.0085), '-0,01 p.p.');
  assert.equal(formatSignedBps(-0.85), '-1 bps');
  assert.equal(formatSignedPp(-0.001), '-0,00 p.p.');
  assert.equal(formatSignedBps(-0.2), '-0 bps');
  assert.equal(formatSignedPp(0.1725), '+0,17 p.p.');
  assert.equal(formatSignedBps(17.25), '+17 bps');
  assert.equal(formatSignedPp(0), '0,00 p.p.');
  assert.equal(formatSignedBps(0), '0 bps');

  const mes = consolidarMes(SAMPLE_PORTFOLIO_ENTRIES, {
    cdiPct: 1.05,
    ipcaPct: 0.42,
    aliquotaIrPct: 15
  });
  const anual = consolidarAno({ 1: SAMPLE_PORTFOLIO_ENTRIES }, { 1: { cdiPct: 1.05, ipcaPct: 0.42 } });
  const html = renderExecutiveReportHtml({
    clientName: 'Carteira Demo (Multi-Fundos / Bancos)',
    year: 2026,
    month: 1,
    generatedDate: '07/12/2026',
    resumoMes: mes,
    resumoAno: anual,
    aliquotaIrPct: 15
  });

  assert.match(html, /-0,01 p\.p\.\s*\(-1 bps\)/);
  assert.equal(html.includes('Alpha: 0,01 p.p.'), false);
});

test('@spec:AC-020 @principle:P-003 Gráficos vetoriais SVG puros: Donut de Alocação e Barras Horizontais vs. CDI', () => {
  const mes = consolidarMes(
    [
      { instituicao: 'BTG', fundo: 'BTG Macro', classe: 'Fundos', valor: 4_000_000, retornoPct: 1.2 },
      { instituicao: 'Safra', fundo: 'Safra Prev', classe: 'Previdência', valor: 3_000_000, retornoPct: 0.8 },
      { instituicao: 'XP', fundo: 'XP Ações', classe: 'Renda Variável', valor: 3_000_000, retornoPct: -0.5 }
    ],
    { cdiPct: 1.05, ipcaPct: 0.42 }
  );

  const donutSvg = renderDonutSvg(mes.instituicoes, mes.patrimonioTotal);
  assert.match(donutSvg, /<svg[\s\S]*<\/svg>/);
  assert.match(donutSvg, /BTG/);
  assert.match(donutSvg, /Safra/);
  assert.match(donutSvg, /XP/);
  assert.match(donutSvg, /40,00%/);
  assert.match(donutSvg, /10\.000\.000,00/);

  // 1 instituição única (100% — círculo completo sem arco degenerado)
  const singleDonut = renderDonutSvg(
    [{ instituicao: 'Itaú', patrimonioTotal: 1_000_000, pesoCarteiraPct: 100 }],
    1_000_000
  );
  assert.match(singleDonut, /<circle/);

  const barsSvg = renderBarsVsCdiSvg(mes.instituicoes, 1.05);
  assert.match(barsSvg, /<svg[\s\S]*<\/svg>/);
  assert.match(barsSvg, /stroke-dasharray/);
  assert.match(barsSvg, /CDI 1,05%/);
  // Verde (>= CDI), âmbar (0 <= r < CDI) e vermelho (< 0)
  assert.match(barsSvg, /#16A34A/i);
  assert.match(barsSvg, /#D97706/i);
  assert.match(barsSvg, /#DC2626/i);
  assert.match(barsSvg, /-0,50%/);
});

test('@spec:AC-021 Relatório A4 em 2 páginas filtra meses vazios no histórico anual e omite Total por Classe quando há apenas 1 classe', () => {
  const singleClassEntries = [
    { instituicao: 'Safra', fundo: 'Safra Prev Soberano', classe: 'Previdência', valor: 1_000_000, retornoPct: 1.15 },
    { instituicao: 'BTG', fundo: 'BTG Prev', classe: 'Previdência', valor: 1_000_000, retornoPct: 0.95 }
  ];

  const mes = consolidarMes(singleClassEntries, { cdiPct: 1.05, ipcaPct: 0.42 });
  const yearBench = {};
  for (let m = 1; m <= 12; m += 1) yearBench[m] = { cdiPct: 1.05, ipcaPct: 0.42 };
  const anual = consolidarAno({ 1: singleClassEntries }, yearBench);

  const html = renderExecutiveReportHtml({
    clientName: 'Cliente Single Class',
    year: 2026,
    month: 1,
    generatedDate: '07/12/2026',
    resumoMes: mes,
    resumoAno: anual,
    aliquotaIrPct: 15
  });

  // 2 páginas explícitas
  assert.match(html, /rpt-page-1/);
  assert.match(html, /rpt-page-2/);
  // Omite linha repetida "Total por Classe" quando só existe 1 classe
  assert.equal(html.includes('Total por Classe'), false);
  // Histórico anual exibe APENAS Janeiro (sem Fevereiro..Dezembro vazios) + rodapé de contagem
  assert.match(html, /data-annual-active-row="1"/);
  assert.equal(html.includes('data-annual-active-row="2"'), false);
  assert.match(html, /1 de 12 meses com lançamentos/);
  // Rodapé editorial metodológico
  assert.match(html, /Fisher/i);

  // Com múltiplas classes, inclui linha de total por classe
  const multiMes = consolidarMes(SAMPLE_PORTFOLIO_ENTRIES, { cdiPct: 1.05, ipcaPct: 0.42 });
  const multiHtml = renderExecutiveReportHtml({
    clientName: 'Carteira Demo',
    year: 2026,
    month: 1,
    generatedDate: '07/12/2026',
    resumoMes: multiMes,
    resumoAno: consolidarAno({ 1: SAMPLE_PORTFOLIO_ENTRIES }, yearBench),
    aliquotaIrPct: 15
  });
  assert.match(multiHtml, /Total por Classe/);
  assert.match(multiHtml, /Composição Tributária do Patrimônio/);
  assert.match(multiHtml, /Isento de Imposto:/);
  assert.match(multiHtml, /Sujeito a Imposto:/);
  // Na carteira demo: R$ 1.500.000 + R$ 800.000 = R$ 2.300.000 (23,00%) isento e R$ 7.700.000 (77,00%) tributável
  assert.match(multiHtml, /23,00%/);
  assert.match(multiHtml, /77,00%/);
  assert.match(multiHtml, /Gráfico de pizza: Isento de Imposto 23,00% vs\. Sujeito a Imposto 77,00%/);
  assert.match(multiHtml, /<path d="M 50 50/);

  // Casos extremos do gráfico de pizza tributário (0%, 100% isento e 100% tributável)
  assert.match(renderTaxPieSvg({ isentoPct: 0, tributavelPct: 0 }), /<circle/);
  assert.match(renderTaxPieSvg({ isentoPct: 100, tributavelPct: 0 }), /#16A34A/i);
  assert.match(renderTaxPieSvg({ isentoPct: 0, tributavelPct: 100 }, { theme: 'dark' }), /#3F3F46/i);
  assert.equal(multiHtml.includes('Alerta de Concentração'), false);
  assert.equal(multiHtml.includes('rpt-alert'), false);
  assert.equal(multiHtml.includes('rpt-badge-warn'), false);
});

test('@spec:AC-022 Regras CSS @page A4, print-color-adjust exact, nowrap/tabular-nums e container exclusivo de impressão', () => {
  const html = fs.readFileSync(path.resolve('index.html'), 'utf8');
  const css = fs.readFileSync(path.resolve('src/styles.css'), 'utf8');

  assert.match(html, /id="executive-print-report"/);
  assert.match(css, /@page\s*\{[\s\S]*size:\s*A4 portrait;[\s\S]*margin:\s*12mm 14mm 14mm 14mm;/);
  assert.match(css, /-webkit-print-color-adjust:\s*exact;/);
  assert.match(css, /print-color-adjust:\s*exact;/);
  assert.match(css, /break-before:\s*page;/);
  assert.match(css, /break-inside:\s*avoid;/);
  assert.match(css, /white-space:\s*nowrap;/);
  assert.match(css, /#0f172a/i);
  assert.match(css, /#f8fafc/i);
});

test('Responsividade tablet e celular: renderAnnualCurveSvg adaptativo, sidebar backdrop, bottom-nav e cards móveis', () => {
  const yearBench = { 1: { cdiPct: 1.05, ipcaPct: 0.42 }, 2: { cdiPct: 0.98, ipcaPct: 0.35 } };
  const anual = consolidarAno(
    { 1: SAMPLE_PORTFOLIO_ENTRIES, 2: SAMPLE_PORTFOLIO_ENTRIES },
    yearBench
  );

  const svgDesktop = renderAnnualCurveSvg(anual, 1);
  const svgTablet = renderAnnualCurveSvg(anual, 1, { mode: 'tablet' });
  const svgMobile = renderAnnualCurveSvg(anual, 1, { mode: 'mobile' });
  const svgEmptyMobile = renderAnnualCurveSvg({ meses: [] }, 1, { mode: 'mobile' });

  assert.match(svgDesktop, /viewBox="0 0 1000 160"/);
  assert.match(svgTablet, /viewBox="0 0 700 172"/);
  assert.match(svgMobile, /viewBox="0 0 400 176"/);
  assert.match(svgEmptyMobile, /viewBox="0 0 400 176"/);
  assert.match(svgEmptyMobile, /<tspan/);

  const html = fs.readFileSync(path.resolve('index.html'), 'utf8');
  const css = fs.readFileSync(path.resolve('src/styles.css'), 'utf8');

  assert.match(html, /viewport-fit=cover/);
  assert.match(html, /id="sidebar-backdrop"/);
  assert.match(html, /id="sidebar-close-btn"/);
  assert.match(html, /id="benchmarks-backdrop"/);
  assert.match(html, /id="mobile-bottom-nav"/);
  assert.match(html, /id="entries-cards-list"/);
  assert.match(html, /id="touch-tooltip"/);
  assert.match(html, /data-sign-target="entry-retorno"/);

  assert.match(css, /\.btn\.mobile-menu-btn\s*\{\s*display:\s*none;/);
  assert.match(css, /@media \(max-width:\s*1024px\)/);
  assert.match(css, /@media \(max-width:\s*640px\)/);
  assert.match(css, /env\(safe-area-inset-bottom\)/);
  assert.match(css, /font-size:\s*16px\s*!important/);
});

