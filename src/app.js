import {
  consolidarMes,
  consolidarAno,
  detectarAlertasConcentracao,
  simularImpactoTaxaAdmin
} from './domain/calculator.js';
import { createPortfolioStore } from './domain/storage.js';
import {
  parseTabularPortfolio,
  exportMonthToCsv,
  exportYearToCsv
} from './domain/importer.js';

export const MONTH_SHORT_NAMES = [
  'Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun',
  'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'
];

export const MONTH_FULL_NAMES = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'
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

export function formatBRL(value) {
  const num = Number.isFinite(value) ? value : 0;
  return brlFormatter.format(Object.is(num, -0) ? 0 : num);
}

export function formatPercentPair(value) {
  const num = Number.isFinite(value) ? value : 0;
  const safe = Object.is(num, -0) ? 0 : num;
  return {
    short: `${pct2Formatter.format(safe)}%`,
    exact: `${pct4Formatter.format(safe)}%`
  };
}

function formatSignedPp(value) {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  const safe = Object.is(value, -0) ? 0 : value;
  const sign = safe > 0 ? '+' : '';
  return `${sign}${pct2Formatter.format(safe)} p.p.`;
}

function formatSignedBps(value) {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  const rounded = Math.round(value);
  const safe = Object.is(rounded, -0) ? 0 : rounded;
  const sign = safe > 0 ? '+' : '';
  return `${sign}${safe} bps`;
}

function formatPctCdi(value) {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  const safe = Object.is(value, -0) ? 0 : value;
  return `${pct2Formatter.format(safe)}%`;
}

export function parseLocaleNumber(raw) {
  const cleaned = String(raw ?? '')
    .trim()
    .replace(/R\$/gi, '')
    .replace(/%/g, '')
    .replace(/\s+/g, '');

  if (!cleaned) {
    return NaN;
  }

  let normalized = cleaned;
  if (cleaned.includes(',')) {
    normalized = cleaned.replace(/\./g, '').replace(',', '.');
  } else {
    const dots = cleaned.match(/\./g);
    if (dots && dots.length > 1) {
      normalized = cleaned.replace(/\./g, '');
    }
  }

  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : NaN;
}

