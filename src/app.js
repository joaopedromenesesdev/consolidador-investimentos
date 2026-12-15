import {
  consolidarMes,
  consolidarAno,
  simularImpactoTaxaAdmin,
  DEFAULT_CLASSES,
  DEFAULT_TIPOS_ATIVO,
  VALID_TRIBUTACOES
} from './domain/calculator.js';
import { createPortfolioStore } from './domain/storage.js';
import { parseTabularPortfolio } from './domain/importer.js';
import { parseUploadedFile } from './domain/file-parsers.js';
import { readPdfDocument } from './pdf-reader.js';
import { parseBankPdfReport } from './domain/bank-pdf-parsers.js';
import {
  extractEntriesFromRows,
  summarizeConsolidatedBatch
} from './domain/bank-profiles.js';
import {
  formatBRL,
  formatPercentPair,
  formatSignedPp,
  formatSignedBps,
  formatPctCdi,
  renderTaxPieSvg,
  renderExecutiveReportHtml
} from './domain/report.js';

async function inflateWithBrowserStream(bytes, format) {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('Seu navegador não suporta descompressão nativa (DecompressionStream).');
  }
  const ds = new DecompressionStream(format);
  const writer = ds.writable.getWriter();
  writer.write(bytes);
  writer.close();
  const buf = await new Response(ds.readable).arrayBuffer();
  return new Uint8Array(buf);
}

const BROWSER_DECOMPRESSORS = {
  inflateRaw: (bytes) => inflateWithBrowserStream(bytes, 'deflate-raw'),
  inflateZlib: (bytes) => inflateWithBrowserStream(bytes, 'deflate')
};

export { formatBRL, formatPercentPair, formatSignedPp, formatSignedBps, formatPctCdi };

export const MONTH_SHORT_NAMES = [
  'Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun',
  'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'
];

export const MONTH_FULL_NAMES = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'
];

