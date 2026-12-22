import {
  consolidarMes,
  consolidarAno,
  DEFAULT_CLASSES,
  DEFAULT_TIPOS_ATIVO
} from './domain/calculator.js';
import { createPortfolioStore, fetchBcbYearBenchmarks } from './domain/storage.js';
import {
  formatBRL,
  formatPercentPair,
  formatSignedPp,
  formatSignedBps,
  formatPctCdi,
  DASHBOARD_PALETTE,
  renderDashboardDonutSvg,
  renderTaxSegmentedBarSvg,
  renderAnnualCurveSvg,
  renderExecutiveReportHtml
} from './domain/report.js';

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

  function safeSetCaret(pos) {
    try {
      if (typeof input.setSelectionRange === 'function') {
        input.setSelectionRange(pos, pos);
      }
    } catch {
      // Alguns inputs em browsers móveis não permitem setSelectionRange fora de foco
    }
  }

  let isComposing = false;
  input.addEventListener('compositionstart', () => {
    isComposing = true;
  });
  input.addEventListener('compositionend', () => {
    isComposing = false;
    const caret = input.selectionStart ?? input.value.length;
    const sigBefore = countSigCharsBeforeCaret(input.value, caret);
    const formatted = maskNumericInput(input.value, options);
    if (formatted !== input.value) {
      input.value = formatted;
      safeSetCaret(findCaretForSigCount(formatted, sigBefore));
    }
  });

  input.addEventListener('keydown', (event) => {
    if (isComposing || event.isComposing || event.key !== 'Backspace') return;
    const pos = input.selectionStart;
    if (pos === null || pos !== input.selectionEnd || pos === 0) return;
    if (input.value[pos - 1] === '.') {
      event.preventDefault();
      const nextRaw = input.value.slice(0, pos - 2) + input.value.slice(pos);
      const sigBefore = countSigCharsBeforeCaret(input.value, pos - 2);
      const formatted = maskNumericInput(nextRaw, options);
      input.value = formatted;
      safeSetCaret(findCaretForSigCount(formatted, sigBefore));
    }
  });

  input.addEventListener('input', (event) => {
    if (isComposing || event?.isComposing) return;
    const caret = input.selectionStart ?? input.value.length;
    const sigBefore = countSigCharsBeforeCaret(input.value, caret);
    const formatted = maskNumericInput(input.value, options);
    if (formatted !== input.value) {
      input.value = formatted;
      safeSetCaret(findCaretForSigCount(formatted, sigBefore));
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
    isComposing = false;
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

function getRateToneClass(retPct, cdiPct) {
  if (retPct < 0) return 'is-negative';
  if (cdiPct !== null && Number.isFinite(cdiPct)) {
    return retPct >= cdiPct ? 'is-positive' : 'is-warning';
  }
  return retPct > 0 ? 'is-positive' : '';
}

function getClientInitials(name) {
  const words = String(name ?? '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return 'CP';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[words.length - 1][0]).toUpperCase();
}

function buildColorMap(items, keyField) {
  const sorted = [...(items || [])].sort((a, b) => (b.pesoCarteiraPct || 0) - (a.pesoCarteiraPct || 0));
  const map = new Map();
  sorted.forEach((item, idx) => {
    map.set(String(item[keyField] || '').toLowerCase(), DASHBOARD_PALETTE[idx % DASHBOARD_PALETTE.length]);
  });
  return map;
}

function createIconSvg(paths) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('width', '14');
  svg.setAttribute('height', '14');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.65');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  for (const d of paths) {
    const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    p.setAttribute('d', d);
    svg.appendChild(p);
  }
  return svg;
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

function inferManualEntryHints(assetName) {
  const plain = String(assetName ?? '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  if (!plain) return null;

  if (/\bvgbl\b/.test(plain)) {
    return {
      tributacao: 'VGBL',
      tipoAtivo: 'Previdência',
      classeSugerida: 'Previdência',
      label: 'Detectado: VGBL · Previdência'
    };
  }
  if (/\bpgbl\b/.test(plain)) {
    return {
      tributacao: 'PGBL',
      tipoAtivo: 'Previdência',
      classeSugerida: 'Previdência',
      label: 'Detectado: PGBL · Previdência'
    };
  }
  if (/\b(lci|lca|cri|cra)\b/.test(plain) || plain.includes('debenture incentivada')) {
    return {
      tributacao: 'Isento',
      tipoAtivo: 'Renda Fixa (Emissão Bancária, Crédito Privado, TPF)',
      label: 'Detectado: Isento de IR'
    };
  }
  if (/\b(cdb|tesouro|lft|ltn|ntn)\b/.test(plain)) {
    return {
      tipoAtivo: 'Renda Fixa (Emissão Bancária, Crédito Privado, TPF)',
      label: 'Detectado: Renda Fixa'
    };
  }
  if (/\bfii\b/.test(plain) || /\b11\b/.test(plain)) {
    return {
      tributacao: 'Isento',
      tipoAtivo: 'Alternativos (FIIs, Estruturadas, COE, Cripto)',
      label: 'Detectado: Isento (FII)'
    };
  }
  return null;
}

export function initApp() {
  const store = createPortfolioStore(window.localStorage);

  let selectedYear = 2026;
  let selectedMonth = 1;
  let activeView = 'resumo';
  let editingEntryId = null;
  let clientEditorMode = null;
  let sortByContribution = false;
  let allocViewMode = 'bank';
  let searchQuery = '';
  let taxManuallyOverridden = false;
  let tipoManuallyOverridden = false;

  const executivePrintReport = document.getElementById('executive-print-report');

  if (typeof window !== 'undefined' && window.location?.search?.includes('demo=1')) {
    store.loadSamplePortfolio(selectedYear, selectedMonth);
  }

  const appSidebar = document.getElementById('app-sidebar');
  const sidebarBackdrop = document.getElementById('sidebar-backdrop');
  const sidebarCloseBtn = document.getElementById('sidebar-close-btn');
  const mobileMenuBtn = document.getElementById('mobile-menu-btn');
  const clientAvatar = document.getElementById('client-avatar');
  const periodHeading = document.getElementById('period-heading');
  const navItems = Array.from(document.querySelectorAll('.sidebar-nav .nav-item'));
  const navAssetsBadge = document.getElementById('nav-assets-badge');
  const bottomNavItems = Array.from(document.querySelectorAll('#mobile-bottom-nav .bottom-nav-item[data-view]'));
  const bottomNavAssetsBadge = document.getElementById('bottom-nav-assets-badge');
  const bottomNavNewBtn = document.getElementById('bottom-nav-new-btn');
  const tabViews = Array.from(document.querySelectorAll('.tab-view'));
  const touchTooltip = document.getElementById('touch-tooltip');

  const clientSelect = document.getElementById('client-select');
  const newClientBtn = document.getElementById('new-client-btn');
  const renameClientBtn = document.getElementById('rename-client-btn');
  const deleteClientBtn = document.getElementById('delete-client-btn');
  const yearSelect = document.getElementById('year-select');
  const monthSelect = document.getElementById('month-select');
  const prevMonthBtn = document.getElementById('prev-month-btn');
  const nextMonthBtn = document.getElementById('next-month-btn');
  const loadSampleBtn = document.getElementById('load-sample-btn');
  const backupExportBtn = document.getElementById('backup-export-btn');
  const printReportBtn = document.getElementById('print-report-btn');

  // Benchmarks Popover
  const benchmarksPopoverWrap = document.querySelector('.benchmarks-popover-wrap');
  const benchmarksPopoverBtn = document.getElementById('benchmarks-popover-btn');
  const benchmarksTriggerLabel = document.getElementById('benchmarks-trigger-label');
  const benchmarksTriggerShort = document.getElementById('benchmarks-trigger-short');
  const benchmarksBackdrop = document.getElementById('benchmarks-backdrop');
  const benchmarksPopover = document.getElementById('benchmarks-popover');
  const benchmarksPopoverClose = document.getElementById('benchmarks-popover-close');
  const benchmarkCdiInput = document.getElementById('benchmark-cdi');
  const benchmarkIpcaInput = document.getElementById('benchmark-ipca');
  const grossupIrSelect = document.getElementById('grossup-ir-select');
  const syncBcbBtn = document.getElementById('sync-bcb-btn');

  const statusBanner = document.getElementById('status-banner');
  const clientEditorForm = document.getElementById('client-editor-form');
  const clientEditorLabel = document.getElementById('client-editor-label');
  const clientEditorInput = document.getElementById('client-editor-input');
  const clientEditorCancel = document.getElementById('client-editor-cancel');

  // Empty Month Onboarding Guide
  const emptyMonthGuide = document.getElementById('empty-month-guide');
  const emptyGuideTitle = document.getElementById('empty-guide-title');
  const emptyBenchSummary = document.getElementById('empty-bench-summary');
  const emptySyncBcbBtn = document.getElementById('empty-sync-bcb-btn');
  const emptyEditBenchBtn = document.getElementById('empty-edit-bench-btn');
  const emptyAddBtn = document.getElementById('empty-add-btn');
  const emptyCloneBtn = document.getElementById('empty-clone-btn');
  const emptyCloneLabel = document.getElementById('empty-clone-label');
  const emptyDemoBtn = document.getElementById('empty-demo-btn');

  // Resumo KPIs & Charts
  const kpiPatrimonio = document.getElementById('kpi-patrimonio');
  const kpiContagemPatrimonio = document.getElementById('kpi-contagem-patrimonio');
  const kpiMonthXrayToggle = document.getElementById('kpi-month-xray-toggle');
  const kpiRendimento2 = document.getElementById('kpi-rendimento-2');
  const kpiRendimento4 = document.getElementById('kpi-rendimento-4');
  const kpiContagem = document.getElementById('kpi-contagem');
  const kpiPctCdi = document.getElementById('kpi-pct-cdi');
  const kpiAlphaCdi = document.getElementById('kpi-alpha-cdi');
  const kpiCdiIcon = document.getElementById('kpi-cdi-icon');
  const kpiRetornoReal = document.getElementById('kpi-retorno-real');
  const kpiRealBadge = document.getElementById('kpi-real-badge');
  const kpiRealIcon = document.getElementById('kpi-real-icon');
  const kpiBenchRef = document.getElementById('kpi-bench-ref');
  const xrayMonthPanel = document.getElementById('xray-month-panel');
  const xrayMonthClose = document.getElementById('xray-month-close');
  const xrayMonthBody = document.getElementById('xray-month-body');

  const tabAlocBanco = document.getElementById('tab-aloc-banco');
  const tabAlocClasse = document.getElementById('tab-aloc-classe');
  const allocDonutWrap = document.getElementById('alloc-donut-wrap');
  const allocLegend = document.getElementById('alloc-legend');
  const barsCdiSubtitle = document.getElementById('bars-cdi-subtitle');
  const barsCdiBadge = document.getElementById('bars-cdi-badge');
  const instBarsWrap = document.getElementById('inst-bars-wrap');

  const taxPieWrap = document.getElementById('tax-pie-wrap');
  const taxIsentoPct = document.getElementById('tax-isento-pct');
  const taxIsentoDetail = document.getElementById('tax-isento-detail');
  const taxTributavelPct = document.getElementById('tax-tributavel-pct');
  const taxTributavelDetail = document.getElementById('tax-tributavel-detail');
  const taxGrossupSubtitle = document.getElementById('tax-grossup-subtitle');
  const taxGrossupGain = document.getElementById('tax-grossup-gain');
  const gotoLancamentosBtn = document.getElementById('goto-lancamentos-btn');

  // Lançamentos / Tabela
  const monthTitle = document.getElementById('month-title');
  const monthCount = document.getElementById('month-count');
  const searchAtivosInput = document.getElementById('search-ativos');
  const clonePrevBtn = document.getElementById('clone-prev-btn');
  const cloneConfirmBar = document.getElementById('clone-confirm-bar');
  const cloneConfirmYes = document.getElementById('clone-confirm-yes');
  const cloneConfirmNo = document.getElementById('clone-confirm-no');
  const sortContribBtn = document.getElementById('sort-contrib-btn');

  // Slide-Over Entry Drawer
  const entryDrawerBackdrop = document.getElementById('entry-drawer-backdrop');
  const entryDrawer = document.getElementById('entry-drawer');
  const entryDrawerTitle = document.getElementById('entry-drawer-title');
  const entryDrawerPeriod = document.getElementById('entry-drawer-period');
  const entryDrawerClose = document.getElementById('entry-drawer-close');
  const entryKeepAdding = document.getElementById('entry-keep-adding');
  const openEntryDrawerBtn = document.getElementById('open-entry-drawer-btn');
  const bankChips = Array.from(document.querySelectorAll('.bank-chip[data-bank-chip]'));
  const classChips = Array.from(document.querySelectorAll('.class-chip[data-class-chip]'));
  const taxSegBtns = Array.from(document.querySelectorAll('.tax-seg-btn'));
  const previewPeso = document.getElementById('preview-peso');
  const previewCdi = document.getElementById('preview-cdi');
  const previewExtraLabel = document.getElementById('preview-extra-label');
  const previewExtra = document.getElementById('preview-extra');

  const entryDetailsToggle = document.getElementById('entry-details-toggle');
  const entryDetailsToggleLabel = document.getElementById('entry-details-toggle-label');
  const entryDetailsSummary = document.getElementById('entry-details-summary');
  const entryOptionalDetails = document.getElementById('entry-optional-details');
  const entryAutodetectBadge = document.getElementById('entry-autodetect-badge');

  const entryForm = document.getElementById('entry-form');
  const entryInstituicao = document.getElementById('entry-instituicao');
  const instituicoesDatalist = document.getElementById('instituicoes-datalist');
  const entryFundo = document.getElementById('entry-fundo');
  const entryClasse = document.getElementById('entry-classe');
  const classesDatalist = document.getElementById('classes-datalist');
  const entryTipoAtivo = document.getElementById('entry-tipo-ativo');
  const tiposAtivoDatalist = document.getElementById('tipos-ativo-datalist');
  const entryRfExtraFields = document.getElementById('entry-rf-extra-fields');
  const entryRfVencimento = document.getElementById('entry-rf-vencimento');
  const entryRfTaxaAdmin = document.getElementById('entry-rf-taxa-admin');
  const entryValor = document.getElementById('entry-valor');
  const entryRetorno = document.getElementById('entry-retorno');
  const entryTributacao = document.getElementById('entry-tributacao');
  const entrySubmitBtn = document.getElementById('entry-submit-btn');
  const entryCancelBtn = document.getElementById('entry-cancel-btn');
  const formError = document.getElementById('form-error');
  const entriesTbody = document.getElementById('entries-tbody');
  const entriesTfoot = document.getElementById('entries-tfoot');
  const entriesCardsList = document.getElementById('entries-cards-list');

  const institutionsCount = document.getElementById('institutions-count');
  const institutionsTbody = document.getElementById('institutions-tbody');
  const institutionsTfoot = document.getElementById('institutions-tfoot');

  const classesCount = document.getElementById('classes-count');
  const classesTbody = document.getElementById('classes-tbody');
  const classesTfoot = document.getElementById('classes-tfoot');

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
  const annualCurveLegend = document.getElementById('annual-curve-legend');
  const annualCurveSvgWrap = document.getElementById('annual-curve-svg-wrap');
  const annualTbody = document.getElementById('annual-tbody');

  let lastMonthSummary = null;
  let lastAnnualSummary = null;
  const bcbYearCache = new Map();
  const bcbInFlight = new Map();
  const bcbSyncedMonths = new Set();

  function updateBcbButtonState({ loading = false } = {}) {
    if (!syncBcbBtn) return;
    const key = `${selectedYear}-${selectedMonth}`;
    syncBcbBtn.disabled = loading;
    syncBcbBtn.classList.toggle('is-loading', loading);
    syncBcbBtn.classList.toggle('is-synced', !loading && bcbSyncedMonths.has(key));
  }

  async function syncBcbBenchmarksForPeriod(year, month, { force = false, silent = false } = {}) {
    if (typeof fetch !== 'function') return;

    const targetYear = Number(year);
    const targetMonth = Number(month);
    if (!force && bcbYearCache.has(targetYear)) {
      const cached = bcbYearCache.get(targetYear);
      applyBcbYearData(cached, targetYear, targetMonth, { force: false, silent });
      updateBcbButtonState();
      return;
    }

    updateBcbButtonState({ loading: true });

    try {
      let promise = !force ? bcbInFlight.get(targetYear) : null;
      if (!promise) {
        promise = fetchBcbYearBenchmarks(targetYear, fetch.bind(globalThis));
        bcbInFlight.set(targetYear, promise);
      }

      const data = await promise;
      if (bcbInFlight.get(targetYear) === promise) {
        bcbInFlight.delete(targetYear);
      }
      if (data.ok) {
        bcbYearCache.set(targetYear, data);
      }

      applyBcbYearData(data, targetYear, targetMonth, { force, silent });
    } catch (err) {
      bcbInFlight.delete(targetYear);
      if (!silent) {
        showStatus(`Não foi possível consultar a API do Banco Central agora (${err.message || 'sem conexão'}). Valores locais mantidos.`);
      }
    } finally {
      updateBcbButtonState({ loading: false });
    }
  }

  function applyBcbYearData(data, targetYear, targetMonth, { force = false, silent = false } = {}) {
    let anyUpdated = false;

    for (let m = 1; m <= 12; m += 1) {
      const cdiVal = data.cdiByMonth[m];
      const ipcaVal = data.ipcaByMonth[m];
      const hasCdi = Number.isFinite(cdiVal);
      const hasIpca = Number.isFinite(ipcaVal);
      if (!hasCdi && !hasIpca) continue;

      const isTargetMonth = m === targetMonth;
      const shouldWrite = (force && isTargetMonth) || !store.hasStoredBenchmark(targetYear, m);
      if (!shouldWrite) continue;

      const current = store.getBenchmark(targetYear, m);
      const nextCdi = hasCdi ? cdiVal : current.cdiPct;
      const nextIpca = hasIpca ? ipcaVal : current.ipcaPct;
      store.setBenchmark(targetYear, m, { cdiPct: nextCdi, ipcaPct: nextIpca });
      bcbSyncedMonths.add(`${targetYear}-${m}`);
      anyUpdated = true;
    }

    if (anyUpdated) {
      render();
    }

    if (!silent) {
      const mLabel = `${MONTH_SHORT_NAMES[targetMonth - 1]}/${targetYear}`;
      const cdiTarget = data.cdiByMonth[targetMonth];
      const ipcaTarget = data.ipcaByMonth[targetMonth];
      const hasCdiTarget = Number.isFinite(cdiTarget);
      const hasIpcaTarget = Number.isFinite(ipcaTarget);

      if (hasCdiTarget && hasIpcaTarget) {
        showStatus(
          `Índices oficiais do Banco Central (${mLabel}): CDI ${formatPercentPair(cdiTarget).short} · IPCA ${formatPercentPair(ipcaTarget).short}.`
        );
      } else if (hasCdiTarget && !hasIpcaTarget) {
        const currentIpca = store.getBenchmark(targetYear, targetMonth).ipcaPct;
        showStatus(
          `CDI oficial do BCB (${mLabel}): ${formatPercentPair(cdiTarget).short}. IPCA de ${mLabel} ainda não divulgado (mantido ${formatPercentPair(currentIpca).short}).`
        );
      } else if (!hasCdiTarget && hasIpcaTarget) {
        showStatus(
          `IPCA oficial do BCB (${mLabel}): ${formatPercentPair(ipcaTarget).short}. CDI de ${mLabel} não retornado pelo BCB.`
        );
      } else if (!data.ok) {
        showStatus(`API do Banco Central indisponível para ${mLabel}. Valores locais mantidos.`);
      } else {
        showStatus(`O Banco Central ainda não publicou CDI nem IPCA para ${mLabel}.`);
      }
    }
  }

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

  function isCoarsePointer() {
    return typeof window !== 'undefined' && Boolean(window.matchMedia?.('(pointer: coarse)')?.matches);
  }

  function isMobileViewport() {
    return typeof window !== 'undefined' && window.innerWidth <= 640;
  }

  function getAnnualCurveMode() {
    if (typeof window === 'undefined') return 'desktop';
    if (window.innerWidth <= 640) return 'mobile';
    if (window.innerWidth <= 1024) return 'tablet';
    return 'desktop';
  }

  function toggleNumericInputSign(input) {
    if (!input) return;
    const raw = String(input.value || '').trim();
    if (!raw) {
      input.value = '-';
    } else if (raw.startsWith('-')) {
      input.value = raw.slice(1);
    } else {
      input.value = `-${raw}`;
    }
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
    input.focus();
  }

  // Touch-accessible tooltip for ? help buttons
  let activeTooltipTrigger = null;

  function hideTouchTooltip() {
    if (!touchTooltip) return;
    touchTooltip.classList.add('is-hidden');
    touchTooltip.textContent = '';
    if (activeTooltipTrigger) {
      activeTooltipTrigger.setAttribute('aria-expanded', 'false');
      activeTooltipTrigger = null;
    }
  }

  function showTouchTooltip(triggerBtn) {
    if (!touchTooltip || !triggerBtn) return;
    const text = triggerBtn.dataset.tooltip || triggerBtn.getAttribute('title') || '';
    if (!text) return;
    if (!triggerBtn.dataset.tooltip) {
      triggerBtn.dataset.tooltip = text;
    }

    if (activeTooltipTrigger === triggerBtn && !touchTooltip.classList.contains('is-hidden')) {
      hideTouchTooltip();
      return;
    }

    hideTouchTooltip();
    activeTooltipTrigger = triggerBtn;
    triggerBtn.setAttribute('aria-expanded', 'true');
    touchTooltip.textContent = text;
    touchTooltip.classList.remove('is-hidden');

    const rect = triggerBtn.getBoundingClientRect();
    const tipRect = touchTooltip.getBoundingClientRect();
    const margin = 12;
    let left = rect.left + rect.width / 2 - tipRect.width / 2;
    left = Math.max(margin, Math.min(window.innerWidth - tipRect.width - margin, left));
    let top = rect.bottom + 8;
    if (top + tipRect.height > window.innerHeight - margin) {
      top = Math.max(margin, rect.top - tipRect.height - 8);
    }
    touchTooltip.style.left = `${Math.round(left)}px`;
    touchTooltip.style.top = `${Math.round(top)}px`;
  }

  // Off-Canvas Sidebar Controller (Tablet & Mobile <= 1024px)
  function setSidebarOpen(open, { returnFocus = false } = {}) {
    if (!appSidebar) return;
    appSidebar.classList.toggle('is-open', open);
    if (sidebarBackdrop) {
      sidebarBackdrop.classList.toggle('is-hidden', !open);
    }
    document.body.classList.toggle('sidebar-open', open);
    if (mobileMenuBtn) {
      mobileMenuBtn.setAttribute('aria-expanded', String(open));
    }
    if (open) {
      setBenchmarksPopoverOpen(false);
      hideTouchTooltip();
      if (sidebarCloseBtn) {
        sidebarCloseBtn.focus();
      }
    } else if (returnFocus && mobileMenuBtn && typeof window !== 'undefined' && window.innerWidth <= 1024) {
      mobileMenuBtn.focus();
    }
  }

  // View Tab Navigation (Sidebar + Mobile Bottom Nav)
  function setActiveView(viewId) {
    activeView = viewId;
    for (const item of navItems) {
      const isActive = item.dataset.view === viewId;
      item.classList.toggle('is-active', isActive);
      item.setAttribute('aria-selected', String(isActive));
    }
    for (const item of bottomNavItems) {
      const isActive = item.dataset.view === viewId;
      item.classList.toggle('is-active', isActive);
      item.setAttribute('aria-selected', String(isActive));
    }
    updateViewVisibility();
  }

  function updateViewVisibility() {
    const isEmptyMonth = !lastMonthSummary || lastMonthSummary.itens.length === 0;
    const showGuide = isEmptyMonth && (activeView === 'resumo' || activeView === 'lancamentos');

    if (emptyMonthGuide) {
      emptyMonthGuide.classList.toggle('is-hidden', !showGuide);
    }

    for (const viewEl of tabViews) {
      const viewName = viewEl.dataset.tabView;
      const shouldShow = viewName === activeView && !showGuide;
      viewEl.classList.toggle('is-hidden', !shouldShow);
    }
  }

  // Benchmarks Popover (Smart positioning on tablet/desktop + Bottom Sheet on mobile)
  function positionBenchmarksPopover() {
    if (!benchmarksPopover || !benchmarksPopoverBtn || benchmarksPopover.classList.contains('is-hidden')) {
      return;
    }
    benchmarksPopover.classList.remove('is-align-left');
    if (isMobileViewport()) {
      return;
    }
    const rect = benchmarksPopover.getBoundingClientRect();
    const minLeft = window.innerWidth > 1024 ? 256 : 12;
    if (rect.left < minLeft) {
      benchmarksPopover.classList.add('is-align-left');
    }
  }

  function setBenchmarksPopoverOpen(open, { focusCdi = false } = {}) {
    if (!benchmarksPopover || !benchmarksPopoverBtn) return;
    benchmarksPopover.classList.toggle('is-hidden', !open);
    benchmarksPopoverBtn.setAttribute('aria-expanded', String(open));
    if (benchmarksBackdrop) {
      benchmarksBackdrop.classList.toggle('is-hidden', !open);
    }
    document.body.classList.toggle('popover-open', open && isMobileViewport());

    if (open) {
      hideTouchTooltip();
      positionBenchmarksPopover();
      if (focusCdi && benchmarkCdiInput && !isCoarsePointer()) {
        benchmarkCdiInput.focus();
        benchmarkCdiInput.select();
      }
    }
  }

  function syncBankChipSelection() {
    const val = String(entryInstituicao.value || '').trim().toLowerCase();
    for (const chip of bankChips) {
      const chipVal = String(chip.dataset.bankChip || '').toLowerCase();
      const matched = val === chipVal || (chipVal === 'btg' && val.startsWith('btg')) || (chipVal === 'itaú' && (val.startsWith('itaú') || val.startsWith('itau')));
      chip.classList.toggle('is-active', matched);
    }
  }

  function syncClassChipSelection() {
    const val = String(entryClasse.value || '').trim().toLowerCase();
    for (const chip of classChips) {
      const chipVal = String(chip.dataset.classChip || '').toLowerCase();
      chip.classList.toggle('is-active', val === chipVal);
    }
  }

  function syncTaxSegSelection() {
    const currentTax = entryTributacao.value || 'Tributado';
    for (const btn of taxSegBtns) {
      btn.classList.toggle('is-active', btn.dataset.taxVal === currentTax);
    }
    updateDetailsSummary();
  }

  function setDetailsExpanded(expanded) {
    if (!entryOptionalDetails || !entryDetailsToggle) return;
    entryOptionalDetails.classList.toggle('is-hidden', !expanded);
    entryDetailsToggle.setAttribute('aria-expanded', String(expanded));
    if (entryDetailsToggleLabel) {
      entryDetailsToggleLabel.textContent = expanded
        ? '− Ocultar detalhes opcionais'
        : '+ Mais detalhes (Tributação, Tipo, Vencimento)';
    }
  }

  function updateDetailsSummary() {
    if (!entryDetailsSummary) return;
    const parts = [entryTributacao.value || 'Tributado'];
    const tipo = String(entryTipoAtivo.value || '').trim();
    if (tipo) {
      parts.push(tipo.split('(')[0].trim());
    }
    if (entryRfVencimento && entryRfVencimento.value) {
      parts.push(`Venc. ${formatIsoDateBR(entryRfVencimento.value)}`);
    }
    entryDetailsSummary.textContent = parts.join(' · ');
  }

  function updateEntryLivePreview() {
    if (!previewPeso || !previewCdi || !previewExtra || !previewExtraLabel) return;
    const valor = parseLocaleNumber(entryValor.value);
    const retorno = parseLocaleNumber(entryRetorno.value);
    const bench = store.getBenchmark(selectedYear, selectedMonth);
    const config = store.getConfig();
    const isIsento = entryTributacao.value === 'Isento';

    let basePatrimonio = lastMonthSummary ? lastMonthSummary.patrimonioTotal : 0;
    if (editingEntryId && lastMonthSummary) {
      const existing = lastMonthSummary.itens.find((i) => i.id === editingEntryId);
      if (existing) basePatrimonio = Math.max(0, basePatrimonio - existing.valor);
    }

    const hasVal = Number.isFinite(valor) && valor > 0;
    const hasRet = Number.isFinite(retorno);
    const novoTotal = basePatrimonio + (hasVal ? valor : 0);
    const pesoPct = hasVal && novoTotal > 0 ? (valor / novoTotal) * 100 : null;

    previewPeso.textContent = pesoPct !== null ? formatPercentPair(pesoPct).short : '—';

    if (hasRet && bench && Number.isFinite(bench.cdiPct) && bench.cdiPct > 0) {
      const pctCdi = (retorno / bench.cdiPct) * 100;
      previewCdi.textContent = formatPctCdi(pctCdi);
      previewCdi.className = pctCdi < 0 ? 'is-negative' : pctCdi >= 100 ? 'is-positive' : 'is-warning';
    } else {
      previewCdi.textContent = '—';
      previewCdi.className = '';
    }

    if (isIsento) {
      previewExtraLabel.textContent = 'Eq. Trib.';
      const aliq = Number(config?.aliquotaIrPct) || 15;
      if (hasRet && aliq > 0 && aliq < 100) {
        const eq = retorno / (1 - aliq / 100);
        previewExtra.textContent = formatPercentPair(eq).short;
        previewExtra.className = eq >= 0 ? 'is-positive' : 'is-negative';
      } else {
        previewExtra.textContent = '—';
        previewExtra.className = '';
      }
    } else {
      previewExtraLabel.textContent = 'Contrib.';
      if (hasRet && pesoPct !== null) {
        const contrib = (pesoPct / 100) * retorno;
        previewExtra.textContent = formatSignedPp(contrib);
        previewExtra.className = getSignClass(contrib);
      } else {
        previewExtra.textContent = '—';
        previewExtra.className = '';
      }
    }
  }

  function isRendaFixaSelection() {
    const tipo = String(entryTipoAtivo.value || '').trim().toLowerCase();
    return tipo.includes('renda fixa');
  }

  function syncRendaFixaFields() {
    if (!entryRfExtraFields) return;
    entryRfExtraFields.classList.toggle('is-hidden', !isRendaFixaSelection());
    updateDetailsSummary();
  }

  function formatIsoDateBR(iso) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso ?? '').trim());
    if (!m) return String(iso ?? '').trim();
    return `${m[3]}/${m[2]}/${m[1]}`;
  }

  function applyAssetNameAutoDetection() {
    if (editingEntryId) return;
    const hints = inferManualEntryHints(entryFundo.value);
    if (!hints) {
      if (entryAutodetectBadge) {
        entryAutodetectBadge.textContent = '';
        entryAutodetectBadge.classList.add('is-hidden');
      }
      return;
    }

    if (hints.tributacao && !taxManuallyOverridden) {
      entryTributacao.value = hints.tributacao;
      syncTaxSegSelection();
    }
    if (hints.tipoAtivo && !tipoManuallyOverridden) {
      entryTipoAtivo.value = hints.tipoAtivo;
      syncRendaFixaFields();
    }
    if (hints.classeSugerida && !entryClasse.value.trim()) {
      entryClasse.value = hints.classeSugerida;
      syncClassChipSelection();
    }
    if (entryAutodetectBadge) {
      entryAutodetectBadge.textContent = hints.label;
      entryAutodetectBadge.classList.remove('is-hidden');
    }
    updateEntryLivePreview();
    updateDetailsSummary();
  }

  function openEntryDrawer(mode = 'create') {
    if (!entryDrawer) return;
    setSidebarOpen(false);
    setBenchmarksPopoverOpen(false);
    hideTouchTooltip();

    if (entryDrawerBackdrop) entryDrawerBackdrop.classList.remove('is-hidden');
    entryDrawer.classList.remove('is-hidden');
    document.body.classList.add('drawer-open');

    if (entryDrawerTitle) {
      entryDrawerTitle.textContent = mode === 'edit' ? 'Editar Ativo' : 'Novo Ativo';
    }
    if (entryDrawerPeriod) {
      entryDrawerPeriod.textContent = `${MONTH_FULL_NAMES[selectedMonth - 1]} ${selectedYear}`;
    }
    entrySubmitBtn.textContent = mode === 'edit' ? 'Salvar Alterações' : 'Salvar Ativo';
    entryCancelBtn.textContent = mode === 'edit' ? 'Cancelar' : 'Limpar';

    const hasExtraDetails =
      mode === 'edit' &&
      (entryTributacao.value !== 'Tributado' ||
        Boolean(entryTipoAtivo.value.trim()) ||
        Boolean(entryRfVencimento?.value) ||
        Boolean(entryRfTaxaAdmin?.value));

    setDetailsExpanded(hasExtraDetails);
    syncBankChipSelection();
    syncClassChipSelection();
    syncTaxSegSelection();
    syncRendaFixaFields();
    updateEntryLivePreview();

    if (!isCoarsePointer() && !isMobileViewport()) {
      if (mode === 'edit') {
        entryFundo.focus();
      } else {
        entryInstituicao.focus();
      }
    }
  }

  function closeEntryDrawer() {
    if (!entryDrawer) return;
    entryDrawer.classList.add('is-hidden');
    if (entryDrawerBackdrop) entryDrawerBackdrop.classList.add('is-hidden');
    document.body.classList.remove('drawer-open');
  }

  function resetEntryForm({ focusAfter = false } = {}) {
    editingEntryId = null;
    taxManuallyOverridden = false;
    tipoManuallyOverridden = false;
    entryForm.reset();
    entryClasse.value = '';
    entryTipoAtivo.value = '';
    if (entryRfVencimento) entryRfVencimento.value = '';
    if (entryRfTaxaAdmin) entryRfTaxaAdmin.value = '';
    entryTributacao.value = 'Tributado';
    if (entryAutodetectBadge) {
      entryAutodetectBadge.textContent = '';
      entryAutodetectBadge.classList.add('is-hidden');
    }
    if (entryDrawerTitle) entryDrawerTitle.textContent = 'Novo Ativo';
    entrySubmitBtn.textContent = 'Salvar Ativo';
    entryCancelBtn.textContent = 'Limpar';
    showFormError('');
    setDetailsExpanded(false);
    syncBankChipSelection();
    syncClassChipSelection();
    syncTaxSegSelection();
    syncRendaFixaFields();
    updateEntryLivePreview();
    if (focusAfter && !isCoarsePointer() && !isMobileViewport()) {
      entryInstituicao.focus();
    }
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
    if (clientAvatar) {
      clientAvatar.textContent = getClientInitials(activeClient.name);
    }
    const periodLabel = `${MONTH_FULL_NAMES[selectedMonth - 1]} ${selectedYear}`;
    if (periodHeading) {
      periodHeading.textContent = periodLabel;
    }
    if (entryDrawerPeriod) {
      entryDrawerPeriod.textContent = periodLabel;
    }
    if (emptyGuideTitle) {
      emptyGuideTitle.textContent = `Comece sua carteira em ${periodLabel}`;
    }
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

    const cdiShort = formatPercentPair(bench.cdiPct).short;
    const ipcaShort = formatPercentPair(bench.ipcaPct).short;
    const benchStr = `CDI ${cdiShort} · IPCA ${ipcaShort}`;
    if (benchmarksTriggerLabel) benchmarksTriggerLabel.textContent = benchStr;
    if (benchmarksTriggerShort) benchmarksTriggerShort.textContent = `CDI ${cdiShort}`;
    if (emptyBenchSummary) emptyBenchSummary.textContent = benchStr;
    updateBcbButtonState();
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

  function renderAllocationCard(resumo, bankColorMap, classColorMap) {
    if (!allocDonutWrap || !allocLegend) return;
    const isBank = allocViewMode === 'bank';
    if (tabAlocBanco && tabAlocClasse) {
      tabAlocBanco.classList.toggle('is-active', isBank);
      tabAlocBanco.setAttribute('aria-selected', String(isBank));
      tabAlocClasse.classList.toggle('is-active', !isBank);
      tabAlocClasse.setAttribute('aria-selected', String(!isBank));
    }

    const source = isBank ? resumo.instituicoes : resumo.classes;
    const keyField = isBank ? 'instituicao' : 'classe';
    const colorMap = isBank ? bankColorMap : classColorMap;

    const sorted = [...(source || [])]
      .sort((a, b) => (b.pesoCarteiraPct || 0) - (a.pesoCarteiraPct || 0))
      .map((item, idx) => ({
        label: item[keyField],
        pesoCarteiraPct: item.pesoCarteiraPct,
        patrimonioTotal: item.patrimonioTotal,
        color: colorMap.get(String(item[keyField] || '').toLowerCase()) || DASHBOARD_PALETTE[idx % DASHBOARD_PALETTE.length]
      }));

    allocDonutWrap.innerHTML = renderDashboardDonutSvg(sorted, resumo.patrimonioTotal);
    allocLegend.innerHTML = '';

    if (sorted.length === 0) {
      const li = document.createElement('li');
      li.className = 'label-muted';
      li.textContent = 'Sem dados no mês.';
      allocLegend.appendChild(li);
      return;
    }

    const visibleItems = sorted.slice(0, 6);
    if (sorted.length > 6) {
      const restPct = sorted.slice(6).reduce((acc, i) => acc + (i.pesoCarteiraPct || 0), 0);
      visibleItems.push({
        label: `Outros (${sorted.length - 6})`,
        pesoCarteiraPct: restPct,
        color: '#6E6D66'
      });
    }

    for (const item of visibleItems) {
      const li = document.createElement('li');
      li.className = 'alloc-legend-item';

      const left = document.createElement('div');
      left.className = 'alloc-legend-left';
      const dot = document.createElement('span');
      dot.className = 'color-dot';
      dot.style.backgroundColor = item.color;
      const name = document.createElement('span');
      name.className = 'alloc-legend-name';
      name.textContent = item.label;
      left.appendChild(dot);
      left.appendChild(name);

      const pctSpan = document.createElement('span');
      pctSpan.className = 'alloc-legend-pct';
      pctSpan.textContent = formatPercentPair(item.pesoCarteiraPct).short;

      li.appendChild(left);
      li.appendChild(pctSpan);
      allocLegend.appendChild(li);
    }
  }

  function renderBarsVsCdiCard(resumo, cdiPct) {
    if (!instBarsWrap) return;
    const hasCdi = cdiPct !== null && Number.isFinite(Number(cdiPct));
    const cdiNum = hasCdi ? Number(cdiPct) : 0;
    const cdiStr = hasCdi ? formatPercentPair(cdiNum).short : '—';

    if (barsCdiBadge) barsCdiBadge.textContent = `CDI ${cdiStr}`;
    if (barsCdiSubtitle) {
      barsCdiSubtitle.textContent = hasCdi
        ? `Rentabilidade mensal ponderada frente ao CDI (${cdiStr})`
        : 'Rentabilidade mensal ponderada por instituição';
    }

    instBarsWrap.innerHTML = '';
    const items = [...(resumo.instituicoes || [])].sort(
      (a, b) => b.retornoConsolidadoPct - a.retornoConsolidadoPct
    );

    if (items.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'viz-empty';
      empty.textContent = 'Adicione ativos para comparar bancos com o CDI.';
      instBarsWrap.appendChild(empty);
      return;
    }

    const vals = items.map((i) => Number(i.retornoConsolidadoPct) || 0);
    const minVal = Math.min(0, ...vals);
    const maxVal = Math.max(0.2, hasCdi ? cdiNum : 0, ...vals) * 1.15;
    const domainMin = minVal < 0 ? minVal * 1.15 : 0;
    const span = Math.max(0.01, maxVal - domainMin);
    const toPct = (v) => ((v - domainMin) / span) * 100;
    const zeroPct = toPct(0);

    if (hasCdi) {
      const cdiLeft = Math.max(2, Math.min(98, toPct(cdiNum)));
      const overlay = document.createElement('div');
      overlay.className = 'bars-cdi-overlay';
      const line = document.createElement('div');
      line.className = 'bars-cdi-line';
      line.style.left = `${cdiLeft.toFixed(1)}%`;
      const tag = document.createElement('span');
      tag.className = 'bars-cdi-tag';
      tag.textContent = cdiStr;
      line.appendChild(tag);
      overlay.appendChild(line);
      instBarsWrap.appendChild(overlay);
    }

    for (const inst of items.slice(0, 6)) {
      const ret = Number(inst.retornoConsolidadoPct) || 0;
      const row = document.createElement('div');
      row.className = 'bars-row';

      const lbl = document.createElement('span');
      lbl.className = 'bars-label';
      lbl.textContent = inst.instituicao;
      lbl.title = inst.instituicao;

      const track = document.createElement('div');
      track.className = 'bars-track';
      const fill = document.createElement('div');
      fill.className = 'bars-fill';

      const valPct = toPct(ret);
      const startPct = Math.min(zeroPct, valPct);
      const widthPct = Math.max(2, Math.abs(valPct - zeroPct));
      fill.style.left = `${startPct.toFixed(1)}%`;
      fill.style.width = `${widthPct.toFixed(1)}%`;

      let fillColor = '#E09B3D';
      let toneClass = 'is-warning';
      if (ret < 0) {
        fillColor = '#DF665A';
        toneClass = 'is-negative';
      } else if (!hasCdi || ret >= cdiNum) {
        fillColor = '#22A872';
        toneClass = 'is-positive';
      }
      fill.style.backgroundColor = fillColor;
      track.appendChild(fill);

      const valSpan = document.createElement('span');
      valSpan.className = `bars-val ${toneClass}`;
      const rPair = formatPercentPair(ret).short;
      valSpan.textContent = ret > 0 ? `+${rPair}` : rPair;

      row.appendChild(lbl);
      row.appendChild(track);
      row.appendChild(valSpan);
      instBarsWrap.appendChild(row);
    }
  }

  function createInlineCellEditor({
    item,
    field,
    displayValue,
    extraClass = '',
    maskOptions,
    containerEl = entriesTbody
  }) {
    const input = document.createElement('input');
    input.type = 'text';
    input.inputMode = 'decimal';
    input.className = `inline-cell-input mono ${extraClass}`.trim();
    input.value = displayValue;
    input.dataset.entryId = item.id;
    input.dataset.field = field;
    input.dataset.originalValue = displayValue;
    input.setAttribute(
      'aria-label',
      field === 'valor' ? `Valor de ${item.fundo}` : `Retorno de ${item.fundo}`
    );

    attachNumericMask(input, maskOptions);

    const commit = (nextTargetInfo = null) => {
      const parsed = parseLocaleNumber(input.value);
      const currentVal = field === 'valor' ? item.valor : item.retornoPct;
      const isInvalid =
        !Number.isFinite(parsed) || (field === 'valor' && parsed < 0);

      if (isInvalid) {
        input.value = input.dataset.originalValue;
        showStatus(
          field === 'valor'
            ? 'Informe um valor válido (maior ou igual a zero).'
            : 'Informe um retorno percentual válido (ex.: 1,15 ou -0,40).'
        );
        return;
      }

      if (Math.abs(parsed - currentVal) < 1e-9) {
        input.value = formatNumberForInput(currentVal, maskOptions);
        return;
      }

      store.updateEntry(selectedYear, selectedMonth, item.id, { [field]: parsed });
      render();

      if (nextTargetInfo && containerEl) {
        const selector = `.inline-cell-input[data-entry-id="${nextTargetInfo.entryId}"][data-field="${nextTargetInfo.field}"]`;
        const target = containerEl.querySelector(selector);
        if (target) {
          target.focus();
          target.select();
        }
      }
    };

    input.addEventListener('focus', () => {
      input.select();
    });

    input.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') {
        event.preventDefault();
        const allInputs = containerEl
          ? Array.from(containerEl.querySelectorAll('.inline-cell-input'))
          : [];
        const idx = allInputs.indexOf(input);
        const nextInput = idx >= 0 && idx + 1 < allInputs.length ? allInputs[idx + 1] : null;
        const nextInfo = nextInput
          ? { entryId: nextInput.dataset.entryId, field: nextInput.dataset.field }
          : null;
        commit(nextInfo);
        if (!nextInfo) {
          input.blur();
        }
      } else if (event.key === 'Escape') {
        input.value = input.dataset.originalValue;
        input.blur();
      }
    });

    input.addEventListener('blur', (event) => {
      const rel = event.relatedTarget;
      const nextInfo =
        rel &&
        rel.classList?.contains('inline-cell-input') &&
        rel.dataset?.entryId &&
        (!containerEl || containerEl.contains(rel))
          ? { entryId: rel.dataset.entryId, field: rel.dataset.field }
          : null;
      commit(nextInfo);
    });

    return input;
  }

  function openEditEntry(item) {
    editingEntryId = item.id;
    taxManuallyOverridden = true;
    tipoManuallyOverridden = true;
    entryInstituicao.value = item.instituicao;
    entryFundo.value = item.fundo;
    entryClasse.value = item.classe;
    entryTipoAtivo.value = item.tipoAtivo || '';
    if (entryRfVencimento) entryRfVencimento.value = item.dataVencimento || '';
    if (entryRfTaxaAdmin) {
      entryRfTaxaAdmin.value =
        item.taxaAdminPct !== null && Number.isFinite(item.taxaAdminPct)
          ? formatNumberForInput(item.taxaAdminPct, { minDecimals: 2, maxDecimals: 2 })
          : '';
    }
    entryValor.value = formatNumberForInput(item.valor, { minDecimals: 2, maxDecimals: 2 });
    entryRetorno.value = formatNumberForInput(item.retornoPct, {
      allowNegative: true,
      minDecimals: 2,
      maxDecimals: 4
    });
    entryTributacao.value = item.tributacao;
    if (entryAutodetectBadge) {
      entryAutodetectBadge.textContent = '';
      entryAutodetectBadge.classList.add('is-hidden');
    }
    showFormError('');
    openEntryDrawer('edit');
  }

  function deleteEntryItem(item) {
    if (editingEntryId === item.id) {
      resetEntryForm();
      closeEntryDrawer();
    }
    store.removeEntry(selectedYear, selectedMonth, item.id);
    render();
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
    const ativoLabel = numFundos === 1 ? '1 ativo' : `${numFundos} ativos`;
    const fundoLabel = numFundos === 1 ? '1 fundo' : `${numFundos} fundos`;

    if (navAssetsBadge) {
      navAssetsBadge.textContent = String(numFundos);
      navAssetsBadge.classList.toggle('is-zero', numFundos === 0);
    }
    if (bottomNavAssetsBadge) {
      bottomNavAssetsBadge.textContent = String(numFundos);
      bottomNavAssetsBadge.classList.toggle('is-zero', numFundos === 0);
    }

    // Guided Empty State dynamic clone button
    if (emptyCloneBtn && emptyCloneLabel) {
      const prevFilled = store.findPreviousFilledMonth(selectedYear, selectedMonth);
      if (prevFilled) {
        emptyCloneBtn.classList.remove('is-hidden');
        emptyCloneLabel.textContent = `Copiar ${prevFilled.count} ativo(s) de ${MONTH_SHORT_NAMES[prevFilled.month - 1]}/${prevFilled.year}`;
      } else {
        emptyCloneBtn.classList.add('is-hidden');
      }
    }

    const bankColorMap = buildColorMap(resumo.instituicoes, 'instituicao');
    const classColorMap = buildColorMap(resumo.classes, 'classe');

    kpiPatrimonio.textContent = formatBRL(resumo.patrimonioTotal);
    kpiContagemPatrimonio.textContent = `${bancoLabel} · ${ativoLabel}`;

    kpiRendimento2.textContent = pct.short;
    kpiRendimento2.className = 'kpi-value mono';
    kpiRendimento4.textContent = `(${pct.exact})`;
    kpiContagem.textContent = `${bancoLabel} · ${fundoLabel}`;

    const hasPctCdi = resumo.itens.length > 0 && resumo.benchmarks.pctCdi !== null;
    kpiPctCdi.textContent = hasPctCdi ? `${formatPctCdi(resumo.benchmarks.pctCdi)} CDI` : '—';
    kpiPctCdi.className = 'kpi-value mono';

    const alphaSign =
      resumo.itens.length > 0 && resumo.benchmarks.alphaCdiPct !== null
        ? getSignClass(resumo.benchmarks.alphaCdiPct)
        : '';
    kpiAlphaCdi.textContent =
      resumo.itens.length > 0 && resumo.benchmarks.alphaCdiPct !== null
        ? `Diferença: ${formatSignedPp(resumo.benchmarks.alphaCdiPct)} (${formatSignedBps(resumo.benchmarks.alphaCdiBps)})`
        : 'Diferença: —';
    kpiAlphaCdi.className = `kpi-pill mono ${alphaSign}`.trim();
    if (kpiCdiIcon) {
      kpiCdiIcon.className.baseVal = `kpi-icon ${alphaSign || 'is-positive'}`.trim();
    }

    const realVal = resumo.itens.length > 0 ? resumo.benchmarks.retornoRealPct : 0;
    const realPair = formatPercentPair(realVal);
    const realSign = resumo.itens.length > 0 ? getSignClass(realVal) : '';
    kpiRetornoReal.textContent =
      resumo.itens.length > 0 ? `${realVal > 0 ? '+' : ''}${realPair.short}` : '0,00%';
    kpiRetornoReal.className = 'kpi-value mono';
    if (kpiRealBadge) {
      if (resumo.itens.length > 0) {
        kpiRealBadge.classList.remove('is-hidden');
        kpiRealBadge.textContent = realVal >= 0 ? 'Acima IPCA' : 'Abaixo IPCA';
        kpiRealBadge.className = `kpi-pill ${realVal >= 0 ? 'is-positive' : 'is-negative'}`;
      } else {
        kpiRealBadge.classList.add('is-hidden');
      }
    }
    if (kpiRealIcon) {
      kpiRealIcon.className.baseVal = `kpi-icon ${realSign || 'is-positive'}`.trim();
    }
    kpiBenchRef.textContent = `Ref.: CDI ${formatPercentPair(bench.cdiPct).short} · IPCA ${formatPercentPair(bench.ipcaPct).short}`;

    renderAllocationCard(resumo, bankColorMap, classColorMap);
    renderBarsVsCdiCard(resumo, bench.cdiPct);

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
    taxPieWrap.innerHTML = renderTaxSegmentedBarSvg(tax);

    if (taxGrossupSubtitle) {
      taxGrossupSubtitle.textContent = `Comparação equivalente a ${formatPercentPair(config.aliquotaIrPct).short} de IR`;
    }
    if (taxGrossupGain) {
      let grossUpGainPp = 0;
      for (const item of resumo.itens) {
        if (item.grossUpPct !== null && Number.isFinite(item.grossUpPct)) {
          grossUpGainPp += ((item.pesoCarteiraPct || 0) / 100) * (item.grossUpPct - item.retornoPct);
        }
      }
      taxGrossupGain.textContent = `${formatSignedPp(grossUpGainPp)}/mês`;
      taxGrossupGain.className = `mono ${grossUpGainPp >= 0 ? 'is-positive' : 'is-negative'}`;
    }

    renderMonthXray(resumo);

    monthTitle.textContent = `Meus Ativos — ${MONTH_FULL_NAMES[selectedMonth - 1]} ${selectedYear}`;
    monthCount.textContent = ativoLabel;
    sortContribBtn.classList.toggle('btn-active', sortByContribution);

    entriesTbody.innerHTML = '';
    entriesTfoot.innerHTML = '';

    const orderedItems = sortByContribution
      ? [...resumo.itens].sort((a, b) => b.contribuicaoPct - a.contribuicaoPct)
      : resumo.itens;

    const queryClean = searchQuery.trim().toLowerCase();
    const displayItems = queryClean
      ? orderedItems.filter((item) =>
          `${item.instituicao} ${item.fundo} ${item.classe} ${item.tipoAtivo || ''} ${item.tributacao}`
            .toLowerCase()
            .includes(queryClean)
        )
      : orderedItems;

    const maxPeso = Math.max(
      1,
      ...resumo.itens.map((i) => Number(i.pesoCarteiraPct) || 0)
    );

    if (displayItems.length === 0) {
      const tr = document.createElement('tr');
      const td = document.createElement('td');
      td.colSpan = 8;
      td.className = 'empty-row';
      td.textContent = queryClean
        ? `Nenhum ativo encontrado para "${searchQuery.trim()}".`
        : 'Nenhum ativo lançado neste mês.';
      tr.appendChild(td);
      entriesTbody.appendChild(tr);
    } else {
      for (const item of displayItems) {
        const tr = document.createElement('tr');
        const pesoPct = formatPercentPair(item.pesoCarteiraPct);
        const rateTone = getRateToneClass(item.retornoPct, bench.cdiPct);
        const contribSign = getSignClass(item.contribuicaoPct);
        const bankColor =
          bankColorMap.get(String(item.instituicao || '').toLowerCase()) || DASHBOARD_PALETTE[0];

        // Banco + color dot
        const bankTd = document.createElement('td');
        const bankWrap = document.createElement('div');
        bankWrap.className = 'bank-cell';
        const bankDot = document.createElement('span');
        bankDot.className = 'color-dot';
        bankDot.style.backgroundColor = bankColor;
        const bankText = document.createElement('span');
        bankText.textContent = item.instituicao;
        bankWrap.appendChild(bankDot);
        bankWrap.appendChild(bankText);
        bankTd.appendChild(bankWrap);
        tr.appendChild(bankTd);

        // Fundo / Ativo + pills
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
          const taxTagCls =
            item.tributacao === 'Isento'
              ? 'tag-exempt'
              : item.tributacao === 'VGBL' || item.tributacao === 'PGBL'
                ? 'tag-prev'
                : '';
          addTag(item.tributacao, taxTagCls);
        }
        if (item.dataVencimento) {
          addTag(`Venc. ${formatIsoDateBR(item.dataVencimento)}`);
        }
        if (item.taxaAdminPct !== null && Number.isFinite(item.taxaAdminPct) && item.taxaAdminPct > 0) {
          addTag(`Tx Adm ${formatPercentPair(item.taxaAdminPct).short} a.a.`);
        }
        fundTd.appendChild(tagsDiv);
        tr.appendChild(fundTd);

        // Valor (R$) — Edição Inline Direta
        const valTd = document.createElement('td');
        valTd.className = 'num inline-edit-td';
        valTd.appendChild(
          createInlineCellEditor({
            item,
            field: 'valor',
            displayValue: formatNumberForInput(item.valor, { minDecimals: 2, maxDecimals: 2 }),
            maskOptions: { allowNegative: false, minDecimals: 2, maxDecimals: 2 }
          })
        );
        tr.appendChild(valTd);

        // Peso (%) + Cobalt mini progress bar
        const pesoTd = document.createElement('td');
        pesoTd.className = 'num';
        const weightWrap = document.createElement('div');
        weightWrap.className = 'weight-cell';
        const weightVal = document.createElement('span');
        weightVal.textContent = pesoPct.short;
        const track = document.createElement('div');
        track.className = 'weight-bar-track';
        const fill = document.createElement('div');
        fill.className = 'weight-bar-fill';
        const relWidth = item.pesoCarteiraPct > 0 ? Math.max(6, Math.min(100, (item.pesoCarteiraPct / maxPeso) * 100)) : 0;
        fill.style.width = `${relWidth.toFixed(1)}%`;
        track.appendChild(fill);
        weightWrap.appendChild(weightVal);
        weightWrap.appendChild(track);
        pesoTd.appendChild(weightWrap);
        tr.appendChild(pesoTd);

        // Retorno (%) — Edição Inline Direta + Eq. Trib.
        const retTd = document.createElement('td');
        retTd.className = `num inline-edit-td ${rateTone}`.trim();
        retTd.appendChild(
          createInlineCellEditor({
            item,
            field: 'retornoPct',
            displayValue: formatNumberForInput(item.retornoPct, {
              allowNegative: true,
              minDecimals: 2,
              maxDecimals: 4
            }),
            extraClass: `inline-cell-rate ${rateTone}`.trim(),
            maskOptions: { allowNegative: true, minDecimals: 2, maxDecimals: 4 }
          })
        );
        if (item.grossUpPct !== null) {
          const gu = document.createElement('span');
          gu.className = 'sub-metric';
          gu.textContent = `Eq. Trib. ${formatPercentPair(item.grossUpPct).short}`;
          retTd.appendChild(gu);
        }
        tr.appendChild(retTd);

        // Contribuição (p.p. + bps)
        const contribTd = document.createElement('td');
        contribTd.className = `num ${contribSign}`.trim();
        contribTd.textContent = formatSignedPp(item.contribuicaoPct);
        const bpsSpan = document.createElement('span');
        bpsSpan.className = 'sub-metric';
        bpsSpan.textContent = formatSignedBps(item.contribuicaoBps);
        contribTd.appendChild(bpsSpan);
        tr.appendChild(contribTd);

        // % CDI
        const cdiTone =
          item.pctCdi !== null
            ? item.pctCdi < 0
              ? 'is-negative'
              : item.pctCdi >= 100
                ? 'is-positive'
                : 'is-warning'
            : '';
        tr.appendChild(createTextCell(formatPctCdi(item.pctCdi), `num ${cdiTone}`.trim()));

        // Ações (Editar completo no Drawer / Excluir)
        const actionsTd = document.createElement('td');
        actionsTd.className = 'actions-col no-print';
        const actionsWrap = document.createElement('div');
        actionsWrap.className = 'row-actions';

        const editBtn = document.createElement('button');
        editBtn.type = 'button';
        editBtn.className = 'icon-btn';
        editBtn.title = 'Editar todos os dados do ativo';
        editBtn.setAttribute('aria-label', 'Editar todos os dados do ativo');
        editBtn.appendChild(createIconSvg(['M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z']));
        editBtn.addEventListener('click', () => openEditEntry(item));

        const removeBtn = document.createElement('button');
        removeBtn.type = 'button';
        removeBtn.className = 'icon-btn is-danger';
        removeBtn.title = 'Excluir ativo';
        removeBtn.setAttribute('aria-label', 'Excluir ativo');
        removeBtn.appendChild(
          createIconSvg([
            'M3 6h18',
            'M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6',
            'M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2'
          ])
        );
        removeBtn.addEventListener('click', () => deleteEntryItem(item));

        actionsWrap.appendChild(editBtn);
        actionsWrap.appendChild(removeBtn);
        actionsTd.appendChild(actionsWrap);
        tr.appendChild(actionsTd);
        entriesTbody.appendChild(tr);
      }

      const totalTr = document.createElement('tr');
      totalTr.appendChild(createTextCell('Total da Carteira'));
      totalTr.appendChild(createTextCell(ativoLabel, 'label-muted'));
      totalTr.appendChild(createTextCell(formatBRL(resumo.patrimonioTotal), 'num'));
      totalTr.appendChild(createTextCell('100,00%', 'num'));
      totalTr.appendChild(
        createTextCell(`${pct.short} (${pct.exact})`, `num ${signClassTotal}`.trim())
      );
      totalTr.appendChild(
        createTextCell(formatSignedPp(resumo.retornoConsolidadoPct), `num ${signClassTotal}`.trim())
      );
      totalTr.appendChild(createTextCell(formatPctCdi(resumo.benchmarks.pctCdi), `num ${alphaSign}`.trim()));
      totalTr.appendChild(createTextCell('', 'actions-col no-print'));
      entriesTfoot.appendChild(totalTr);
    }

    // Cards empilhados de ativos para celular (<= 640px)
    if (entriesCardsList) {
      entriesCardsList.innerHTML = '';

      if (displayItems.length === 0) {
        const emptyCard = document.createElement('div');
        emptyCard.className = 'entry-card-empty';
        emptyCard.textContent = queryClean
          ? `Nenhum ativo encontrado para "${searchQuery.trim()}".`
          : 'Nenhum ativo lançado neste mês.';
        entriesCardsList.appendChild(emptyCard);
      } else {
        for (const item of displayItems) {
          const card = document.createElement('article');
          card.className = 'entry-card';

          const pesoPct = formatPercentPair(item.pesoCarteiraPct);
          const rateTone = getRateToneClass(item.retornoPct, bench.cdiPct);
          const contribSign = getSignClass(item.contribuicaoPct);
          const bankColor =
            bankColorMap.get(String(item.instituicao || '').toLowerCase()) || DASHBOARD_PALETTE[0];
          const cdiTone =
            item.pctCdi !== null
              ? item.pctCdi < 0
                ? 'is-negative'
                : item.pctCdi >= 100
                  ? 'is-positive'
                  : 'is-warning'
              : '';

          // Cabeçalho do card: Banco + Fundo + Ações
          const head = document.createElement('div');
          head.className = 'entry-card-head';

          const info = document.createElement('div');
          info.className = 'entry-card-info';

          const bankRow = document.createElement('div');
          bankRow.className = 'entry-card-bank';
          const dot = document.createElement('span');
          dot.className = 'color-dot';
          dot.style.backgroundColor = bankColor;
          const bankName = document.createElement('span');
          bankName.textContent = item.instituicao;
          bankRow.appendChild(dot);
          bankRow.appendChild(bankName);
          info.appendChild(bankRow);

          const titleEl = document.createElement('h3');
          titleEl.className = 'entry-card-title';
          titleEl.textContent = item.fundo;
          info.appendChild(titleEl);

          const tagsDiv = document.createElement('div');
          tagsDiv.className = 'fund-tags';
          const addCardTag = (text, extraClass = '') => {
            const span = document.createElement('span');
            span.className = `tag ${extraClass}`.trim();
            span.textContent = text;
            tagsDiv.appendChild(span);
          };
          addCardTag(item.classe);
          if (item.tipoAtivo && item.tipoAtivo.toLowerCase() !== item.classe.toLowerCase()) {
            addCardTag(item.tipoAtivo, item.isento && item.tributacao !== 'Isento' ? 'tag-exempt' : '');
          }
          if (item.tributacao !== 'Tributado') {
            const taxTagCls =
              item.tributacao === 'Isento'
                ? 'tag-exempt'
                : item.tributacao === 'VGBL' || item.tributacao === 'PGBL'
                  ? 'tag-prev'
                  : '';
            addCardTag(item.tributacao, taxTagCls);
          }
          if (item.dataVencimento) {
            addCardTag(`Venc. ${formatIsoDateBR(item.dataVencimento)}`);
          }
          if (item.taxaAdminPct !== null && Number.isFinite(item.taxaAdminPct) && item.taxaAdminPct > 0) {
            addCardTag(`Tx Adm ${formatPercentPair(item.taxaAdminPct).short} a.a.`);
          }
          info.appendChild(tagsDiv);

          const cardActions = document.createElement('div');
          cardActions.className = 'entry-card-actions';

          const cardEditBtn = document.createElement('button');
          cardEditBtn.type = 'button';
          cardEditBtn.className = 'icon-btn';
          cardEditBtn.title = 'Editar todos os dados do ativo';
          cardEditBtn.setAttribute('aria-label', `Editar ${item.fundo}`);
          cardEditBtn.appendChild(createIconSvg(['M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z']));
          cardEditBtn.addEventListener('click', () => openEditEntry(item));

          const cardRemoveBtn = document.createElement('button');
          cardRemoveBtn.type = 'button';
          cardRemoveBtn.className = 'icon-btn is-danger';
          cardRemoveBtn.title = 'Excluir ativo';
          cardRemoveBtn.setAttribute('aria-label', `Excluir ${item.fundo}`);
          cardRemoveBtn.appendChild(
            createIconSvg([
              'M3 6h18',
              'M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6',
              'M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2'
            ])
          );
          cardRemoveBtn.addEventListener('click', () => deleteEntryItem(item));

          cardActions.appendChild(cardEditBtn);
          cardActions.appendChild(cardRemoveBtn);
          head.appendChild(info);
          head.appendChild(cardActions);
          card.appendChild(head);

          // Campos editáveis principais: Valor (R$) e Retorno (%)
          const editGrid = document.createElement('div');
          editGrid.className = 'entry-card-inputs';

          const valField = document.createElement('label');
          valField.className = 'entry-card-field';
          const valLabel = document.createElement('span');
          valLabel.className = 'entry-card-field-label';
          valLabel.textContent = 'Valor (R$)';
          const valBox = document.createElement('div');
          valBox.className = 'entry-card-input-box';
          const valPrefix = document.createElement('span');
          valPrefix.className = 'entry-card-affix';
          valPrefix.textContent = 'R$';
          const valInput = createInlineCellEditor({
            item,
            field: 'valor',
            displayValue: formatNumberForInput(item.valor, { minDecimals: 2, maxDecimals: 2 }),
            extraClass: 'entry-card-inline-input',
            maskOptions: { allowNegative: false, minDecimals: 2, maxDecimals: 2 },
            containerEl: entriesCardsList
          });
          valBox.appendChild(valPrefix);
          valBox.appendChild(valInput);
          valField.appendChild(valLabel);
          valField.appendChild(valBox);

          const retField = document.createElement('label');
          retField.className = 'entry-card-field';
          const retLabel = document.createElement('span');
          retLabel.className = 'entry-card-field-label';
          retLabel.textContent = 'Retorno (%)';
          const retBox = document.createElement('div');
          retBox.className = 'entry-card-input-box';
          const retInput = createInlineCellEditor({
            item,
            field: 'retornoPct',
            displayValue: formatNumberForInput(item.retornoPct, {
              allowNegative: true,
              minDecimals: 2,
              maxDecimals: 4
            }),
            extraClass: `entry-card-inline-input ${rateTone}`.trim(),
            maskOptions: { allowNegative: true, minDecimals: 2, maxDecimals: 4 },
            containerEl: entriesCardsList
          });
          const signBtn = document.createElement('button');
          signBtn.type = 'button';
          signBtn.className = 'sign-toggle-btn entry-card-sign-btn';
          signBtn.textContent = '±';
          signBtn.setAttribute('aria-label', `Alternar sinal do retorno de ${item.fundo}`);
          signBtn.addEventListener('click', (ev) => {
            ev.preventDefault();
            toggleNumericInputSign(retInput);
          });
          const retSuffix = document.createElement('span');
          retSuffix.className = 'entry-card-affix';
          retSuffix.textContent = '%';
          retBox.appendChild(signBtn);
          retBox.appendChild(retInput);
          retBox.appendChild(retSuffix);
          retField.appendChild(retLabel);
          retField.appendChild(retBox);
          if (item.grossUpPct !== null) {
            const gu = document.createElement('span');
            gu.className = 'sub-metric mono';
            gu.textContent = `Eq. Trib. ${formatPercentPair(item.grossUpPct).short}`;
            retField.appendChild(gu);
          }

          editGrid.appendChild(valField);
          editGrid.appendChild(retField);
          card.appendChild(editGrid);

          // Rodapé de métricas (Peso, Contribuição, % CDI)
          const metricsRow = document.createElement('div');
          metricsRow.className = 'entry-card-metrics';

          const pesoMetric = document.createElement('div');
          pesoMetric.className = 'entry-card-metric';
          const pesoLbl = document.createElement('span');
          pesoLbl.className = 'entry-card-metric-label';
          pesoLbl.textContent = 'Peso';
          const pesoVal = document.createElement('strong');
          pesoVal.className = 'mono';
          pesoVal.textContent = pesoPct.short;
          const mTrack = document.createElement('div');
          mTrack.className = 'weight-bar-track entry-card-weight-track';
          const mFill = document.createElement('div');
          mFill.className = 'weight-bar-fill';
          const relW = item.pesoCarteiraPct > 0 ? Math.max(6, Math.min(100, (item.pesoCarteiraPct / maxPeso) * 100)) : 0;
          mFill.style.width = `${relW.toFixed(1)}%`;
          mTrack.appendChild(mFill);
          pesoMetric.appendChild(pesoLbl);
          pesoMetric.appendChild(pesoVal);
          pesoMetric.appendChild(mTrack);

          const contribMetric = document.createElement('div');
          contribMetric.className = 'entry-card-metric';
          const contribLbl = document.createElement('span');
          contribLbl.className = 'entry-card-metric-label';
          contribLbl.textContent = 'Contrib.';
          const contribVal = document.createElement('strong');
          contribVal.className = `mono ${contribSign}`.trim();
          contribVal.textContent = formatSignedPp(item.contribuicaoPct);
          const contribSub = document.createElement('span');
          contribSub.className = 'sub-metric mono';
          contribSub.textContent = formatSignedBps(item.contribuicaoBps);
          contribMetric.appendChild(contribLbl);
          contribMetric.appendChild(contribVal);
          contribMetric.appendChild(contribSub);

          const cdiMetric = document.createElement('div');
          cdiMetric.className = 'entry-card-metric';
          const cdiLbl = document.createElement('span');
          cdiLbl.className = 'entry-card-metric-label';
          cdiLbl.textContent = '% CDI';
          const cdiVal = document.createElement('strong');
          cdiVal.className = `mono ${cdiTone}`.trim();
          cdiVal.textContent = formatPctCdi(item.pctCdi);
          cdiMetric.appendChild(cdiLbl);
          cdiMetric.appendChild(cdiVal);

          metricsRow.appendChild(pesoMetric);
          metricsRow.appendChild(contribMetric);
          metricsRow.appendChild(cdiMetric);
          card.appendChild(metricsRow);

          entriesCardsList.appendChild(card);
        }

        // Card de Total Consolidado no rodapé da lista móvel
        const totalCard = document.createElement('div');
        totalCard.className = 'entry-card entry-card-total';
        totalCard.innerHTML = `
          <div class="entry-card-total-head">
            <span>Total da Carteira</span>
            <span class="label-muted mono">${ativoLabel}</span>
          </div>
          <div class="entry-card-total-grid">
            <div class="entry-card-metric">
              <span class="entry-card-metric-label">Patrimônio</span>
              <strong class="mono">${formatBRL(resumo.patrimonioTotal)}</strong>
            </div>
            <div class="entry-card-metric">
              <span class="entry-card-metric-label">Retorno</span>
              <strong class="mono ${signClassTotal}">${pct.short}</strong>
              <span class="sub-metric mono">(${pct.exact})</span>
            </div>
            <div class="entry-card-metric">
              <span class="entry-card-metric-label">% CDI</span>
              <strong class="mono ${alphaSign}">${formatPctCdi(resumo.benchmarks.pctCdi)}</strong>
            </div>
          </div>
        `;
        entriesCardsList.appendChild(totalCard);
      }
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
        const tone = getRateToneClass(inst.retornoConsolidadoPct, bench.cdiPct);
        const bankColor =
          bankColorMap.get(String(inst.instituicao || '').toLowerCase()) || DASHBOARD_PALETTE[0];

        const bankTd = document.createElement('td');
        const bankWrap = document.createElement('div');
        bankWrap.className = 'bank-cell';
        const dot = document.createElement('span');
        dot.className = 'color-dot';
        dot.style.backgroundColor = bankColor;
        const nameSpan = document.createElement('span');
        nameSpan.textContent = inst.instituicao;
        bankWrap.appendChild(dot);
        bankWrap.appendChild(nameSpan);
        bankTd.appendChild(bankWrap);
        tr.appendChild(bankTd);

        tr.appendChild(createTextCell(String(inst.quantidadeFundos), 'num'));
        tr.appendChild(createTextCell(formatBRL(inst.patrimonioTotal), 'num'));
        tr.appendChild(createTextCell(instPeso.short, 'num'));
        tr.appendChild(createTextCell(instPct.short, `num ${tone}`.trim()));
        tr.appendChild(
          createTextCell(formatSignedPp(inst.contribuicaoPct), `num ${getSignClass(inst.contribuicaoPct)}`.trim())
        );
        tr.appendChild(createTextCell(formatPctCdi(inst.pctCdi), `num ${tone}`.trim()));
        institutionsTbody.appendChild(tr);
      }

      const totalInstTr = document.createElement('tr');
      totalInstTr.appendChild(createTextCell('Total Consolidado'));
      totalInstTr.appendChild(createTextCell(String(numFundos), 'num'));
      totalInstTr.appendChild(createTextCell(formatBRL(resumo.patrimonioTotal), 'num'));
      totalInstTr.appendChild(createTextCell('100,00%', 'num'));
      totalInstTr.appendChild(createTextCell(pct.short, `num ${signClassTotal}`.trim()));
      totalInstTr.appendChild(
        createTextCell(formatSignedPp(resumo.retornoConsolidadoPct), `num ${signClassTotal}`.trim())
      );
      totalInstTr.appendChild(createTextCell(formatPctCdi(resumo.benchmarks.pctCdi), `num ${alphaSign}`.trim()));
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
        const tone = getRateToneClass(cls.retornoConsolidadoPct, bench.cdiPct);
        const clsColor =
          classColorMap.get(String(cls.classe || '').toLowerCase()) || DASHBOARD_PALETTE[0];

        const clsTd = document.createElement('td');
        const clsWrap = document.createElement('div');
        clsWrap.className = 'bank-cell';
        const dot = document.createElement('span');
        dot.className = 'color-dot';
        dot.style.backgroundColor = clsColor;
        const nameSpan = document.createElement('span');
        nameSpan.textContent = cls.classe;
        clsWrap.appendChild(dot);
        clsWrap.appendChild(nameSpan);
        clsTd.appendChild(clsWrap);
        tr.appendChild(clsTd);

        tr.appendChild(createTextCell(String(cls.quantidadeFundos), 'num'));
        tr.appendChild(createTextCell(formatBRL(cls.patrimonioTotal), 'num'));
        tr.appendChild(createTextCell(clsPeso.short, 'num'));
        tr.appendChild(createTextCell(clsPct.short, `num ${tone}`.trim()));
        tr.appendChild(
          createTextCell(formatSignedPp(cls.contribuicaoPct), `num ${getSignClass(cls.contribuicaoPct)}`.trim())
        );
        tr.appendChild(createTextCell(formatPctCdi(cls.pctCdi), `num ${tone}`.trim()));
        classesTbody.appendChild(tr);
      }

      const totalClsTr = document.createElement('tr');
      totalClsTr.appendChild(createTextCell('Total por Classe'));
      totalClsTr.appendChild(createTextCell(String(numFundos), 'num'));
      totalClsTr.appendChild(createTextCell(formatBRL(resumo.patrimonioTotal), 'num'));
      totalClsTr.appendChild(createTextCell('100,00%', 'num'));
      totalClsTr.appendChild(createTextCell(pct.short, `num ${signClassTotal}`.trim()));
      totalClsTr.appendChild(
        createTextCell(formatSignedPp(resumo.retornoConsolidadoPct), `num ${signClassTotal}`.trim())
      );
      totalClsTr.appendChild(createTextCell(formatPctCdi(resumo.benchmarks.pctCdi), `num ${alphaSign}`.trim()));
      classesTfoot.appendChild(totalClsTr);
    }

    updateEntryLivePreview();
    updateViewVisibility();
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

    annualTitle.textContent = `Histórico Anual Composto — ${selectedYear}`;
    annualMonthsCount.textContent =
      anual.mesesComLancamento === 1
        ? '1 mês com lançamentos'
        : `${anual.mesesComLancamento} meses com lançamentos`;

    annualRendimento2.textContent = pctAnual.short;
    annualRendimento2.className = 'annual-value';
    annualRendimento4.textContent = `(${pctAnual.exact})`;

    annualPctCdi.textContent =
      anual.benchmarks.pctCdiAnual !== null ? `${formatPctCdi(anual.benchmarks.pctCdiAnual)} CDI` : '—';
    annualPctCdi.className = 'annual-value';

    const realAnualVal = anual.benchmarks.retornoRealAnualPct;
    const realAnual = formatPercentPair(realAnualVal);
    annualRetornoReal.textContent =
      anual.mesesComLancamento > 0 ? `${realAnualVal > 0 ? '+' : ''}${realAnual.short}` : '0,00%';
    annualRetornoReal.className =
      `annual-value ${anual.mesesComLancamento > 0 ? getSignClass(realAnualVal) : ''}`.trim();

    renderAnnualXray(anual);

    if (annualCurveLegend && annualCurveSvgWrap) {
      const cdiAnualStr =
        anual.benchmarks.cdiAnualCompostoPct !== null && anual.benchmarks.cdiAnualCompostoPct !== undefined
          ? `${anual.benchmarks.cdiAnualCompostoPct > 0 ? '+' : ''}${formatPercentPair(anual.benchmarks.cdiAnualCompostoPct).short}`
          : '—';
      const portAnualStr =
        anual.mesesComLancamento > 0
          ? `${anual.rendimentoAnualCompostoPct > 0 ? '+' : ''}${pctAnual.short}`
          : '0,00%';
      annualCurveLegend.innerHTML = `
        <span class="curve-legend-item"><span class="curve-swatch-solid"></span><strong>Carteira Acumulada (${portAnualStr})</strong></span>
        <span class="curve-legend-item"><span class="curve-swatch-dashed"></span><span>CDI Acumulado (${cdiAnualStr})</span></span>
      `;
      annualCurveSvgWrap.innerHTML = renderAnnualCurveSvg(anual, selectedMonth, {
        mode: getAnnualCurveMode()
      });
    }

    annualTbody.innerHTML = '';
    for (const row of anual.meses) {
      const tr = document.createElement('tr');
      const isSelected = row.mes === selectedMonth;
      tr.className = [
        'annual-row',
        row.temLancamentos ? '' : 'is-empty',
        isSelected ? 'is-selected-month' : ''
      ]
        .filter(Boolean)
        .join(' ');

      const pct = formatPercentPair(row.retornoConsolidadoPct);
      const tone = row.temLancamentos ? getRateToneClass(row.retornoConsolidadoPct, row.cdiPct) : '';
      const monthLabel = isSelected
        ? `${MONTH_FULL_NAMES[row.mes - 1]} ${selectedYear} (Ativo)`
        : `${MONTH_FULL_NAMES[row.mes - 1]} ${selectedYear}`;

      tr.appendChild(createTextCell(monthLabel));
      tr.appendChild(
        createTextCell(row.temLancamentos ? formatBRL(row.patrimonioTotal) : '—', 'num')
      );
      tr.appendChild(
        createTextCell(
          row.temLancamentos ? `${pct.short} (${pct.exact})` : '—',
          `num ${tone}`.trim()
        )
      );
      tr.appendChild(
        createTextCell(row.cdiPct !== null ? formatPercentPair(row.cdiPct).short : '—', 'num')
      );
      tr.appendChild(
        createTextCell(row.temLancamentos ? formatPctCdi(row.pctCdi) : '—', `num ${tone}`.trim())
      );
      tr.appendChild(
        createTextCell(
          row.temLancamentos
            ? `${row.retornoRealPct > 0 ? '+' : ''}${formatPercentPair(row.retornoRealPct).short}`
            : '—',
          `num ${row.temLancamentos ? getSignClass(row.retornoRealPct) : ''}`.trim()
        )
      );

      tr.addEventListener('click', () => {
        selectedMonth = row.mes;
        cloneConfirmBar.classList.add('is-hidden');
        resetEntryForm();
        setActiveView('resumo');
        render();
        syncBcbBenchmarksForPeriod(selectedYear, selectedMonth, { force: false, silent: true });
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

  function stepPeriod(deltaMonths) {
    let nextMonth = selectedMonth + deltaMonths;
    let nextYear = selectedYear;
    if (nextMonth < 1) {
      nextMonth = 12;
      nextYear -= 1;
    } else if (nextMonth > 12) {
      nextMonth = 1;
      nextYear += 1;
    }
    const availableYears = store.getAvailableYears([2025, 2026, 2027]);
    if (!availableYears.includes(nextYear)) {
      if (deltaMonths < 0) {
        nextYear = availableYears[0];
        nextMonth = 1;
      } else {
        nextYear = availableYears[availableYears.length - 1];
        nextMonth = 12;
      }
    }
    selectedYear = nextYear;
    selectedMonth = nextMonth;
    cloneConfirmBar.classList.add('is-hidden');
    resetEntryForm();
    render();
    syncBcbBenchmarksForPeriod(selectedYear, selectedMonth, { force: false, silent: true });
  }

  // Top selectors & Client CRUD
  clientSelect.addEventListener('change', (event) => {
    store.selectClient(event.target.value);
    closeClientEditor();
    resetEntryForm();
    showStatus('');
    render();
  });

  yearSelect.addEventListener('change', (event) => {
    selectedYear = Number(event.target.value);
    cloneConfirmBar.classList.add('is-hidden');
    resetEntryForm();
    render();
    syncBcbBenchmarksForPeriod(selectedYear, selectedMonth, { force: false, silent: true });
  });

  monthSelect.addEventListener('change', (event) => {
    selectedMonth = Number(event.target.value);
    cloneConfirmBar.classList.add('is-hidden');
    resetEntryForm();
    render();
    syncBcbBenchmarksForPeriod(selectedYear, selectedMonth, { force: false, silent: true });
  });

  if (prevMonthBtn) {
    prevMonthBtn.addEventListener('click', () => stepPeriod(-1));
  }
  if (nextMonthBtn) {
    nextMonthBtn.addEventListener('click', () => stepPeriod(1));
  }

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
    closeClientEditor();
    resetEntryForm();
    render();
  });

  deleteClientBtn.addEventListener('click', () => {
    const active = store.getActiveClient();
    if (!active) return;
    store.deleteClient(active.id);
    closeClientEditor();
    resetEntryForm();
    render();
  });

  function loadDemoAndNotify() {
    store.loadSamplePortfolio(selectedYear, selectedMonth);
    closeClientEditor();
    resetEntryForm();
    showStatus('Carteira demo carregada com 8 ativos (5 bancos, 4 classes, ativos isentos e previdência).');
    render();
  }

  loadSampleBtn.addEventListener('click', loadDemoAndNotify);

  // Empty Month Onboarding Actions
  if (emptyAddBtn) {
    emptyAddBtn.addEventListener('click', () => {
      resetEntryForm();
      openEntryDrawer('create');
    });
  }
  if (emptyDemoBtn) {
    emptyDemoBtn.addEventListener('click', loadDemoAndNotify);
  }
  if (emptySyncBcbBtn) {
    emptySyncBcbBtn.addEventListener('click', () => {
      syncBcbBenchmarksForPeriod(selectedYear, selectedMonth, { force: true, silent: false });
    });
  }
  if (emptyEditBenchBtn) {
    emptyEditBenchBtn.addEventListener('click', () => {
      setBenchmarksPopoverOpen(true, { focusCdi: true });
    });
  }
  if (emptyCloneBtn) {
    emptyCloneBtn.addEventListener('click', () => {
      const res = store.clonePreviousMonth(selectedYear, selectedMonth, { overwrite: false });
      if (res.cloned) {
        setActiveView('lancamentos');
        showStatus(
          `${res.count} ativo(s) copiados de ${MONTH_FULL_NAMES[res.sourceMonth - 1]}/${res.sourceYear}. Clique em Valor ou Retorno na tabela para atualizar.`
        );
        render();
      }
    });
  }

  if (gotoLancamentosBtn) {
    gotoLancamentosBtn.addEventListener('click', () => {
      setActiveView('lancamentos');
    });
  }

  // Benchmarks Popover & Config listeners
  if (benchmarksPopoverBtn) {
    benchmarksPopoverBtn.addEventListener('click', (event) => {
      event.stopPropagation();
      const isHidden = benchmarksPopover.classList.contains('is-hidden');
      setBenchmarksPopoverOpen(isHidden);
    });
  }
  if (benchmarksPopoverClose) {
    benchmarksPopoverClose.addEventListener('click', () => setBenchmarksPopoverOpen(false));
  }
  if (benchmarksBackdrop) {
    benchmarksBackdrop.addEventListener('click', () => setBenchmarksPopoverOpen(false));
  }
  document.addEventListener('click', (event) => {
    const helpBtn = event.target?.closest?.('.help-tip');
    if (helpBtn) {
      event.preventDefault();
      event.stopPropagation();
      showTouchTooltip(helpBtn);
      return;
    }
    if (touchTooltip && !touchTooltip.classList.contains('is-hidden') && !touchTooltip.contains(event.target)) {
      hideTouchTooltip();
    }
    if (
      benchmarksPopover &&
      !benchmarksPopover.classList.contains('is-hidden') &&
      benchmarksPopoverWrap &&
      !benchmarksPopoverWrap.contains(event.target)
    ) {
      setBenchmarksPopoverOpen(false);
    }
  });

  // Botões ± para inversão rápida de sinal em teclados móveis iOS/Android
  const signToggleBtns = Array.from(document.querySelectorAll('.sign-toggle-btn[data-sign-target]'));
  for (const btn of signToggleBtns) {
    btn.addEventListener('click', (event) => {
      event.preventDefault();
      const targetEl = document.getElementById(btn.dataset.signTarget);
      toggleNumericInputSign(targetEl);
    });
  }

  function saveMonthBenchmarks() {
    const cdiPct = parseLocaleNumber(benchmarkCdiInput.value);
    const ipcaPct = parseLocaleNumber(benchmarkIpcaInput.value);
    if (!Number.isFinite(cdiPct) || !Number.isFinite(ipcaPct)) return;
    bcbSyncedMonths.delete(`${selectedYear}-${selectedMonth}`);
    store.setBenchmark(selectedYear, selectedMonth, { cdiPct, ipcaPct });
    render();
  }

  benchmarkCdiInput.addEventListener('change', saveMonthBenchmarks);
  benchmarkIpcaInput.addEventListener('change', saveMonthBenchmarks);

  if (syncBcbBtn) {
    syncBcbBtn.addEventListener('click', () => {
      syncBcbBenchmarksForPeriod(selectedYear, selectedMonth, { force: true, silent: false });
    });
  }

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

  // Clone Previous Month (Meus Ativos)
  clonePrevBtn.addEventListener('click', () => {
    const res = store.clonePreviousMonth(selectedYear, selectedMonth, { overwrite: false });
    if (res.cloned) {
      cloneConfirmBar.classList.add('is-hidden');
      showStatus(
        `${res.count} ativo(s) copiados de ${MONTH_FULL_NAMES[res.sourceMonth - 1]}/${res.sourceYear}. Clique em Valor ou Retorno para atualizar.`
      );
      render();
    } else if (res.reason === 'TARGET_NOT_EMPTY') {
      cloneConfirmBar.classList.remove('is-hidden');
    } else {
      showStatus('Nenhum mês anterior com lançamentos foi encontrado para copiar.');
    }
  });

  cloneConfirmYes.addEventListener('click', () => {
    const res = store.clonePreviousMonth(selectedYear, selectedMonth, { overwrite: true });
    cloneConfirmBar.classList.add('is-hidden');
    if (res.cloned) {
      showStatus(
        `Mês substituído com ${res.count} ativo(s) de ${MONTH_FULL_NAMES[res.sourceMonth - 1]}/${res.sourceYear}.`
      );
      render();
    } else {
      showStatus('Nenhum mês anterior encontrado para copiar.');
    }
  });

  cloneConfirmNo.addEventListener('click', () => {
    cloneConfirmBar.classList.add('is-hidden');
  });

  // Sort by contribution & live search
  sortContribBtn.addEventListener('click', () => {
    sortByContribution = !sortByContribution;
    render();
  });

  if (searchAtivosInput) {
    searchAtivosInput.addEventListener('input', () => {
      searchQuery = searchAtivosInput.value || '';
      render();
    });
  }

  // Allocation Donut mode tabs
  if (tabAlocBanco) {
    tabAlocBanco.addEventListener('click', () => {
      allocViewMode = 'bank';
      if (lastMonthSummary) {
        renderAllocationCard(
          lastMonthSummary,
          buildColorMap(lastMonthSummary.instituicoes, 'instituicao'),
          buildColorMap(lastMonthSummary.classes, 'classe')
        );
      }
    });
  }

  if (tabAlocClasse) {
    tabAlocClasse.addEventListener('click', () => {
      allocViewMode = 'class';
      if (lastMonthSummary) {
        renderAllocationCard(
          lastMonthSummary,
          buildColorMap(lastMonthSummary.instituicoes, 'instituicao'),
          buildColorMap(lastMonthSummary.classes, 'classe')
        );
      }
    });
  }

  // Entry Drawer controls
  if (openEntryDrawerBtn) {
    openEntryDrawerBtn.addEventListener('click', () => {
      resetEntryForm();
      openEntryDrawer('create');
    });
  }
  if (bottomNavNewBtn) {
    bottomNavNewBtn.addEventListener('click', () => {
      resetEntryForm();
      openEntryDrawer('create');
    });
  }
  if (entryDrawerClose) {
    entryDrawerClose.addEventListener('click', () => {
      resetEntryForm();
      closeEntryDrawer();
    });
  }
  if (entryDrawerBackdrop) {
    entryDrawerBackdrop.addEventListener('click', () => {
      resetEntryForm();
      closeEntryDrawer();
    });
  }

  if (entryDetailsToggle && entryOptionalDetails) {
    entryDetailsToggle.addEventListener('click', () => {
      const currentlyHidden = entryOptionalDetails.classList.contains('is-hidden');
      setDetailsExpanded(currentlyHidden);
    });
  }

  for (const chip of bankChips) {
    chip.addEventListener('click', () => {
      entryInstituicao.value = chip.dataset.bankChip || '';
      syncBankChipSelection();
      if (!isCoarsePointer()) {
        entryFundo.focus();
      }
    });
  }

  for (const chip of classChips) {
    chip.addEventListener('click', () => {
      entryClasse.value = chip.dataset.classChip || '';
      syncClassChipSelection();
    });
  }

  entryInstituicao.addEventListener('input', syncBankChipSelection);
  entryClasse.addEventListener('input', syncClassChipSelection);
  entryFundo.addEventListener('input', applyAssetNameAutoDetection);
  entryTipoAtivo.addEventListener('input', () => {
    tipoManuallyOverridden = true;
    syncRendaFixaFields();
  });
  entryTipoAtivo.addEventListener('change', () => {
    tipoManuallyOverridden = true;
    syncRendaFixaFields();
  });
  if (entryRfVencimento) {
    entryRfVencimento.addEventListener('change', updateDetailsSummary);
  }

  for (const btn of taxSegBtns) {
    btn.addEventListener('click', () => {
      taxManuallyOverridden = true;
      entryTributacao.value = btn.dataset.taxVal || 'Tributado';
      syncTaxSegSelection();
      updateEntryLivePreview();
    });
  }

  entryTributacao.addEventListener('change', () => {
    taxManuallyOverridden = true;
    syncTaxSegSelection();
    updateEntryLivePreview();
  });

  entryValor.addEventListener('input', updateEntryLivePreview);
  entryRetorno.addEventListener('input', updateEntryLivePreview);

  document.addEventListener('keydown', (event) => {
    const tag = (event.target?.tagName || '').toLowerCase();
    const isTyping = tag === 'input' || tag === 'textarea' || tag === 'select';
    if (event.key === 'Escape') {
      hideTouchTooltip();
      if (benchmarksPopover && !benchmarksPopover.classList.contains('is-hidden')) {
        setBenchmarksPopoverOpen(false);
      }
      if (entryDrawer && !entryDrawer.classList.contains('is-hidden')) {
        resetEntryForm();
        closeEntryDrawer();
      }
      if (appSidebar && appSidebar.classList.contains('is-open')) {
        setSidebarOpen(false, { returnFocus: true });
      }
    } else if (!isTyping && !event.ctrlKey && !event.metaKey && !event.altKey && (event.key === 'n' || event.key === 'N')) {
      event.preventDefault();
      resetEntryForm();
      openEntryDrawer('create');
    }
  });

  // Sidebar Navigation, Bottom Nav & Off-Canvas Menu
  for (const item of navItems) {
    item.addEventListener('click', () => {
      const targetView = item.dataset.view;
      if (targetView) {
        setActiveView(targetView);
      }
      setSidebarOpen(false);
    });
  }

  for (const item of bottomNavItems) {
    item.addEventListener('click', () => {
      const targetView = item.dataset.view;
      if (targetView) {
        setActiveView(targetView);
      }
      setSidebarOpen(false);
      window.scrollTo?.({ top: 0, behavior: 'smooth' });
    });
  }

  if (mobileMenuBtn && appSidebar) {
    mobileMenuBtn.addEventListener('click', () => {
      const willOpen = !appSidebar.classList.contains('is-open');
      setSidebarOpen(willOpen);
    });
  }
  if (sidebarCloseBtn) {
    sidebarCloseBtn.addEventListener('click', () => setSidebarOpen(false, { returnFocus: true }));
  }
  if (sidebarBackdrop) {
    sidebarBackdrop.addEventListener('click', () => setSidebarOpen(false, { returnFocus: true }));
  }

  // Re-adaptar curva anual SVG e overlays ao girar tablet/redimensionar
  if (typeof window !== 'undefined') {
    let lastCurveMode = getAnnualCurveMode();
    const handleViewportChange = () => {
      hideTouchTooltip();
      if (window.innerWidth > 1024 && appSidebar?.classList.contains('is-open')) {
        setSidebarOpen(false);
      }
      if (benchmarksPopover && !benchmarksPopover.classList.contains('is-hidden')) {
        document.body.classList.toggle('popover-open', isMobileViewport());
        positionBenchmarksPopover();
      }
      const nextMode = getAnnualCurveMode();
      if (nextMode !== lastCurveMode) {
        lastCurveMode = nextMode;
        if (lastAnnualSummary && annualCurveSvgWrap) {
          annualCurveSvgWrap.innerHTML = renderAnnualCurveSvg(lastAnnualSummary, selectedMonth, {
            mode: nextMode
          });
        }
      }
    };
    window.addEventListener('resize', handleViewportChange, { passive: true });
    window.addEventListener('scroll', hideTouchTooltip, { passive: true });
  }

  // Backup JSON & Print PDF
  backupExportBtn.addEventListener('click', () => {
    setSidebarOpen(false);
    const json = store.exportBackupJson();
    triggerDownload(
      `backup-consolidador-${new Date().toISOString().slice(0, 10)}.json`,
      json,
      'application/json;charset=utf-8'
    );
    showStatus('Backup completo em JSON exportado.');
  });

  printReportBtn.addEventListener('click', () => {
    setSidebarOpen(false);
    window.print();
  });

  // Entry Form submit/cancel
  entryCancelBtn.addEventListener('click', () => {
    const wasEditing = Boolean(editingEntryId);
    resetEntryForm();
    if (wasEditing) {
      closeEntryDrawer();
    }
  });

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
      showFormError('Informe o Banco (Instituição).');
      return;
    }
    if (!fundo) {
      showFormError('Informe o nome do Ativo ou Fundo.');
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

    const isRf = isRendaFixaSelection();
    const dataVencimento = isRf && entryRfVencimento ? entryRfVencimento.value.trim() : '';
    const rawTaxa = isRf && entryRfTaxaAdmin ? entryRfTaxaAdmin.value.trim() : '';
    const parsedTaxa = rawTaxa ? parseLocaleNumber(rawTaxa) : null;
    if (isRf && rawTaxa && (!Number.isFinite(parsedTaxa) || parsedTaxa < 0)) {
      showFormError('Informe uma Taxa de Administração válida (maior ou igual a zero).');
      return;
    }

    const payload = {
      instituicao,
      fundo,
      classe,
      tipoAtivo,
      tributacao,
      dataVencimento,
      taxaAdminPct: parsedTaxa,
      valor,
      retornoPct
    };

    const wasEditing = Boolean(editingEntryId);
    if (wasEditing) {
      store.updateEntry(selectedYear, selectedMonth, editingEntryId, payload);
    } else {
      store.addEntry(selectedYear, selectedMonth, payload);
    }

    const keepAdding = Boolean(entryKeepAdding && entryKeepAdding.checked) && !wasEditing;
    resetEntryForm({ focusAfter: keepAdding });
    if (!keepAdding) {
      closeEntryDrawer();
    } else {
      showStatus(`"${fundo}" salvo em ${MONTH_FULL_NAMES[selectedMonth - 1]}/${selectedYear}. Adicione o próximo!`);
    }
    render();
  });

  // Masks on all numeric inputs
  attachNumericMask(entryValor, { allowNegative: false, minDecimals: 2, maxDecimals: 2 });
  attachNumericMask(entryRetorno, { allowNegative: true, minDecimals: 2, maxDecimals: 4 });
  if (entryRfTaxaAdmin) {
    attachNumericMask(entryRfTaxaAdmin, { allowNegative: false, minDecimals: 2, maxDecimals: 2 });
  }
  attachNumericMask(benchmarkCdiInput, { allowNegative: true, minDecimals: 2, maxDecimals: 4 });
  attachNumericMask(benchmarkIpcaInput, { allowNegative: true, minDecimals: 2, maxDecimals: 4 });

  setActiveView('resumo');
  render();
  syncBcbBenchmarksForPeriod(selectedYear, selectedMonth, { force: false, silent: true });
}

if (typeof document !== 'undefined') {
  initApp();
}