function addThousandsDots(digits) {
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

export function maskNumericInput(raw, { allowNegative = false, maxDecimals = 2 } = {}) {
  const str = String(raw ?? '');
  if (!str) return '';

  const isNegative = allowNegative && str.trimStart().startsWith('-');
  const withoutDots = str.replace(/\./g, '');
  const commaIdx = withoutDots.indexOf(',');

  let intDigits = '';
  let decDigits = '';
  const hasComma = commaIdx !== -1;

  if (hasComma) {
    intDigits = withoutDots.slice(0, commaIdx).replace(/\D/g, '');
    decDigits = withoutDots.slice(commaIdx + 1).replace(/\D/g, '').slice(0, maxDecimals);
  } else {
    intDigits = withoutDots.replace(/\D/g, '');
  }

  if (!intDigits && !hasComma) {
    return isNegative ? '-' : '';
  }

  const normalizedInt = intDigits.replace(/^0+(?=\d)/, '') || '0';
  const formattedInt = addThousandsDots(normalizedInt);
  const sign = isNegative ? '-' : '';

  return hasComma ? `${sign}${formattedInt},${decDigits}` : `${sign}${formattedInt}`;
}

export function finalizeNumericMask(
  raw,
  { allowNegative = false, minDecimals = 2, maxDecimals = 2 } = {}
) {
  const masked = maskNumericInput(raw, { allowNegative, maxDecimals });
  if (!masked || masked === '-') return '';

  const sign = masked.startsWith('-') ? '-' : '';
  const unsigned = sign ? masked.slice(1) : masked;
  const [intPart, decPart = ''] = unsigned.split(',');
  const paddedDec = decPart.padEnd(minDecimals, '0').slice(0, maxDecimals);

  return paddedDec.length > 0 ? `${sign}${intPart},${paddedDec}` : `${sign}${intPart}`;
}

export function formatNumberForInput(
  value,
  { allowNegative = false, minDecimals = 2, maxDecimals = 2 } = {}
) {
  const num = Number(value);
  if (!Number.isFinite(num)) return '';
  const safe = Object.is(num, -0) ? 0 : num;
  const fixed = safe.toFixed(maxDecimals);
  const [intRaw, decRaw = ''] = fixed.split('.');
  const trimmedDec = decRaw.replace(/0+$/, '');
  const dec =
    trimmedDec.length >= minDecimals
      ? trimmedDec
      : decRaw.slice(0, minDecimals);
  return finalizeNumericMask(`${intRaw.replace('-', '')},${dec}`, {
    allowNegative,
    minDecimals,
    maxDecimals
  }).replace(/^/, safe < 0 && allowNegative ? '-' : '');
}

function attachNumericMask(input, options) {
  if (!input) return;

  function countSigCharsBeforeCaret(text, caretPos) {
    let count = 0;
    for (let i = 0; i < Math.min(caretPos, text.length); i += 1) {
      if (/[\d,-]/.test(text[i])) count += 1;
    }
    return count;
  }

  function findCaretForSigCount(text, targetCount) {
    if (targetCount <= 0) {
      return text.startsWith('-') ? 1 : 0;
    }
    let seen = 0;
    for (let i = 0; i < text.length; i += 1) {
      if (/[\d,-]/.test(text[i])) {
        seen += 1;
        if (seen === targetCount) {
          return i + 1;
        }
      }
    }
    return text.length;
  }

  input.addEventListener('keydown', (event) => {
    if (event.key !== 'Backspace') return;
    const pos = input.selectionStart;
    if (pos === null || pos !== input.selectionEnd || pos === 0) return;
    if (input.value[pos - 1] === '.') {
      event.preventDefault();
      const nextRaw = input.value.slice(0, pos - 2) + input.value.slice(pos);
      const sigBefore = countSigCharsBeforeCaret(input.value, pos - 2);
      const formatted = maskNumericInput(nextRaw, options);
      input.value = formatted;
      const nextPos = findCaretForSigCount(formatted, sigBefore);
      input.setSelectionRange(nextPos, nextPos);
    }
  });

  input.addEventListener('input', () => {
    const caret = input.selectionStart ?? input.value.length;
    const sigBefore = countSigCharsBeforeCaret(input.value, caret);
    const formatted = maskNumericInput(input.value, options);
    if (formatted !== input.value) {
      input.value = formatted;
      const nextPos = findCaretForSigCount(formatted, sigBefore);
      input.setSelectionRange(nextPos, nextPos);
    }
  });

  input.addEventListener('paste', (event) => {
    const text = event.clipboardData?.getData('text');
    if (!text) return;
    const trimmed = text.trim();
    if (!trimmed.includes(',') && /^-?\d+\.\d{1,4}$/.test(trimmed)) {
      const afterDot = trimmed.split('.')[1];
      if (afterDot.length !== 3) {
        event.preventDefault();
        const normalized = trimmed.replace('.', ',');
        input.value = maskNumericInput(normalized, options);
      }
    }
  });

  input.addEventListener('blur', () => {
    const finalized = finalizeNumericMask(input.value, options);
    if (finalized !== input.value) {
      input.value = finalized;
    }
  });
}

function getSignClass(value) {
  if (value > 0) return 'is-positive';
  if (value < 0) return 'is-negative';
  return '';
}

function createTextCell(text, className = '') {
  const td = document.createElement('td');
  if (className) td.className = className;
  td.textContent = text;
  return td;
}

function triggerDownload(filename, content, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function initApp() {
  const store = createPortfolioStore(window.localStorage);

  let selectedYear = 2026;
  let selectedMonth = 1;
  let editingEntryId = null;
  let clientEditorMode = null;
  let sortByContribution = false;
  let pendingImportedEntries = [];
  let prevSimCustomized = false;

  const printClientName = document.getElementById('print-client-name');
  const printPeriod = document.getElementById('print-period');
  const printGeneratedAt = document.getElementById('print-generated-at');

  const clientSelect = document.getElementById('client-select');
  const newClientBtn = document.getElementById('new-client-btn');
  const renameClientBtn = document.getElementById('rename-client-btn');
  const deleteClientBtn = document.getElementById('delete-client-btn');
  const yearSelect = document.getElementById('year-select');
  const monthSelect = document.getElementById('month-select');
  const loadSampleBtn = document.getElementById('load-sample-btn');
  const backupExportBtn = document.getElementById('backup-export-btn');
  const backupImportInput = document.getElementById('backup-import-input');
  const printReportBtn = document.getElementById('print-report-btn');

  const benchmarkCdiInput = document.getElementById('benchmark-cdi');
  const benchmarkIpcaInput = document.getElementById('benchmark-ipca');
  const grossupIrSelect = document.getElementById('grossup-ir-select');
  const concentrationLimitInput = document.getElementById('concentration-limit-input');
  const statusBanner = document.getElementById('status-banner');

  const clientEditorForm = document.getElementById('client-editor-form');
  const clientEditorLabel = document.getElementById('client-editor-label');
  const clientEditorInput = document.getElementById('client-editor-input');
  const clientEditorCancel = document.getElementById('client-editor-cancel');

  const kpiPatrimonio = document.getElementById('kpi-patrimonio');
  const kpiMovimentacao = document.getElementById('kpi-movimentacao');
  const kpiMonthXrayToggle = document.getElementById('kpi-month-xray-toggle');
  const kpiRendimento2 = document.getElementById('kpi-rendimento-2');
  const kpiRendimento4 = document.getElementById('kpi-rendimento-4');
  const kpiContagem = document.getElementById('kpi-contagem');
  const kpiPctCdi = document.getElementById('kpi-pct-cdi');
  const kpiAlphaCdi = document.getElementById('kpi-alpha-cdi');
  const kpiRetornoReal = document.getElementById('kpi-retorno-real');
  const kpiBenchRef = document.getElementById('kpi-bench-ref');

  const xrayMonthPanel = document.getElementById('xray-month-panel');
  const xrayMonthClose = document.getElementById('xray-month-close');
  const xrayMonthBody = document.getElementById('xray-month-body');

  const monthTitle = document.getElementById('month-title');
  const monthCount = document.getElementById('month-count');
  const clonePrevBtn = document.getElementById('clone-prev-btn');
  const cloneConfirmBar = document.getElementById('clone-confirm-bar');
  const cloneConfirmYes = document.getElementById('clone-confirm-yes');
  const cloneConfirmNo = document.getElementById('clone-confirm-no');
  const toggleImporterBtn = document.getElementById('toggle-importer-btn');
  const sortContribBtn = document.getElementById('sort-contrib-btn');
  const exportCsvMonthBtn = document.getElementById('export-csv-month-btn');

  const importerPanel = document.getElementById('importer-panel');
  const csvFileInput = document.getElementById('csv-file-input');
  const importerTextarea = document.getElementById('importer-textarea');
  const importerPreviewBtn = document.getElementById('importer-preview-btn');
  const importerConfirmBtn = document.getElementById('importer-confirm-btn');
  const importerCloseBtn = document.getElementById('importer-close-btn');
  const importerPreviewBox = document.getElementById('importer-preview-box');

  const entryForm = document.getElementById('entry-form');
  const entryInstituicao = document.getElementById('entry-instituicao');
  const instituicoesDatalist = document.getElementById('instituicoes-datalist');
  const entryFundo = document.getElementById('entry-fundo');
  const entryClasse = document.getElementById('entry-classe');
  const entryValor = document.getElementById('entry-valor');
  const entryRetorno = document.getElementById('entry-retorno');
  const entryTributacao = document.getElementById('entry-tributacao');
  const entryRegimeIr = document.getElementById('entry-regime-ir');
  const entryTaxaAdm = document.getElementById('entry-taxa-adm');
  const entryLiquidez = document.getElementById('entry-liquidez');
  const entryMovimentacao = document.getElementById('entry-movimentacao');
  const entrySubmitBtn = document.getElementById('entry-submit-btn');
  const entryCancelBtn = document.getElementById('entry-cancel-btn');
  const formError = document.getElementById('form-error');
  const entriesTbody = document.getElementById('entries-tbody');
  const entriesTfoot = document.getElementById('entries-tfoot');

  const concentrationAlerts = document.getElementById('concentration-alerts');
  const institutionsCount = document.getElementById('institutions-count');
  const institutionsTbody = document.getElementById('institutions-tbody');
  const institutionsTfoot = document.getElementById('institutions-tfoot');

  const classesCount = document.getElementById('classes-count');
  const classesTbody = document.getElementById('classes-tbody');
  const classesTfoot = document.getElementById('classes-tfoot');

  const previdenciaPanel = document.getElementById('previdencia-panel');
  const previdenciaMeta = document.getElementById('previdencia-meta');
  const simPrevValor = document.getElementById('sim-prev-valor');
  const simPrevRetorno = document.getElementById('sim-prev-retorno');
  const simPrevTaxaAtual = document.getElementById('sim-prev-taxa-atual');
  const simPrevTaxaNova = document.getElementById('sim-prev-taxa-nova');
  const prevSimTbody = document.getElementById('prev-sim-tbody');

  const annualTitle = document.getElementById('annual-title');
  const annualMonthsCount = document.getElementById('annual-months-count');
  const kpiAnnualXrayToggle = document.getElementById('kpi-annual-xray-toggle');
  const annualRendimento2 = document.getElementById('annual-rendimento-2');
  const annualRendimento4 = document.getElementById('annual-rendimento-4');
  const annualPctCdi = document.getElementById('annual-pct-cdi');
  const annualRetornoReal = document.getElementById('annual-retorno-real');
  const exportCsvYearBtn = document.getElementById('export-csv-year-btn');
  const xrayAnnualPanel = document.getElementById('xray-annual-panel');
  const xrayAnnualClose = document.getElementById('xray-annual-close');
  const xrayAnnualBody = document.getElementById('xray-annual-body');
  const annualTbody = document.getElementById('annual-tbody');

  let lastMonthSummary = null;
  let lastAnnualSummary = null;

  function showStatus(message) {
    if (!message) {
      statusBanner.textContent = '';
      statusBanner.classList.add('is-hidden');
      return;
    }
    statusBanner.textContent = message;
    statusBanner.classList.remove('is-hidden');
  }

  function showFormError(message) {
    if (!message) {
      formError.textContent = '';
      formError.classList.add('is-hidden');
      return;
    }
    formError.textContent = message;
    formError.classList.remove('is-hidden');
  }

  function resetEntryForm() {
    editingEntryId = null;
    entryForm.reset();
    entryClasse.value = 'Fundos';
    entryTributacao.value = 'Tributado';
    entryRegimeIr.value = '';
    entrySubmitBtn.textContent = 'Adicionar';
    entryCancelBtn.classList.add('is-hidden');
    showFormError('');
  }

  function openClientEditor(mode) {
    clientEditorMode = mode;
    const active = store.getActiveClient();
    clientEditorLabel.textContent = mode === 'create' ? 'Novo cliente' : 'Renomear cliente';
    clientEditorInput.value = mode === 'rename' && active ? active.name : '';
    clientEditorForm.classList.remove('is-hidden');
    clientEditorInput.focus();
  }

  function closeClientEditor() {
    clientEditorMode = null;
    clientEditorForm.classList.add('is-hidden');
    clientEditorInput.value = '';
  }

  function renderTopSelectors(activeClient) {
    const clients = store.getClients();

    clientSelect.innerHTML = '';
    for (const c of clients) {
      const opt = document.createElement('option');
      opt.value = c.id;
      opt.textContent = c.name;
      if (c.id === activeClient.id) {
        opt.selected = true;
      }
      clientSelect.appendChild(opt);
    }

    const years = store.getAvailableYears([2025, 2026, 2027]);
    if (!years.includes(selectedYear)) {
      selectedYear = years[0] || 2026;
    }

    yearSelect.innerHTML = '';
    for (const y of years) {
      const opt = document.createElement('option');
      opt.value = String(y);
      opt.textContent = String(y);
      if (y === selectedYear) {
        opt.selected = true;
      }
      yearSelect.appendChild(opt);
    }

    monthSelect.value = String(selectedMonth);

    printClientName.textContent = activeClient.name;
    printPeriod.textContent = `${MONTH_FULL_NAMES[selectedMonth - 1]} de ${selectedYear}`;
    printGeneratedAt.textContent = `Emitido em ${new Date().toLocaleDateString('pt-BR')}`;
  }

  function renderParamsBar() {
    const bench = store.getBenchmark(selectedYear, selectedMonth);
    const config = store.getConfig();

    benchmarkCdiInput.value = formatNumberForInput(bench.cdiPct, {
      allowNegative: true,
      minDecimals: 2,
      maxDecimals: 4
    });
    benchmarkIpcaInput.value = formatNumberForInput(bench.ipcaPct, {
      allowNegative: true,
      minDecimals: 2,
      maxDecimals: 4
    });
    grossupIrSelect.value = String(config.aliquotaIrPct);
    concentrationLimitInput.value = formatNumberForInput(config.limiteConcentracaoPct, {
      allowNegative: false,
      minDecimals: 0,
      maxDecimals: 2
    });
  }

  function renderInstitutionSuggestions(activeClientId) {
    const uniqueBanks = store.getUniqueInstitutions(activeClientId);
    instituicoesDatalist.innerHTML = '';
    for (const bank of uniqueBanks) {
      const opt = document.createElement('option');
      opt.value = bank;
      instituicoesDatalist.appendChild(opt);
    }
  }

  function renderMonthXray(resumo) {
    xrayMonthBody.innerHTML = '';
    if (!resumo.memoriaCalculo.parcelas.length) {
      xrayMonthBody.textContent = 'Sem parcelas neste mês.';
      return;
    }
    for (const p of resumo.memoriaCalculo.parcelas) {
      const line = document.createElement('div');
      line.className = 'xray-line';
      const left = document.createElement('span');
      left.textContent = `${p.instituicao} · ${p.fundo}: (${formatBRL(p.valor)} / ${formatBRL(resumo.patrimonioTotal)}) × ${formatPercentPair(p.retornoPct).short}`;
      const right = document.createElement('span');
      right.className = getSignClass(p.contribuicaoPct);
      right.textContent = `${formatSignedPp(p.contribuicaoPct)} (${formatSignedBps(p.contribuicaoPct * 100)})`;
      line.appendChild(left);
      line.appendChild(right);
      xrayMonthBody.appendChild(line);
    }
    const total = document.createElement('div');
    total.className = 'xray-line xray-total';
    const pct = formatPercentPair(resumo.retornoConsolidadoPct);
    total.innerHTML = `<span>Retorno Ponderado Consolidado</span><span>${pct.short} (${pct.exact})</span>`;
    xrayMonthBody.appendChild(total);
  }

  function renderPrevidenciaSimulator(resumo) {
    const prevItens = resumo.itens.filter((item) => item.classe === 'Previdência');
    if (prevItens.length === 0) {
      previdenciaPanel.classList.add('is-hidden');
      prevSimCustomized = false;
      return;
    }

    previdenciaPanel.classList.remove('is-hidden');
    const totalPrev = prevItens.reduce((acc, item) => acc + item.valor, 0);
    const itensComTaxa = prevItens.filter((i) => i.taxaAdminPct !== null);
    const taxaMediaPonderada =
      itensComTaxa.length > 0 && totalPrev > 0
        ? itensComTaxa.reduce((acc, i) => acc + (i.valor / totalPrev) * i.taxaAdminPct, 0)
        : 1.5;

    previdenciaMeta.textContent = `${prevItens.length} plano(s) · Patrimônio ${formatBRL(totalPrev)} · Taxa média atual ${formatPercentPair(taxaMediaPonderada).short} a.a.`;

    if (!prevSimCustomized) {
      simPrevValor.value = formatNumberForInput(totalPrev, { minDecimals: 2, maxDecimals: 2 });
      simPrevTaxaAtual.value = formatNumberForInput(taxaMediaPonderada, { minDecimals: 2, maxDecimals: 2 });
    }

    updatePrevidenciaSimulationTable();
  }

  function updatePrevidenciaSimulationTable() {
    const valorBase = parseLocaleNumber(simPrevValor.value);
    const retornoBrutoAnualPct = parseLocaleNumber(simPrevRetorno.value);
    const taxaAtualPct = parseLocaleNumber(simPrevTaxaAtual.value);
    const taxaNovaPct = parseLocaleNumber(simPrevTaxaNova.value);

    const sim = simularImpactoTaxaAdmin({
      valorBase: Number.isFinite(valorBase) ? valorBase : 0,
      retornoBrutoAnualPct: Number.isFinite(retornoBrutoAnualPct) ? retornoBrutoAnualPct : 10,
      taxaAtualPct: Number.isFinite(taxaAtualPct) ? taxaAtualPct : 1.5,
      taxaNovaPct: Number.isFinite(taxaNovaPct) ? taxaNovaPct : 0.5,
      horizontes: [5, 10]
    });

    prevSimTbody.innerHTML = '';
    for (const proj of sim.projecoes) {
      const tr = document.createElement('tr');
      tr.appendChild(createTextCell(`${proj.anos} anos`, 'mono'));
      tr.appendChild(createTextCell(formatBRL(proj.saldoAtual), 'num'));
      tr.appendChild(createTextCell(formatBRL(proj.saldoNovo), 'num'));
      tr.appendChild(
        createTextCell(formatBRL(proj.economia), `num ${getSignClass(proj.economia)}`.trim())
      );
      prevSimTbody.appendChild(tr);
    }
  }

  function renderMonthSection(activeClientId) {
    const entries = store.getEntries(activeClientId, selectedYear, selectedMonth);
    const bench = store.getBenchmark(selectedYear, selectedMonth);
    const config = store.getConfig();
    const resumo = consolidarMes(entries, {
      cdiPct: bench.cdiPct,
      ipcaPct: bench.ipcaPct,
      aliquotaIrPct: config.aliquotaIrPct
    });
    lastMonthSummary = resumo;

    const pct = formatPercentPair(resumo.retornoConsolidadoPct);
    const signClassTotal = getSignClass(resumo.retornoConsolidadoPct);

    kpiPatrimonio.textContent = formatBRL(resumo.patrimonioTotal);
    const movSign = resumo.movimentacaoLiquidaTotal > 0 ? '+' : '';
    kpiMovimentacao.textContent = `Mov. líquida: ${movSign}${formatBRL(resumo.movimentacaoLiquidaTotal)}`;
    kpiMovimentacao.className = `kpi-sub mono ${getSignClass(resumo.movimentacaoLiquidaTotal)}`.trim();

    kpiRendimento2.textContent = pct.short;
    kpiRendimento2.className = `kpi-value ${signClassTotal}`.trim();
    kpiRendimento4.textContent = `(${pct.exact})`;

    const numBancos = resumo.instituicoes.length;
    const numFundos = resumo.itens.length;
    const bancoLabel = numBancos === 1 ? '1 banco' : `${numBancos} bancos`;
    const fundoLabel = numFundos === 1 ? '1 fundo' : `${numFundos} fundos`;
    kpiContagem.textContent = `${bancoLabel} · ${fundoLabel}`;

    kpiPctCdi.textContent =
      resumo.itens.length > 0 && resumo.benchmarks.pctCdi !== null
        ? `${formatPctCdi(resumo.benchmarks.pctCdi)} CDI`
        : '—';
    kpiPctCdi.className =
      `kpi-value mono ${resumo.itens.length > 0 && resumo.benchmarks.pctCdi !== null ? getSignClass(resumo.benchmarks.pctCdi - 100) : ''}`.trim();

    kpiAlphaCdi.textContent =
      resumo.itens.length > 0 && resumo.benchmarks.alphaCdiPct !== null
        ? `Alpha: ${formatSignedPp(resumo.benchmarks.alphaCdiPct)} (${formatSignedBps(resumo.benchmarks.alphaCdiBps)})`
        : 'Alpha: —';

    const realPair = formatPercentPair(resumo.itens.length > 0 ? resumo.benchmarks.retornoRealPct : 0);
    kpiRetornoReal.textContent = resumo.itens.length > 0 ? realPair.short : '0,00%';
    kpiRetornoReal.className =
      `kpi-value mono ${resumo.itens.length > 0 ? getSignClass(resumo.benchmarks.retornoRealPct) : ''}`.trim();
    kpiBenchRef.textContent = `CDI ${formatPercentPair(bench.cdiPct).short} · IPCA ${formatPercentPair(bench.ipcaPct).short}`;

    renderMonthXray(resumo);

    monthTitle.textContent = `Lançamentos — ${MONTH_FULL_NAMES[selectedMonth - 1]} ${selectedYear}`;
    monthCount.textContent = fundoLabel;

    sortContribBtn.classList.toggle('btn-active', sortByContribution);

    entriesTbody.innerHTML = '';
    entriesTfoot.innerHTML = '';

    const displayItems = sortByContribution
      ? [...resumo.itens].sort((a, b) => b.contribuicaoPct - a.contribuicaoPct)
      : resumo.itens;

    if (displayItems.length === 0) {
      const tr = document.createElement('tr');
      const td = document.createElement('td');
      td.colSpan = 8;
      td.className = 'empty-row';
      td.textContent = 'Nenhum fundo lançado neste mês. Adicione um ativo acima, clone o mês anterior, importe CSV/Excel ou carregue a demo.';
      tr.appendChild(td);
      entriesTbody.appendChild(tr);
    } else {
      for (const item of displayItems) {
        const tr = document.createElement('tr');
        const itemPct = formatPercentPair(item.retornoPct);
        const pesoPct = formatPercentPair(item.pesoCarteiraPct);
        const signClass = getSignClass(item.retornoPct);
        const contribSign = getSignClass(item.contribuicaoPct);

        tr.appendChild(createTextCell(item.instituicao));

        const fundTd = document.createElement('td');
        const titleDiv = document.createElement('div');
        titleDiv.className = 'fund-cell-title';
        titleDiv.textContent = item.fundo;
        fundTd.appendChild(titleDiv);

        const tagsDiv = document.createElement('div');
        tagsDiv.className = 'fund-tags';

        const addTag = (text, extraClass = '') => {
          const span = document.createElement('span');
          span.className = `tag ${extraClass}`.trim();
          span.textContent = text;
          tagsDiv.appendChild(span);
        };

        addTag(item.classe);
        if (item.tributacao !== 'Tributado') {
          addTag(item.tributacao, item.tributacao === 'Isento' ? 'tag-exempt' : '');
        }
        if (item.regimeIrPrevidencia) addTag(`IR ${item.regimeIrPrevidencia}`);
        if (item.taxaAdminPct !== null) addTag(`Tx ${formatPercentPair(item.taxaAdminPct).short}`);
        if (item.liquidez) addTag(item.liquidez);
        if (item.movimentacaoLiquida !== 0) {
          const s = item.movimentacaoLiquida > 0 ? '+' : '';
          addTag(`Mov ${s}${formatBRL(item.movimentacaoLiquida)}`);
        }
        fundTd.appendChild(tagsDiv);
        tr.appendChild(fundTd);

        tr.appendChild(createTextCell(formatBRL(item.valor), 'num'));
        tr.appendChild(createTextCell(pesoPct.short, 'num'));

        const retTd = document.createElement('td');
        retTd.className = `num ${signClass}`.trim();
        retTd.textContent = itemPct.short;
        if (item.grossUpPct !== null) {
          const gu = document.createElement('span');
          gu.className = 'sub-metric';
          gu.textContent = `Eq. Trib. ${formatPercentPair(item.grossUpPct).short}`;
          retTd.appendChild(gu);
        }
        tr.appendChild(retTd);

        const contribTd = document.createElement('td');
        contribTd.className = `num ${contribSign}`.trim();
        contribTd.textContent = formatSignedPp(item.contribuicaoPct);
        const bpsSpan = document.createElement('span');
        bpsSpan.className = 'sub-metric';
        bpsSpan.textContent = formatSignedBps(item.contribuicaoBps);
        contribTd.appendChild(bpsSpan);
        tr.appendChild(contribTd);

        tr.appendChild(createTextCell(formatPctCdi(item.pctCdi), 'num'));

        const actionsTd = document.createElement('td');
        actionsTd.className = 'actions-col no-print';
        const actionsWrap = document.createElement('div');
        actionsWrap.className = 'row-actions';

        const editBtn = document.createElement('button');
        editBtn.type = 'button';
        editBtn.className = 'btn btn-sm';
        editBtn.textContent = 'Editar';
        editBtn.addEventListener('click', () => {
          editingEntryId = item.id;
          entryInstituicao.value = item.instituicao;
          entryFundo.value = item.fundo;
          entryClasse.value = item.classe;
          entryValor.value = formatNumberForInput(item.valor, { minDecimals: 2, maxDecimals: 2 });
          entryRetorno.value = formatNumberForInput(item.retornoPct, {
            allowNegative: true,
            minDecimals: 2,
            maxDecimals: 4
          });
          entryTributacao.value = item.tributacao;
          entryRegimeIr.value = item.regimeIrPrevidencia || '';
          entryTaxaAdm.value =
            item.taxaAdminPct !== null
              ? formatNumberForInput(item.taxaAdminPct, { minDecimals: 2, maxDecimals: 2 })
              : '';
          entryLiquidez.value = item.liquidez || '';
          entryMovimentacao.value =
            item.movimentacaoLiquida !== 0
              ? formatNumberForInput(item.movimentacaoLiquida, {
                  allowNegative: true,
                  minDecimals: 2,
                  maxDecimals: 2
                })
              : '';
          entrySubmitBtn.textContent = 'Salvar';
          entryCancelBtn.classList.remove('is-hidden');
          showFormError('');
          entryInstituicao.focus();
        });

        const removeBtn = document.createElement('button');
        removeBtn.type = 'button';
        removeBtn.className = 'btn btn-sm btn-danger';
        removeBtn.textContent = 'Excluir';
        removeBtn.addEventListener('click', () => {
          if (editingEntryId === item.id) resetEntryForm();
          store.removeEntry(selectedYear, selectedMonth, item.id);
          prevSimCustomized = false;
          render();
        });

        actionsWrap.appendChild(editBtn);
        actionsWrap.appendChild(removeBtn);
        actionsTd.appendChild(actionsWrap);
        tr.appendChild(actionsTd);
        entriesTbody.appendChild(tr);
      }

      const totalTr = document.createElement('tr');
      totalTr.appendChild(createTextCell('Total da Carteira'));
      totalTr.appendChild(createTextCell(fundoLabel));
      totalTr.appendChild(createTextCell(formatBRL(resumo.patrimonioTotal), 'num'));
      totalTr.appendChild(createTextCell('100,00%', 'num'));
      totalTr.appendChild(
        createTextCell(`${pct.short} (${pct.exact})`, `num ${signClassTotal}`.trim())
      );
      totalTr.appendChild(
        createTextCell(formatSignedPp(resumo.retornoConsolidadoPct), `num ${signClassTotal}`.trim())
      );
      totalTr.appendChild(createTextCell(formatPctCdi(resumo.benchmarks.pctCdi), 'num'));
      totalTr.appendChild(createTextCell('', 'actions-col no-print'));
      entriesTfoot.appendChild(totalTr);
    }

    // Consolidado por Instituição + Alertas de Concentração
    const alertas = detectarAlertasConcentracao(resumo.instituicoes, config.limiteConcentracaoPct);
    const alertBankNames = new Set(alertas.map((a) => a.instituicao));

    if (alertas.length > 0) {
      concentrationAlerts.classList.remove('is-hidden');
      concentrationAlerts.textContent =
        `Alerta de concentração (> ${formatPercentPair(config.limiteConcentracaoPct).short}): ` +
        alertas
          .map(
            (a) =>
              `${a.instituicao} com ${formatPercentPair(a.pesoCarteiraPct).short} (+${formatPercentPair(a.excessoPct).short} acima do limite)`
          )
          .join(' · ');
    } else {
      concentrationAlerts.classList.add('is-hidden');
      concentrationAlerts.textContent = '';
    }

    institutionsCount.textContent = bancoLabel;
    institutionsTbody.innerHTML = '';
    institutionsTfoot.innerHTML = '';

    if (resumo.instituicoes.length === 0) {
      const tr = document.createElement('tr');
      const td = document.createElement('td');
      td.colSpan = 7;
      td.className = 'empty-row';
      td.textContent = 'Nenhuma instituição consolidada neste mês.';
      tr.appendChild(td);
      institutionsTbody.appendChild(tr);
    } else {
      for (const inst of resumo.instituicoes) {
        const tr = document.createElement('tr');
        const instPct = formatPercentPair(inst.retornoConsolidadoPct);
        const instPeso = formatPercentPair(inst.pesoCarteiraPct);
        const signClass = getSignClass(inst.retornoConsolidadoPct);

        const bankTd = document.createElement('td');
        bankTd.textContent = inst.instituicao;
        if (alertBankNames.has(inst.instituicao)) {
          const warnBadge = document.createElement('span');
          warnBadge.className = 'tag tag-warn';
          warnBadge.style.marginLeft = '6px';
          warnBadge.textContent = `>${config.limiteConcentracaoPct}%`;
          bankTd.appendChild(warnBadge);
        }
        tr.appendChild(bankTd);
        tr.appendChild(createTextCell(String(inst.quantidadeFundos), 'num'));
        tr.appendChild(createTextCell(formatBRL(inst.patrimonioTotal), 'num'));
        tr.appendChild(
          createTextCell(
            instPeso.short,
            `num ${alertBankNames.has(inst.instituicao) ? 'is-warning' : ''}`.trim()
          )
        );
        tr.appendChild(
          createTextCell(`${instPct.short} (${instPct.exact})`, `num ${signClass}`.trim())
        );
        tr.appendChild(
          createTextCell(formatSignedPp(inst.contribuicaoPct), `num ${getSignClass(inst.contribuicaoPct)}`.trim())
        );
        tr.appendChild(createTextCell(formatPctCdi(inst.pctCdi), 'num'));
        institutionsTbody.appendChild(tr);
      }

      const totalInstTr = document.createElement('tr');
      totalInstTr.appendChild(createTextCell('Total Consolidado'));
      totalInstTr.appendChild(createTextCell(String(numFundos), 'num'));
      totalInstTr.appendChild(createTextCell(formatBRL(resumo.patrimonioTotal), 'num'));
      totalInstTr.appendChild(createTextCell('100,00%', 'num'));
      totalInstTr.appendChild(
        createTextCell(`${pct.short} (${pct.exact})`, `num ${signClassTotal}`.trim())
      );
      totalInstTr.appendChild(
        createTextCell(formatSignedPp(resumo.retornoConsolidadoPct), `num ${signClassTotal}`.trim())
      );
      totalInstTr.appendChild(createTextCell(formatPctCdi(resumo.benchmarks.pctCdi), 'num'));
      institutionsTfoot.appendChild(totalInstTr);
    }

    // Consolidado por Classe de Ativo
    const numClasses = resumo.classes.length;
    classesCount.textContent = numClasses === 1 ? '1 classe' : `${numClasses} classes`;
    classesTbody.innerHTML = '';
    classesTfoot.innerHTML = '';

    if (resumo.classes.length === 0) {
      const tr = document.createElement('tr');
      const td = document.createElement('td');
      td.colSpan = 7;
      td.className = 'empty-row';
      td.textContent = 'Nenhuma classe consolidada neste mês.';
      tr.appendChild(td);
      classesTbody.appendChild(tr);
    } else {
      for (const cls of resumo.classes) {
        const tr = document.createElement('tr');
        const clsPct = formatPercentPair(cls.retornoConsolidadoPct);
        const clsPeso = formatPercentPair(cls.pesoCarteiraPct);
        const signClass = getSignClass(cls.retornoConsolidadoPct);

        tr.appendChild(createTextCell(cls.classe));
        tr.appendChild(createTextCell(String(cls.quantidadeFundos), 'num'));
        tr.appendChild(createTextCell(formatBRL(cls.patrimonioTotal), 'num'));
        tr.appendChild(createTextCell(clsPeso.short, 'num'));
        tr.appendChild(
          createTextCell(`${clsPct.short} (${clsPct.exact})`, `num ${signClass}`.trim())
        );
        tr.appendChild(
          createTextCell(formatSignedPp(cls.contribuicaoPct), `num ${getSignClass(cls.contribuicaoPct)}`.trim())
        );
        tr.appendChild(createTextCell(formatPctCdi(cls.pctCdi), 'num'));
        classesTbody.appendChild(tr);
      }

      const totalClsTr = document.createElement('tr');
      totalClsTr.appendChild(createTextCell('Total por Classe'));
      totalClsTr.appendChild(createTextCell(String(numFundos), 'num'));
      totalClsTr.appendChild(createTextCell(formatBRL(resumo.patrimonioTotal), 'num'));
      totalClsTr.appendChild(createTextCell('100,00%', 'num'));
      totalClsTr.appendChild(
        createTextCell(`${pct.short} (${pct.exact})`, `num ${signClassTotal}`.trim())
      );
      totalClsTr.appendChild(
        createTextCell(formatSignedPp(resumo.retornoConsolidadoPct), `num ${signClassTotal}`.trim())
      );
      totalClsTr.appendChild(createTextCell(formatPctCdi(resumo.benchmarks.pctCdi), 'num'));
      classesTfoot.appendChild(totalClsTr);
    }

    renderPrevidenciaSimulator(resumo);
  }

  function renderAnnualXray(anual) {
    xrayAnnualBody.innerHTML = '';
    if (!anual.memoriaCalculo.passos.length) {
      xrayAnnualBody.textContent = 'Sem meses com lançamentos no ano.';
      return;
    }
    for (const step of anual.memoriaCalculo.passos) {
      const line = document.createElement('div');
      line.className = 'xray-line';
      const left = document.createElement('span');
      left.textContent = `${MONTH_SHORT_NAMES[step.mes - 1]}: retorno ${formatPercentPair(step.retornoMesPct).exact} → fator ${step.fatorMes.toFixed(6)}`;
      const right = document.createElement('span');
      right.textContent = `acumulado ${step.fatorAcumulado.toFixed(6)} (${formatPercentPair((step.fatorAcumulado - 1) * 100).exact})`;
      line.appendChild(left);
      line.appendChild(right);
      xrayAnnualBody.appendChild(line);
    }
  }

  function renderAnnualSection(activeClientId) {
    const yearEntries = store.getYearEntries(activeClientId, selectedYear);
    const yearBenchmarks = store.getYearBenchmarks(selectedYear);
    const anual = consolidarAno(yearEntries, yearBenchmarks);
    lastAnnualSummary = anual;

    const pctAnual = formatPercentPair(anual.rendimentoAnualCompostoPct);
    const signAnual = getSignClass(anual.rendimentoAnualCompostoPct);

    annualTitle.textContent = `Histórico Anual — ${selectedYear}`;
    annualMonthsCount.textContent =
      anual.mesesComLancamento === 1
        ? '1 mês com lançamentos'
        : `${anual.mesesComLancamento} meses com lançamentos`;

    annualRendimento2.textContent = pctAnual.short;
    annualRendimento2.className = `annual-value ${signAnual}`.trim();
    annualRendimento4.textContent = `(${pctAnual.exact})`;

    annualPctCdi.textContent =
      anual.benchmarks.pctCdiAnual !== null ? `${formatPctCdi(anual.benchmarks.pctCdiAnual)} CDI` : '—';
    annualPctCdi.className =
      `annual-value mono ${anual.benchmarks.pctCdiAnual !== null ? getSignClass(anual.benchmarks.pctCdiAnual - 100) : ''}`.trim();

    const realAnual = formatPercentPair(anual.benchmarks.retornoRealAnualPct);
    annualRetornoReal.textContent = anual.mesesComLancamento > 0 ? realAnual.short : '0,00%';
    annualRetornoReal.className =
      `annual-value mono ${anual.mesesComLancamento > 0 ? getSignClass(anual.benchmarks.retornoRealAnualPct) : ''}`.trim();

    renderAnnualXray(anual);

    annualTbody.innerHTML = '';
    for (const row of anual.meses) {
      const tr = document.createElement('tr');
      tr.className = row.temLancamentos ? 'annual-row' : 'annual-row is-empty';

      const pct = formatPercentPair(row.retornoConsolidadoPct);
      const sign = row.temLancamentos ? getSignClass(row.retornoConsolidadoPct) : '';

      tr.appendChild(createTextCell(MONTH_SHORT_NAMES[row.mes - 1]));
      tr.appendChild(
        createTextCell(row.temLancamentos ? formatBRL(row.patrimonioTotal) : '—', 'num')
      );
      tr.appendChild(
        createTextCell(
          row.temLancamentos ? `${pct.short} (${pct.exact})` : '—',
          `num ${sign}`.trim()
        )
      );
      tr.appendChild(
        createTextCell(row.cdiPct !== null ? formatPercentPair(row.cdiPct).short : '—', 'num')
      );
      tr.appendChild(
        createTextCell(row.temLancamentos ? formatPctCdi(row.pctCdi) : '—', 'num')
      );
      tr.appendChild(
        createTextCell(
          row.temLancamentos ? formatPercentPair(row.retornoRealPct).short : '—',
          `num ${row.temLancamentos ? getSignClass(row.retornoRealPct) : ''}`.trim()
        )
      );

      tr.addEventListener('click', () => {
        selectedMonth = row.mes;
        prevSimCustomized = false;
        cloneConfirmBar.classList.add('is-hidden');
        resetEntryForm();
        render();
      });

      annualTbody.appendChild(tr);
    }
  }

  function render() {
    const activeClient = store.getActiveClient();
    if (!activeClient) return;
    renderTopSelectors(activeClient);
    renderParamsBar();
    renderInstitutionSuggestions(activeClient.id);
    renderMonthSection(activeClient.id);
    renderAnnualSection(activeClient.id);
  }

  // Top selectors & Client CRUD
  clientSelect.addEventListener('change', (event) => {
    store.selectClient(event.target.value);
    prevSimCustomized = false;
    closeClientEditor();
    resetEntryForm();
    showStatus('');
    render();
  });

  yearSelect.addEventListener('change', (event) => {
    selectedYear = Number(event.target.value);
    prevSimCustomized = false;
    cloneConfirmBar.classList.add('is-hidden');
    resetEntryForm();
    render();
  });

  monthSelect.addEventListener('change', (event) => {
    selectedMonth = Number(event.target.value);
    prevSimCustomized = false;
    cloneConfirmBar.classList.add('is-hidden');
    resetEntryForm();
    render();
  });

  newClientBtn.addEventListener('click', () => openClientEditor('create'));
  renameClientBtn.addEventListener('click', () => openClientEditor('rename'));
  clientEditorCancel.addEventListener('click', closeClientEditor);

  clientEditorForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const name = clientEditorInput.value.trim();
    if (!name) return;
    if (clientEditorMode === 'create') {
      store.createClient(name);
    } else if (clientEditorMode === 'rename') {
      const active = store.getActiveClient();
      if (active) store.renameClient(active.id, name);
    }
    prevSimCustomized = false;
    closeClientEditor();
    resetEntryForm();
    render();
  });

  deleteClientBtn.addEventListener('click', () => {
    const active = store.getActiveClient();
    if (!active) return;
    store.deleteClient(active.id);
    prevSimCustomized = false;
    closeClientEditor();
    resetEntryForm();
    render();
  });

  loadSampleBtn.addEventListener('click', () => {
    store.loadSamplePortfolio(selectedYear, selectedMonth);
    prevSimCustomized = false;
    closeClientEditor();
    resetEntryForm();
    showStatus('Carteira demo carregada com 8 ativos (5 bancos, 4 classes, ativos isentos e previdência).');
    render();
  });

  // Benchmarks & Config listeners
  function saveMonthBenchmarks() {
    const cdiPct = parseLocaleNumber(benchmarkCdiInput.value);
    const ipcaPct = parseLocaleNumber(benchmarkIpcaInput.value);
    if (!Number.isFinite(cdiPct) || !Number.isFinite(ipcaPct)) return;
    store.setBenchmark(selectedYear, selectedMonth, { cdiPct, ipcaPct });
    render();
  }

  benchmarkCdiInput.addEventListener('change', saveMonthBenchmarks);
  benchmarkIpcaInput.addEventListener('change', saveMonthBenchmarks);

  grossupIrSelect.addEventListener('change', () => {
    store.updateConfig({ aliquotaIrPct: Number(grossupIrSelect.value) });
    render();
  });

  concentrationLimitInput.addEventListener('change', () => {
    const parsed = parseLocaleNumber(concentrationLimitInput.value);
    if (Number.isFinite(parsed) && parsed > 0) {
      store.updateConfig({ limiteConcentracaoPct: parsed });
      render();
    }
  });

  // X-Ray Toggles
  function toggleXray(panel, toggleEl) {
    const isHidden = panel.classList.toggle('is-hidden');
    toggleEl.setAttribute('aria-expanded', String(!isHidden));
  }

  kpiMonthXrayToggle.addEventListener('click', () =>
    toggleXray(xrayMonthPanel, kpiMonthXrayToggle)
  );
  kpiMonthXrayToggle.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      toggleXray(xrayMonthPanel, kpiMonthXrayToggle);
    }
  });
  xrayMonthClose.addEventListener('click', () => {
    xrayMonthPanel.classList.add('is-hidden');
    kpiMonthXrayToggle.setAttribute('aria-expanded', 'false');
  });

  kpiAnnualXrayToggle.addEventListener('click', () =>
    toggleXray(xrayAnnualPanel, kpiAnnualXrayToggle)
  );
  kpiAnnualXrayToggle.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      toggleXray(xrayAnnualPanel, kpiAnnualXrayToggle);
    }
  });
  xrayAnnualClose.addEventListener('click', () => {
    xrayAnnualPanel.classList.add('is-hidden');
    kpiAnnualXrayToggle.setAttribute('aria-expanded', 'false');
  });

  // Clone Previous Month
  clonePrevBtn.addEventListener('click', () => {
    const res = store.clonePreviousMonth(selectedYear, selectedMonth, { overwrite: false });
    if (res.cloned) {
      cloneConfirmBar.classList.add('is-hidden');
      prevSimCustomized = false;
      showStatus(
        `${res.count} lançamento(s) clonados de ${MONTH_FULL_NAMES[res.sourceMonth - 1]}/${res.sourceYear}. Atualize valores e retornos.`
      );
      render();
    } else if (res.reason === 'TARGET_NOT_EMPTY') {
      cloneConfirmBar.classList.remove('is-hidden');
    } else {
      showStatus('Nenhum mês anterior com lançamentos foi encontrado para clonar.');
    }
  });

  cloneConfirmYes.addEventListener('click', () => {
    const res = store.clonePreviousMonth(selectedYear, selectedMonth, { overwrite: true });
    cloneConfirmBar.classList.add('is-hidden');
    if (res.cloned) {
      prevSimCustomized = false;
      showStatus(
        `Mês substituído com ${res.count} lançamento(s) de ${MONTH_FULL_NAMES[res.sourceMonth - 1]}/${res.sourceYear}.`
      );
      render();
    } else {
      showStatus('Nenhum mês anterior encontrado para clonar.');
    }
  });

  cloneConfirmNo.addEventListener('click', () => {
    cloneConfirmBar.classList.add('is-hidden');
  });

  // Sort by contribution
  sortContribBtn.addEventListener('click', () => {
    sortByContribution = !sortByContribution;
    render();
  });

  // CSV/TSV Importer
  toggleImporterBtn.addEventListener('click', () => {
    importerPanel.classList.toggle('is-hidden');
  });

  importerCloseBtn.addEventListener('click', () => {
    importerPanel.classList.add('is-hidden');
    importerPreviewBox.classList.add('is-hidden');
    pendingImportedEntries = [];
    importerConfirmBtn.disabled = true;
  });

  function runImportPreview() {
    const parsed = parseTabularPortfolio(importerTextarea.value);
    pendingImportedEntries = parsed.validEntries;
    importerConfirmBtn.disabled = parsed.validEntries.length === 0;
    importerPreviewBox.classList.remove('is-hidden');
    importerPreviewBox.innerHTML = '';

    const summary = document.createElement('div');
    summary.className = 'mono';
    summary.textContent = `Delimitador: ${parsed.delimiter === '\t' ? 'TAB (Excel)' : `"${parsed.delimiter}"`} · Válidas: ${parsed.validEntries.length} · Erros: ${parsed.errors.length}`;
    importerPreviewBox.appendChild(summary);

    if (parsed.errors.length > 0) {
      for (const err of parsed.errors.slice(0, 5)) {
        const errDiv = document.createElement('div');
        errDiv.className = 'is-negative mono';
        errDiv.textContent = `Linha ${err.line}: ${err.reason}`;
        importerPreviewBox.appendChild(errDiv);
      }
    }
  }

  importerPreviewBtn.addEventListener('click', runImportPreview);

  csvFileInput.addEventListener('change', (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      importerTextarea.value = String(reader.result || '');
      runImportPreview();
    };
    reader.readAsText(file, 'UTF-8');
    csvFileInput.value = '';
  });

  importerConfirmBtn.addEventListener('click', () => {
    if (pendingImportedEntries.length === 0) return;
    const count = pendingImportedEntries.length;
    store.addEntriesBatch(selectedYear, selectedMonth, pendingImportedEntries);
    pendingImportedEntries = [];
    importerTextarea.value = '';
    importerPreviewBox.classList.add('is-hidden');
    importerConfirmBtn.disabled = true;
    importerPanel.classList.add('is-hidden');
    prevSimCustomized = false;
    showStatus(`${count} lançamento(s) importados em ${MONTH_FULL_NAMES[selectedMonth - 1]}/${selectedYear}.`);
    render();
  });

  // Backup JSON & CSV Exports & Print PDF
  backupExportBtn.addEventListener('click', () => {
    const json = store.exportBackupJson();
    triggerDownload(
      `backup-consolidador-${new Date().toISOString().slice(0, 10)}.json`,
      json,
      'application/json;charset=utf-8'
    );
    showStatus('Backup completo em JSON exportado.');
  });

  backupImportInput.addEventListener('change', (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const res = store.importBackupJson(String(reader.result || ''));
        prevSimCustomized = false;
        showStatus(`Backup restaurado com sucesso (${res.clientsCount} cliente(s)).`);
        render();
      } catch (err) {
        showStatus(`Erro ao restaurar backup: ${err.message}`);
      }
    };
    reader.readAsText(file, 'UTF-8');
    backupImportInput.value = '';
  });

  exportCsvMonthBtn.addEventListener('click', () => {
    if (!lastMonthSummary) return;
    const active = store.getActiveClient();
    const csv = exportMonthToCsv(lastMonthSummary, {
      clientName: active?.name || '',
      year: selectedYear,
      monthLabel: MONTH_FULL_NAMES[selectedMonth - 1]
    });
    triggerDownload(
      `carteira-${selectedYear}-${String(selectedMonth).padStart(2, '0')}.csv`,
      csv,
      'text/csv;charset=utf-8'
    );
  });

  exportCsvYearBtn.addEventListener('click', () => {
    if (!lastAnnualSummary) return;
    const active = store.getActiveClient();
    const csv = exportYearToCsv(lastAnnualSummary, {
      clientName: active?.name || '',
      year: selectedYear
    });
    triggerDownload(`historico-anual-${selectedYear}.csv`, csv, 'text/csv;charset=utf-8');
  });

  printReportBtn.addEventListener('click', () => {
    window.print();
  });

  // Previdência simulator live inputs
  for (const inputEl of [simPrevValor, simPrevRetorno, simPrevTaxaAtual, simPrevTaxaNova]) {
    inputEl.addEventListener('input', () => {
      prevSimCustomized = true;
      updatePrevidenciaSimulationTable();
    });
  }

  // Entry Form submit/cancel
  entryCancelBtn.addEventListener('click', resetEntryForm);

  entryForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const instituicao = entryInstituicao.value.trim();
    const fundo = entryFundo.value.trim();
    const classe = entryClasse.value;
    const tributacao = entryTributacao.value;
    const regimeIrPrevidencia = entryRegimeIr.value || null;
    const liquidez = entryLiquidez.value.trim();
    const valor = parseLocaleNumber(entryValor.value);
    const retornoPct = parseLocaleNumber(entryRetorno.value);
    const taxaAdminParsed = entryTaxaAdm.value.trim() ? parseLocaleNumber(entryTaxaAdm.value) : null;
    const movParsed = entryMovimentacao.value.trim()
      ? parseLocaleNumber(entryMovimentacao.value)
      : 0;

    if (!instituicao) {
      showFormError('Informe a Instituição (Banco).');
      return;
    }
    if (!fundo) {
      showFormError('Informe o nome do Fundo ou Ativo.');
      return;
    }
    if (!Number.isFinite(valor) || valor < 0) {
      showFormError('Informe um Valor (R$) válido (maior ou igual a zero).');
      return;
    }
    if (!Number.isFinite(retornoPct)) {
      showFormError('Informe um Retorno (%) numérico válido (ex.: 1,15 ou -0,80).');
      return;
    }
    if (taxaAdminParsed !== null && (!Number.isFinite(taxaAdminParsed) || taxaAdminParsed < 0)) {
      showFormError('Taxa de administração inválida.');
      return;
    }
    if (!Number.isFinite(movParsed)) {
      showFormError('Movimentação líquida inválida.');
      return;
    }

    const payload = {
      instituicao,
      fundo,
      classe,
      tributacao,
      regimeIrPrevidencia,
      taxaAdminPct: taxaAdminParsed,
      liquidez,
      movimentacaoLiquida: movParsed,
      valor,
      retornoPct
    };

    if (editingEntryId) {
      store.updateEntry(selectedYear, selectedMonth, editingEntryId, payload);
    } else {
      store.addEntry(selectedYear, selectedMonth, payload);
    }

    prevSimCustomized = false;
    resetEntryForm();
    render();
  });

  // Masks on all numeric inputs
  attachNumericMask(entryValor, { allowNegative: false, minDecimals: 2, maxDecimals: 2 });
  attachNumericMask(entryRetorno, { allowNegative: true, minDecimals: 2, maxDecimals: 4 });
  attachNumericMask(entryTaxaAdm, { allowNegative: false, minDecimals: 2, maxDecimals: 2 });
  attachNumericMask(entryMovimentacao, { allowNegative: true, minDecimals: 2, maxDecimals: 2 });
  attachNumericMask(benchmarkCdiInput, { allowNegative: true, minDecimals: 2, maxDecimals: 4 });
  attachNumericMask(benchmarkIpcaInput, { allowNegative: true, minDecimals: 2, maxDecimals: 4 });
  attachNumericMask(concentrationLimitInput, { allowNegative: false, minDecimals: 0, maxDecimals: 2 });
  attachNumericMask(simPrevValor, { allowNegative: false, minDecimals: 2, maxDecimals: 2 });
  attachNumericMask(simPrevRetorno, { allowNegative: true, minDecimals: 2, maxDecimals: 2 });
  attachNumericMask(simPrevTaxaAtual, { allowNegative: false, minDecimals: 2, maxDecimals: 2 });
  attachNumericMask(simPrevTaxaNova, { allowNegative: false, minDecimals: 2, maxDecimals: 2 });

  render();
}

if (typeof document !== 'undefined') {
  initApp();
}