export const DEFAULT_INSTITUICOES = Object.freeze([
  'XP',
  'BTG',
  'Safra',
  'Itaú',
  'Bradesco',
  'Caixa',
  'Santander',
  'Santander Corretora',
  'Banco do Brasil',
  'C6',
  'Inter',
  'NU'
]);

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

  const executivePrintReport = document.getElementById('executive-print-report');

  if (typeof window !== 'undefined' && window.location?.search?.includes('demo=1')) {
    store.loadSamplePortfolio(selectedYear, selectedMonth);
  }

  const clientSelect = document.getElementById('client-select');
  const newClientBtn = document.getElementById('new-client-btn');
  const renameClientBtn = document.getElementById('rename-client-btn');
  const deleteClientBtn = document.getElementById('delete-client-btn');
  const yearSelect = document.getElementById('year-select');
  const monthSelect = document.getElementById('month-select');
  const loadSampleBtn = document.getElementById('load-sample-btn');
  const backupExportBtn = document.getElementById('backup-export-btn');
  const printReportBtn = document.getElementById('print-report-btn');

  const benchmarkCdiInput = document.getElementById('benchmark-cdi');
  const benchmarkIpcaInput = document.getElementById('benchmark-ipca');
  const grossupIrSelect = document.getElementById('grossup-ir-select');
  const statusBanner = document.getElementById('status-banner');

  const clientEditorForm = document.getElementById('client-editor-form');
  const clientEditorLabel = document.getElementById('client-editor-label');
  const clientEditorInput = document.getElementById('client-editor-input');
  const clientEditorCancel = document.getElementById('client-editor-cancel');

  const kpiPatrimonio = document.getElementById('kpi-patrimonio');
  const kpiContagemPatrimonio = document.getElementById('kpi-contagem-patrimonio');
  const kpiMonthXrayToggle = document.getElementById('kpi-month-xray-toggle');
  const kpiRendimento2 = document.getElementById('kpi-rendimento-2');
  const kpiRendimento4 = document.getElementById('kpi-rendimento-4');
  const kpiContagem = document.getElementById('kpi-contagem');
  const kpiPctCdi = document.getElementById('kpi-pct-cdi');
  const kpiAlphaCdi = document.getElementById('kpi-alpha-cdi');
  const kpiRetornoReal = document.getElementById('kpi-retorno-real');
  const kpiBenchRef = document.getElementById('kpi-bench-ref');
  const taxIsentoPct = document.getElementById('tax-isento-pct');
  const taxIsentoDetail = document.getElementById('tax-isento-detail');
  const taxTributavelPct = document.getElementById('tax-tributavel-pct');
  const taxTributavelDetail = document.getElementById('tax-tributavel-detail');
  const taxPieWrap = document.getElementById('tax-pie-wrap');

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

  const importerPanel = document.getElementById('importer-panel');
  const importTabMulti = document.getElementById('import-tab-multi');
  const importTabPaste = document.getElementById('import-tab-paste');
  const importMultiView = document.getElementById('import-multi-view');
  const importPasteView = document.getElementById('import-paste-view');
  const importBankCount = document.getElementById('import-bank-count');
  const importBankDec = document.getElementById('import-bank-dec');
  const importBankInc = document.getElementById('import-bank-inc');
  const importBulkPdfInput = document.getElementById('import-bulk-pdf-input');
  const importClearSlotsBtn = document.getElementById('import-clear-slots-btn');
  const importSlotsGrid = document.getElementById('import-slots-grid');
  const multiImportReview = document.getElementById('multi-import-review');
  const multiImportTotalSummary = document.getElementById('multi-import-total-summary');
  const multiImportBankBreakdown = document.getElementById('multi-import-bank-breakdown');
  const multiImportInferredNote = document.getElementById('multi-import-inferred-note');
  const multiImportMetaBar = document.getElementById('multi-import-meta-bar');
  const multiImportReviewTbody = document.getElementById('multi-import-review-tbody');
  const multiImportMode = document.getElementById('multi-import-mode');
  const multiImportConfirmBtn = document.getElementById('multi-import-confirm-btn');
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
  const classesDatalist = document.getElementById('classes-datalist');
  const entryTipoAtivo = document.getElementById('entry-tipo-ativo');
  const tiposAtivoDatalist = document.getElementById('tipos-ativo-datalist');
  const entryValor = document.getElementById('entry-valor');
  const entryRetorno = document.getElementById('entry-retorno');
  const entryTributacao = document.getElementById('entry-tributacao');
  const entrySubmitBtn = document.getElementById('entry-submit-btn');
  const entryCancelBtn = document.getElementById('entry-cancel-btn');
  const formError = document.getElementById('form-error');
  const entriesTbody = document.getElementById('entries-tbody');
  const entriesTfoot = document.getElementById('entries-tfoot');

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
    entryClasse.value = '';
    entryTipoAtivo.value = '';
    entryTributacao.value = 'Tributado';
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
  }

  function renderInstitutionSuggestions(activeClientId) {
    const bankSuggestions = [...DEFAULT_INSTITUICOES];
    const bankSeen = new Set(bankSuggestions.map((b) => b.toLowerCase()));
    for (const bank of store.getUniqueInstitutions(activeClientId)) {
      if (!bankSeen.has(bank.toLowerCase())) {
        bankSeen.add(bank.toLowerCase());
        bankSuggestions.push(bank);
      }
    }
    instituicoesDatalist.innerHTML = '';
    for (const bank of bankSuggestions) {
      const opt = document.createElement('option');
      opt.value = bank;
      instituicoesDatalist.appendChild(opt);
    }

    const classSuggestions = [...DEFAULT_CLASSES];
    const classSeen = new Set(classSuggestions.map((c) => c.toLowerCase()));
    for (const cls of store.getUniqueClasses(activeClientId)) {
      if (!classSeen.has(cls.toLowerCase())) {
        classSeen.add(cls.toLowerCase());
        classSuggestions.push(cls);
      }
    }
    classesDatalist.innerHTML = '';
    for (const cls of classSuggestions) {
      const opt = document.createElement('option');
      opt.value = cls;
      classesDatalist.appendChild(opt);
    }

    const tipoSuggestions = [...DEFAULT_TIPOS_ATIVO];
    const tipoSeen = new Set(tipoSuggestions.map((t) => t.toLowerCase()));
    for (const tipo of store.getUniqueTiposAtivo(activeClientId)) {
      if (!tipoSeen.has(tipo.toLowerCase())) {
        tipoSeen.add(tipo.toLowerCase());
        tipoSuggestions.push(tipo);
      }
    }
    tiposAtivoDatalist.innerHTML = '';
    for (const tipo of tipoSuggestions) {
      const opt = document.createElement('option');
      opt.value = tipo;
      tiposAtivoDatalist.appendChild(opt);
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
    const prevItens = resumo.itens.filter(
      (item) =>
        item.classe.toLowerCase() === 'previdência' ||
        (item.tipoAtivo && item.tipoAtivo.toLowerCase() === 'previdência') ||
        item.tributacao === 'PGBL' ||
        item.tributacao === 'VGBL'
    );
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

    const numBancos = resumo.instituicoes.length;
    const numFundos = resumo.itens.length;
    const bancoLabel = numBancos === 1 ? '1 banco' : `${numBancos} bancos`;
    const fundoLabel = numFundos === 1 ? '1 fundo' : `${numFundos} fundos`;

    kpiPatrimonio.textContent = formatBRL(resumo.patrimonioTotal);
    kpiContagemPatrimonio.textContent = `${bancoLabel} · ${fundoLabel}`;

    kpiRendimento2.textContent = pct.short;
    kpiRendimento2.className = `kpi-value ${signClassTotal}`.trim();
    kpiRendimento4.textContent = `(${pct.exact})`;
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

    const tax = resumo.tributacaoResumo || {
      patrimonioIsento: 0,
      isentoPct: 0,
      quantidadeIsentos: 0,
      patrimonioTributavel: 0,
      tributavelPct: 0,
      quantidadeTributaveis: 0
    };
    const isentoAtivosLabel = tax.quantidadeIsentos === 1 ? '1 ativo' : `${tax.quantidadeIsentos} ativos`;
    const tribAtivosLabel = tax.quantidadeTributaveis === 1 ? '1 ativo' : `${tax.quantidadeTributaveis} ativos`;
    taxIsentoPct.textContent = formatPercentPair(tax.isentoPct).short;
    taxIsentoDetail.textContent = `${formatBRL(tax.patrimonioIsento)} · ${isentoAtivosLabel}`;
    taxTributavelPct.textContent = formatPercentPair(tax.tributavelPct).short;
    taxTributavelDetail.textContent = `${formatBRL(tax.patrimonioTributavel)} · ${tribAtivosLabel}`;
    taxPieWrap.innerHTML = renderTaxPieSvg(tax, { theme: 'dark', size: 74 });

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
        if (item.tipoAtivo && item.tipoAtivo.toLowerCase() !== item.classe.toLowerCase()) {
          addTag(item.tipoAtivo, item.isento && item.tributacao !== 'Isento' ? 'tag-exempt' : '');
        }
        if (item.tributacao !== 'Tributado') {
          addTag(item.tributacao, item.tributacao === 'Isento' ? 'tag-exempt' : '');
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
          entryTipoAtivo.value = item.tipoAtivo || '';
          entryValor.value = formatNumberForInput(item.valor, { minDecimals: 2, maxDecimals: 2 });
          entryRetorno.value = formatNumberForInput(item.retornoPct, {
            allowNegative: true,
            minDecimals: 2,
            maxDecimals: 4
          });
          entryTributacao.value = item.tributacao;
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

    // Consolidado por Instituição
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

        tr.appendChild(createTextCell(inst.instituicao));
        tr.appendChild(createTextCell(String(inst.quantidadeFundos), 'num'));
        tr.appendChild(createTextCell(formatBRL(inst.patrimonioTotal), 'num'));
        tr.appendChild(createTextCell(instPeso.short, 'num'));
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

  function renderExecutivePrint(activeClient) {
    if (!executivePrintReport || !lastMonthSummary || !lastAnnualSummary) return;
    const config = store.getConfig();
    executivePrintReport.innerHTML = renderExecutiveReportHtml({
      clientName: activeClient.name,
      year: selectedYear,
      month: selectedMonth,
      generatedDate: new Date().toLocaleDateString('pt-BR'),
      resumoMes: lastMonthSummary,
      resumoAno: lastAnnualSummary,
      aliquotaIrPct: config.aliquotaIrPct
    });
  }

  function render() {
    const activeClient = store.getActiveClient();
    if (!activeClient) return;
    renderTopSelectors(activeClient);
    renderParamsBar();
    renderInstitutionSuggestions(activeClient.id);
    renderMonthSection(activeClient.id);
    renderAnnualSection(activeClient.id);
    renderExecutivePrint(activeClient);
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

  // Multi-bank Importer & CSV/TSV Paste Importer
  let slotSeq = 1;
  let reviewItemSeq = 1;
  let importSlots = [];

  function createEmptySlot() {
    const slot = {
      id: `slot_${slotSeq}`,
      instituicao: '',
      fileName: '',
      fileKind: '',
      pdfEngine: '',
      bankType: '',
      bankLabel: '',
      refDate: null,
      refMonth: null,
      refYear: null,
      benchmarks: null,
      checksum: null,
      clientName: null,
      sheets: [],
      selectedSheetIndex: 0,
      pages: [],
      rawLines: [],
      headers: [],
      detectedMap: null,
      columnOverride: null,
      showMapper: false,
      showPdfPaste: false,
      pdfPasteText: '',
      warnings: [],
      entries: []
    };
    slotSeq += 1;
    return slot;
  }

  function setImportSlotCount(desiredCount) {
    const count = Math.max(1, Math.min(20, Math.floor(Number(desiredCount) || 1)));
    importBankCount.value = String(count);
    while (importSlots.length < count) {
      importSlots.push(createEmptySlot());
    }
    if (importSlots.length > count) {
      importSlots = importSlots.slice(0, count);
    }
    renderMultiImportUI();
  }

  function tagReviewEntries(rawEntries, slotId) {
    return rawEntries.map((item) => {
      const tagged = {
        ...item,
        _rowId: `rev_${reviewItemSeq}`,
        _slotId: slotId
      };
      reviewItemSeq += 1;
      return tagged;
    });
  }

  function reprocessSlot(slot) {
    if (!slot.fileKind && !slot.pdfPasteText.trim()) {
      slot.entries = [];
      return;
    }

    const instName = slot.instituicao.trim();
    if (slot.fileKind === 'xlsx' || slot.fileKind === 'csv') {
      const sheet = slot.sheets[slot.selectedSheetIndex] || slot.sheets[0];
      const rows = sheet ? sheet.rows : [];
      const extracted = extractEntriesFromRows(rows, {
        instituicao: instName,
        columnOverride: slot.columnOverride
      });
      slot.headers = extracted.headers;
      slot.detectedMap = extracted.effectiveMap;
      slot.warnings = extracted.warnings;
      slot.entries = tagReviewEntries(extracted.entries, slot.id);
    } else if (slot.fileKind === 'pdf' || slot.pdfPasteText.trim()) {
      const sourceInput = slot.pdfPasteText.trim()
        ? slot.pdfPasteText.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n')
        : slot.pages && slot.pages.length > 0
          ? slot.pages
          : slot.rawLines;

      const report = parseBankPdfReport(sourceInput, {
        instituicao: instName
      });

      if (!slot.instituicao.trim() && report.instituicao) {
        slot.instituicao = report.instituicao;
      }
      slot.bankType = report.bankType || '';
      slot.bankLabel = report.bankLabel || '';
      slot.refDate = report.refDate || null;
      slot.refMonth = report.refMonth || null;
      slot.refYear = report.refYear || null;
      slot.benchmarks = report.benchmarks || null;
      slot.checksum = report.checksum || null;
      slot.clientName = report.clientName || null;
      slot.warnings = report.warnings || [];
      slot.entries = tagReviewEntries(report.entries || [], slot.id);
    }
  }

  async function loadPdfFileIntoSlot(slot, file) {
    const buffer = await file.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    const isPdf =
      file.name.toLowerCase().endsWith('.pdf') ||
      (bytes.length >= 4 && bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46);

    const parsed = isPdf
      ? await readPdfDocument(bytes, { decompressors: BROWSER_DECOMPRESSORS })
      : await parseUploadedFile({ name: file.name, bytes }, BROWSER_DECOMPRESSORS);

    slot.fileName = file.name;
    slot.fileKind = parsed.kind;
    slot.pdfEngine = parsed.engine || '';
    slot.columnOverride = null;
    slot.selectedSheetIndex = 0;
    slot.pdfPasteText = '';
    if (parsed.kind === 'xlsx' || parsed.kind === 'csv') {
      slot.sheets = parsed.sheets || [];
      slot.pages = [];
      slot.rawLines = [];
      slot.showPdfPaste = false;
    } else if (parsed.kind === 'pdf') {
      slot.sheets = [];
      slot.pages = parsed.pages || [];
      slot.rawLines = parsed.lines || [];
      slot.showPdfPaste = Boolean(parsed.isLowConfidence || parsed.lines.length === 0);
    }

    reprocessSlot(slot);

    // Fallback: auto-fill institution name from filename only if content detection didn't recognize it
    if (!slot.instituicao) {
      const lowerFile = file.name.toLowerCase();
      const matchedBank = DEFAULT_INSTITUICOES.find((b) =>
        lowerFile.includes(b.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''))
      );
      if (matchedBank) {
        slot.instituicao = matchedBank;
        reprocessSlot(slot);
      }
    }

    if (parsed.warnings && parsed.warnings.length > 0) {
      slot.warnings = [...parsed.warnings, ...slot.warnings];
    }
  }

  function collectAllReviewEntries() {
    const all = [];
    for (const slot of importSlots) {
      for (const entry of slot.entries) {
        all.push(entry);
      }
    }
    return all;
  }

  function updateReviewSummaryOnly() {
    const allEntries = collectAllReviewEntries();
    const hasEntries = allEntries.length > 0;
    multiImportReview.classList.toggle('is-hidden', !hasEntries);
    multiImportConfirmBtn.disabled = !hasEntries;

    if (!hasEntries) return;

    const summary = summarizeConsolidatedBatch(allEntries);
    const instLabel = summary.totalInstituicoes === 1 ? '1 instituição' : `${summary.totalInstituicoes} instituições`;
    const ativoLabel = summary.totalAtivos === 1 ? '1 ativo' : `${summary.totalAtivos} ativos`;
    multiImportTotalSummary.textContent = `Patrimônio Total Somado: ${formatBRL(summary.total)} · ${instLabel} · ${ativoLabel}`;

    multiImportBankBreakdown.textContent = summary.porInstituicao
      .map((g) => `${g.instituicao}: ${formatBRL(g.total)} (${g.count})`)
      .join(' · ');

    if (summary.inferredReturnCount > 0) {
      multiImportInferredNote.classList.remove('is-hidden');
      multiImportInferredNote.textContent =
        `${summary.inferredReturnCount} ativo(s) sem retorno no arquivo preenchido(s) com 0,00% (destacados para revisão).`;
    } else {
      multiImportInferredNote.classList.add('is-hidden');
      multiImportInferredNote.textContent = '';
    }

    // Meta bar: detected dates, client, and benchmarks across uploaded PDFs
    if (multiImportMetaBar) {
      const loadedSlots = importSlots.filter((s) => s.entries.length > 0);
      const refPeriods = [];
      const cdiCandidates = [];
      const ipcaCandidates = [];
      let detectedClientName = null;

      for (const s of loadedSlots) {
        if (s.refMonth && s.refYear) {
          refPeriods.push({ month: s.refMonth, year: s.refYear, refDate: s.refDate, bank: s.instituicao || s.bankLabel });
        }
        if (s.benchmarks && Number.isFinite(s.benchmarks.cdiPct)) {
          cdiCandidates.push({ val: s.benchmarks.cdiPct, bank: s.instituicao });
        }
        if (s.benchmarks && Number.isFinite(s.benchmarks.ipcaPct)) {
          ipcaCandidates.push({ val: s.benchmarks.ipcaPct, bank: s.instituicao });
        }
        if (!detectedClientName && s.clientName) {
          detectedClientName = s.clientName;
        }
      }

      const infoParts = [];
      if (detectedClientName) infoParts.push(`Cliente no PDF: ${detectedClientName}`);
      const primaryRef = refPeriods[0] || null;
      if (primaryRef) {
        infoParts.push(`Referência detectada: ${MONTH_SHORT_NAMES[primaryRef.month - 1]}/${primaryRef.year}`);
      }
      if (cdiCandidates.length > 0) {
        infoParts.push(`CDI detectado: ${formatPercentPair(cdiCandidates[0].val).short}`);
      }
      if (ipcaCandidates.length > 0) {
        const distinctIpca = [...new Set(ipcaCandidates.map((x) => x.val))];
        const ipcaText = distinctIpca.map((v) => formatPercentPair(v).short).join(' / ');
        infoParts.push(`IPCA detectado: ${ipcaText}${distinctIpca.length > 1 ? ' (divergente entre bancos)' : ''}`);
      }

      if (infoParts.length === 0) {
        multiImportMetaBar.classList.add('is-hidden');
        multiImportMetaBar.innerHTML = '';
      } else {
        multiImportMetaBar.classList.remove('is-hidden');
        multiImportMetaBar.innerHTML = '';

        const textSpan = document.createElement('span');
        textSpan.className = 'mono';
        textSpan.textContent = infoParts.join(' · ');
        multiImportMetaBar.appendChild(textSpan);

        const actionsDiv = document.createElement('div');
        actionsDiv.className = 'review-meta-actions';

        if (primaryRef && (primaryRef.year !== selectedYear || primaryRef.month !== selectedMonth)) {
          const goRefBtn = document.createElement('button');
          goRefBtn.type = 'button';
          goRefBtn.className = 'btn btn-sm';
          goRefBtn.textContent = `Mudar mês para ${MONTH_SHORT_NAMES[primaryRef.month - 1]}/${primaryRef.year}`;
          goRefBtn.addEventListener('click', () => {
            selectedYear = primaryRef.year;
            selectedMonth = primaryRef.month;
            render();
            updateReviewSummaryOnly();
            showStatus(`Mês de destino alterado para ${MONTH_FULL_NAMES[selectedMonth - 1]}/${selectedYear}.`);
          });
          actionsDiv.appendChild(goRefBtn);
        }

        if (cdiCandidates.length > 0 || ipcaCandidates.length > 0) {
          const applyBenchBtn = document.createElement('button');
          applyBenchBtn.type = 'button';
          applyBenchBtn.className = 'btn btn-sm';
          applyBenchBtn.textContent = 'Aplicar CDI/IPCA detectados';
          applyBenchBtn.addEventListener('click', () => {
            const currentBench = store.getBenchmark(selectedYear, selectedMonth);
            const nextCdi = cdiCandidates.length > 0 ? cdiCandidates[0].val : currentBench.cdiPct;
            const nextIpca = ipcaCandidates.length > 0 ? ipcaCandidates[0].val : currentBench.ipcaPct;
            store.setBenchmark(selectedYear, selectedMonth, { cdiPct: nextCdi, ipcaPct: nextIpca });
            render();
            showStatus(
              `Benchmarks de ${MONTH_FULL_NAMES[selectedMonth - 1]}/${selectedYear} atualizados: CDI ${formatPercentPair(nextCdi).short} · IPCA ${formatPercentPair(nextIpca).short}.`
            );
          });
          actionsDiv.appendChild(applyBenchBtn);
        }

        if (actionsDiv.childNodes.length > 0) {
          multiImportMetaBar.appendChild(actionsDiv);
        }
      }
    }
  }

  function renderMultiImportReviewTable() {
    const allEntries = collectAllReviewEntries();
    updateReviewSummaryOnly();
    multiImportReviewTbody.innerHTML = '';

    for (const entry of allEntries) {
      const tr = document.createElement('tr');

      // Instituição
      const instTd = document.createElement('td');
      const instInput = document.createElement('input');
      instInput.type = 'text';
      instInput.className = 'review-input';
      instInput.setAttribute('list', 'instituicoes-datalist');
      instInput.placeholder = 'Banco';
      instInput.value = entry.instituicao || '';
      instInput.addEventListener('change', () => {
        entry.instituicao = instInput.value.trim();
        updateReviewSummaryOnly();
      });
      instTd.appendChild(instInput);
      tr.appendChild(instTd);

      // Fundo / Ativo
      const fundoTd = document.createElement('td');
      const fundoInput = document.createElement('input');
      fundoInput.type = 'text';
      fundoInput.className = 'review-input';
      fundoInput.value = entry.fundo || '';
      fundoInput.addEventListener('change', () => {
        entry.fundo = fundoInput.value.trim();
      });
      fundoTd.appendChild(fundoInput);
      tr.appendChild(fundoTd);

      // Classe de Ativo
      const classeTd = document.createElement('td');
      const classeInput = document.createElement('input');
      classeInput.type = 'text';
      classeInput.className = 'review-input';
      classeInput.setAttribute('list', 'classes-datalist');
      classeInput.value = entry.classe || '';
      classeInput.addEventListener('change', () => {
        entry.classe = classeInput.value.trim() || 'Pós fixado';
      });
      classeTd.appendChild(classeInput);
      tr.appendChild(classeTd);

      // Tipo de Ativo
      const tipoTd = document.createElement('td');
      const tipoInput = document.createElement('input');
      tipoInput.type = 'text';
      tipoInput.className = 'review-input';
      tipoInput.setAttribute('list', 'tipos-ativo-datalist');
      tipoInput.value = entry.tipoAtivo || '';
      tipoInput.addEventListener('change', () => {
        entry.tipoAtivo = tipoInput.value.trim();
      });
      tipoTd.appendChild(tipoInput);
      tr.appendChild(tipoTd);

      // Tributação
      const tribTd = document.createElement('td');
      const tribSelect = document.createElement('select');
      tribSelect.className = 'review-input';
      for (const optVal of VALID_TRIBUTACOES) {
        const opt = document.createElement('option');
        opt.value = optVal;
        opt.textContent = optVal;
        if (optVal === entry.tributacao) opt.selected = true;
        tribSelect.appendChild(opt);
      }
      tribSelect.addEventListener('change', () => {
        entry.tributacao = tribSelect.value;
      });
      tribTd.appendChild(tribSelect);
      tr.appendChild(tribTd);

      // Valor (R$)
      const valTd = document.createElement('td');
      valTd.className = 'num';
      const valInput = document.createElement('input');
      valInput.type = 'text';
      valInput.inputMode = 'decimal';
      valInput.className = 'review-input review-input-num';
      valInput.value = formatNumberForInput(entry.valor, { minDecimals: 2, maxDecimals: 2 });
      attachNumericMask(valInput, { allowNegative: false, minDecimals: 2, maxDecimals: 2 });
      valInput.addEventListener('change', () => {
        const parsed = parseLocaleNumber(valInput.value);
        if (Number.isFinite(parsed) && parsed >= 0) {
          entry.valor = parsed;
          updateReviewSummaryOnly();
        }
      });
      valTd.appendChild(valInput);
      tr.appendChild(valTd);

      // Retorno (%)
      const retTd = document.createElement('td');
      retTd.className = 'num';
      const retInput = document.createElement('input');
      retInput.type = 'text';
      retInput.inputMode = 'decimal';
      retInput.className = `review-input review-input-num ${entry.retornoInferido ? 'is-inferred' : ''}`.trim();
      retInput.value = formatNumberForInput(entry.retornoPct, {
        allowNegative: true,
        minDecimals: 2,
        maxDecimals: 4
      });
      attachNumericMask(retInput, { allowNegative: true, minDecimals: 2, maxDecimals: 4 });
      retInput.addEventListener('change', () => {
        const parsed = parseLocaleNumber(retInput.value);
        if (Number.isFinite(parsed)) {
          entry.retornoPct = parsed;
          entry.retornoInferido = false;
          retInput.classList.remove('is-inferred');
          updateReviewSummaryOnly();
        }
      });
      retTd.appendChild(retInput);
      tr.appendChild(retTd);

      // Remover linha
      const actTd = document.createElement('td');
      actTd.className = 'actions-col';
      const rmBtn = document.createElement('button');
      rmBtn.type = 'button';
      rmBtn.className = 'btn btn-sm btn-danger';
      rmBtn.textContent = '×';
      rmBtn.title = 'Remover ativo desta importação';
      rmBtn.addEventListener('click', () => {
        const owner = importSlots.find((s) => s.id === entry._slotId);
        if (owner) {
          owner.entries = owner.entries.filter((e) => e._rowId !== entry._rowId);
        }
        renderMultiImportUI();
      });
      actTd.appendChild(rmBtn);
      tr.appendChild(actTd);

      multiImportReviewTbody.appendChild(tr);
    }
  }

  function renderSlotMapper(slot) {
    const box = document.createElement('div');
    box.className = 'slot-mapper-box';

    if (slot.sheets.length > 1) {
      const sheetLabel = document.createElement('label');
      sheetLabel.textContent = 'Aba da planilha';
      const sheetSel = document.createElement('select');
      slot.sheets.forEach((sh, idx) => {
        const opt = document.createElement('option');
        opt.value = String(idx);
        opt.textContent = sh.name;
        if (idx === slot.selectedSheetIndex) opt.selected = true;
        sheetSel.appendChild(opt);
      });
      sheetSel.addEventListener('change', () => {
        slot.selectedSheetIndex = Number(sheetSel.value) || 0;
        slot.columnOverride = null;
        reprocessSlot(slot);
        renderMultiImportUI();
      });
      sheetLabel.appendChild(sheetSel);
      box.appendChild(sheetLabel);
    }

    const colFields = [
      { key: 'fundoCol', label: 'Coluna: Ativo / Fundo' },
      { key: 'valorCol', label: 'Coluna: Valor (R$)' },
      { key: 'retornoCol', label: 'Coluna: Retorno (%)' },
      { key: 'classeCol', label: 'Coluna: Classe' },
      { key: 'tipoAtivoCol', label: 'Coluna: Tipo de Ativo' },
      { key: 'tributacaoCol', label: 'Coluna: Tributação' }
    ];

    const currentMap = slot.detectedMap || {};
    for (const cf of colFields) {
      const lbl = document.createElement('label');
      lbl.textContent = cf.label;
      const sel = document.createElement('select');

      const noneOpt = document.createElement('option');
      noneOpt.value = '-1';
      noneOpt.textContent = '— Auto / Nenhuma —';
      sel.appendChild(noneOpt);

      slot.headers.forEach((headerName, idx) => {
        const opt = document.createElement('option');
        opt.value = String(idx);
        opt.textContent = `${idx + 1}: ${headerName}`;
        if (currentMap[cf.key] === idx) opt.selected = true;
        sel.appendChild(opt);
      });

      sel.addEventListener('change', () => {
        const nextOverride = { ...(slot.columnOverride || currentMap), [cf.key]: Number(sel.value) };
        slot.columnOverride = nextOverride;
        reprocessSlot(slot);
        renderMultiImportUI();
      });

      lbl.appendChild(sel);
      box.appendChild(lbl);
    }

    return box;
  }

  function renderMultiImportSlots() {
    importSlotsGrid.innerHTML = '';

    importSlots.forEach((slot, index) => {
      const card = document.createElement('div');
      card.className = `import-slot-card ${slot.entries.length > 0 ? 'is-loaded' : ''}`.trim();

      const head = document.createElement('div');
      head.className = 'import-slot-head';

      const idxSpan = document.createElement('span');
      idxSpan.className = 'import-slot-index';
      idxSpan.textContent = `Instituição #${index + 1}`;
      head.appendChild(idxSpan);

      const statusSpan = document.createElement('span');
      statusSpan.className = 'import-slot-status mono';
      if (slot.entries.length > 0) {
        const sumSlot = summarizeConsolidatedBatch(slot.entries);
        statusSpan.textContent = `${slot.entries.length} ativo(s) · ${formatBRL(sumSlot.total)}`;
        statusSpan.classList.add('is-positive');
      } else if (slot.fileName) {
        statusSpan.textContent = 'PDF carregado (revisar)';
      } else {
        statusSpan.textContent = 'Aguardando PDF';
      }
      head.appendChild(statusSpan);
      card.appendChild(head);

      const controls = document.createElement('div');
      controls.className = 'import-slot-controls';

      const bankField = document.createElement('label');
      bankField.className = 'field-stack';
      const bankLbl = document.createElement('span');
      bankLbl.className = 'label-muted';
      bankLbl.textContent = 'Instituição Bancária';
      const bankInput = document.createElement('input');
      bankInput.type = 'text';
      bankInput.setAttribute('list', 'instituicoes-datalist');
      bankInput.placeholder = 'Ex.: BTG, XP, Safra, Itaú';
      bankInput.value = slot.instituicao;
      bankInput.addEventListener('change', () => {
        slot.instituicao = bankInput.value.trim();
        if (slot.fileKind || slot.pdfPasteText.trim()) {
          reprocessSlot(slot);
          renderMultiImportUI();
        }
      });
      bankField.appendChild(bankLbl);
      bankField.appendChild(bankInput);
      controls.appendChild(bankField);

      const fileInputId = `slot-file-${slot.id}`;
      const uploadLabel = document.createElement('label');
      uploadLabel.className = 'btn btn-sm file-btn';
      uploadLabel.setAttribute('for', fileInputId);
      uploadLabel.textContent = slot.fileName ? 'Trocar PDF' : 'Upload relatório PDF';

      const fileInput = document.createElement('input');
      fileInput.id = fileInputId;
      fileInput.type = 'file';
      fileInput.accept = '.pdf,application/pdf';
      fileInput.className = 'sr-only';
      fileInput.addEventListener('change', async (event) => {
        const file = event.target.files?.[0];
        if (!file) return;
        try {
          await loadPdfFileIntoSlot(slot, file);
        } catch (err) {
          slot.fileName = file.name;
          slot.warnings = [`Erro ao ler arquivo: ${err.message}`];
          slot.entries = [];
        }
        fileInput.value = '';
        renderMultiImportUI();
      });
      uploadLabel.appendChild(fileInput);
      controls.appendChild(uploadLabel);
      card.appendChild(controls);

      if (slot.fileName) {
        const fileInfo = document.createElement('div');
        fileInfo.className = 'slot-file-info';

        const nameSpan = document.createElement('span');
        const fileNameStrong = document.createElement('span');
        fileNameStrong.className = 'slot-file-name';
        fileNameStrong.textContent = slot.fileName;
        nameSpan.appendChild(fileNameStrong);
        nameSpan.appendChild(document.createTextNode(` · ${slot.fileKind.toUpperCase()}`));
        fileInfo.appendChild(nameSpan);

        const btnBox = document.createElement('div');
        btnBox.className = 'btn-group';

        const pasteBtn = document.createElement('button');
        pasteBtn.type = 'button';
        pasteBtn.className = 'btn btn-sm';
        pasteBtn.textContent = slot.showPdfPaste ? 'Ocultar texto PDF' : 'Colar texto do PDF';
        pasteBtn.addEventListener('click', () => {
          slot.showPdfPaste = !slot.showPdfPaste;
          renderMultiImportSlots();
        });
        btnBox.appendChild(pasteBtn);

        fileInfo.appendChild(btnBox);
        card.appendChild(fileInfo);
      }

      if (slot.bankLabel) {
        const metaRow = document.createElement('div');
        metaRow.className = 'slot-meta-row';

        const layoutBadge = document.createElement('span');
        layoutBadge.className = `slot-meta-badge ${slot.bankType && slot.bankType !== 'generic' ? 'is-ok' : ''}`.trim();
        layoutBadge.textContent = slot.bankLabel;
        metaRow.appendChild(layoutBadge);

        if (slot.refDate) {
          const dateBadge = document.createElement('span');
          dateBadge.className = 'slot-meta-badge';
          dateBadge.textContent = `Ref. ${slot.refDate}`;
          metaRow.appendChild(dateBadge);
        }

        if (slot.checksum && slot.checksum.matched !== null) {
          const chkBadge = document.createElement('span');
          chkBadge.className = `slot-meta-badge ${slot.checksum.matched ? 'is-ok' : 'is-warn'}`;
          chkBadge.textContent = slot.checksum.matched ? 'Soma conferida ✔' : 'Verificar soma';
          metaRow.appendChild(chkBadge);
        }

        card.appendChild(metaRow);
      }

      if (slot.warnings.length > 0) {
        const warnList = document.createElement('div');
        warnList.className = 'slot-warnings-list';
        for (const wText of slot.warnings.slice(0, 3)) {
          const warnDiv = document.createElement('div');
          warnDiv.className = 'slot-warning';
          warnDiv.textContent = wText;
          warnList.appendChild(warnDiv);
        }
        card.appendChild(warnList);
      }

      if (slot.showMapper && (slot.fileKind === 'xlsx' || slot.fileKind === 'csv')) {
        card.appendChild(renderSlotMapper(slot));
      }

      if (slot.showPdfPaste) {
        const pasteWrap = document.createElement('div');
        pasteWrap.className = 'slot-pdf-paste';
        const ta = document.createElement('textarea');
        ta.rows = 3;
        ta.className = 'mono';
        ta.placeholder = 'Cole aqui o texto copiado do PDF (Ctrl+A / Ctrl+C no leitor de PDF)...';
        ta.value = slot.pdfPasteText;
        ta.addEventListener('input', () => {
          slot.pdfPasteText = ta.value;
        });
        const extractBtn = document.createElement('button');
        extractBtn.type = 'button';
        extractBtn.className = 'btn btn-sm';
        extractBtn.textContent = 'Extrair ativos do texto colado';
        extractBtn.addEventListener('click', () => {
          reprocessSlot(slot);
          renderMultiImportUI();
        });
        pasteWrap.appendChild(ta);
        pasteWrap.appendChild(extractBtn);
        card.appendChild(pasteWrap);
      }

      importSlotsGrid.appendChild(card);
    });
  }

  function renderMultiImportUI() {
    renderMultiImportSlots();
    renderMultiImportReviewTable();
  }

  function setImporterTab(mode) {
    const isMulti = mode === 'multi';
    importTabMulti.classList.toggle('btn-active', isMulti);
    importTabPaste.classList.toggle('btn-active', !isMulti);
    importMultiView.classList.toggle('is-hidden', !isMulti);
    importPasteView.classList.toggle('is-hidden', isMulti);
  }

  importTabMulti.addEventListener('click', () => setImporterTab('multi'));
  importTabPaste.addEventListener('click', () => setImporterTab('paste'));

  importBankCount.addEventListener('change', () => {
    setImportSlotCount(importBankCount.value);
  });
  importBankDec.addEventListener('click', () => {
    setImportSlotCount((Number(importBankCount.value) || 1) - 1);
  });
  importBankInc.addEventListener('click', () => {
    setImportSlotCount((Number(importBankCount.value) || 1) + 1);
  });
  importClearSlotsBtn.addEventListener('click', () => {
    const count = Math.max(1, Math.min(20, Math.floor(Number(importBankCount.value) || 2)));
    importSlots = [];
    setImportSlotCount(count);
  });

  if (importBulkPdfInput) {
    importBulkPdfInput.addEventListener('change', async (event) => {
      const files = Array.from(event.target.files || []);
      if (files.length === 0) return;

      const count = Math.max(1, Math.min(20, files.length));
      importBankCount.value = String(count);
      importSlots = [];
      for (let i = 0; i < count; i += 1) {
        importSlots.push(createEmptySlot());
      }

      for (let i = 0; i < count; i += 1) {
        try {
          await loadPdfFileIntoSlot(importSlots[i], files[i]);
        } catch (err) {
          importSlots[i].fileName = files[i].name;
          importSlots[i].warnings = [`Erro ao ler arquivo: ${err.message}`];
          importSlots[i].entries = [];
        }
      }

      importBulkPdfInput.value = '';
      renderMultiImportUI();
    });
  }

  multiImportConfirmBtn.addEventListener('click', () => {
    const allEntries = collectAllReviewEntries();
    if (allEntries.length === 0) return;

    const missingInst = allEntries.some((e) => !String(e.instituicao || '').trim());
    if (missingInst) {
      showStatus('Informe o nome da Instituição Bancária em todos os ativos antes de consolidar.');
      return;
    }

    const sanitized = allEntries
      .filter((e) => String(e.fundo || '').trim() && Number.isFinite(Number(e.valor)) && Number(e.valor) >= 0)
      .map((e) => ({
        instituicao: String(e.instituicao).trim(),
        fundo: String(e.fundo).trim(),
        classe: String(e.classe || '').trim() || 'Pós fixado',
        tipoAtivo: String(e.tipoAtivo || '').trim(),
        tributacao: e.tributacao || 'Tributado',
        regimeIrPrevidencia: e.regimeIrPrevidencia || null,
        liquidez: String(e.liquidez || '').trim(),
        movimentacaoLiquida: Number.isFinite(Number(e.movimentacaoLiquida)) ? Number(e.movimentacaoLiquida) : 0,
        valor: Number(e.valor),
        retornoPct: Number.isFinite(Number(e.retornoPct)) ? Number(e.retornoPct) : 0
      }));

    if (sanitized.length === 0) {
      showStatus('Nenhum lançamento válido para consolidar.');
      return;
    }

    const mode = multiImportMode.value;
    if (mode === 'replace-month') {
      store.replaceMonthEntries(selectedYear, selectedMonth, sanitized);
    } else if (mode === 'append') {
      store.addEntriesBatch(selectedYear, selectedMonth, sanitized);
    } else {
      store.replaceEntriesForInstitutions(selectedYear, selectedMonth, sanitized);
    }

    const summary = summarizeConsolidatedBatch(sanitized);
    importSlots = [];
    setImportSlotCount(2);
    importerPanel.classList.add('is-hidden');
    prevSimCustomized = false;
    showStatus(
      `Consolidação concluída: ${summary.totalAtivos} ativo(s) de ${summary.totalInstituicoes} instituição(ões) (${formatBRL(summary.total)}) em ${MONTH_FULL_NAMES[selectedMonth - 1]}/${selectedYear}.`
    );
    render();
  });

  // Inicializa os 2 slots padrão
  setImportSlotCount(2);

  toggleImporterBtn.addEventListener('click', () => {
    const isHidden = importerPanel.classList.toggle('is-hidden');
    if (!isHidden && importSlots.length === 0) {
      setImportSlotCount(importBankCount.value || 2);
    }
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

  // Backup JSON & Print PDF
  backupExportBtn.addEventListener('click', () => {
    const json = store.exportBackupJson();
    triggerDownload(
      `backup-consolidador-${new Date().toISOString().slice(0, 10)}.json`,
      json,
      'application/json;charset=utf-8'
    );
    showStatus('Backup completo em JSON exportado.');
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
    const classe = entryClasse.value.trim();
    const tipoAtivo = entryTipoAtivo.value.trim();
    const tributacao = entryTributacao.value;
    const valor = parseLocaleNumber(entryValor.value);
    const retornoPct = parseLocaleNumber(entryRetorno.value);

    if (!instituicao) {
      showFormError('Informe a Instituição (Banco).');
      return;
    }
    if (!fundo) {
      showFormError('Informe o nome do Fundo ou Ativo.');
      return;
    }
    if (!classe) {
      showFormError('Informe a Classe de Ativo.');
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

    const payload = {
      instituicao,
      fundo,
      classe,
      tipoAtivo,
      tributacao,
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
  attachNumericMask(benchmarkCdiInput, { allowNegative: true, minDecimals: 2, maxDecimals: 4 });
  attachNumericMask(benchmarkIpcaInput, { allowNegative: true, minDecimals: 2, maxDecimals: 4 });
  attachNumericMask(simPrevValor, { allowNegative: false, minDecimals: 2, maxDecimals: 2 });
  attachNumericMask(simPrevRetorno, { allowNegative: true, minDecimals: 2, maxDecimals: 2 });
  attachNumericMask(simPrevTaxaAtual, { allowNegative: false, minDecimals: 2, maxDecimals: 2 });
  attachNumericMask(simPrevTaxaNova, { allowNegative: false, minDecimals: 2, maxDecimals: 2 });

  render();
}

if (typeof document !== 'undefined') {
  initApp();
}
