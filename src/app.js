import { consolidarMes, consolidarAno } from './domain/calculator.js';
import { createPortfolioStore } from './domain/storage.js';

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

export function initApp() {
  const store = createPortfolioStore(window.localStorage);

  let selectedYear = 2026;
  let selectedMonth = 1;
  let editingEntryId = null;
  let clientEditorMode = null;

  const clientSelect = document.getElementById('client-select');
  const newClientBtn = document.getElementById('new-client-btn');
  const renameClientBtn = document.getElementById('rename-client-btn');
  const deleteClientBtn = document.getElementById('delete-client-btn');
  const yearSelect = document.getElementById('year-select');
  const loadSampleBtn = document.getElementById('load-sample-btn');

  const clientEditorForm = document.getElementById('client-editor-form');
  const clientEditorLabel = document.getElementById('client-editor-label');
  const clientEditorInput = document.getElementById('client-editor-input');
  const clientEditorCancel = document.getElementById('client-editor-cancel');

  const monthNav = document.getElementById('month-nav');
  const kpiInicial = document.getElementById('kpi-inicial');
  const kpiRendimento2 = document.getElementById('kpi-rendimento-2');
  const kpiRendimento4 = document.getElementById('kpi-rendimento-4');
  const kpiGanho = document.getElementById('kpi-ganho');
  const kpiFinal = document.getElementById('kpi-final');

  const monthTitle = document.getElementById('month-title');
  const monthCount = document.getElementById('month-count');
  const entryForm = document.getElementById('entry-form');
  const entryInstituicao = document.getElementById('entry-instituicao');
  const entrySaldo = document.getElementById('entry-saldo');
  const entryRendimento = document.getElementById('entry-rendimento');
  const entrySubmitBtn = document.getElementById('entry-submit-btn');
  const entryCancelBtn = document.getElementById('entry-cancel-btn');
  const formError = document.getElementById('form-error');
  const entriesTbody = document.getElementById('entries-tbody');
  const entriesTfoot = document.getElementById('entries-tfoot');

  const annualTitle = document.getElementById('annual-title');
  const annualMonthsCount = document.getElementById('annual-months-count');
  const annualRendimento2 = document.getElementById('annual-rendimento-2');
  const annualRendimento4 = document.getElementById('annual-rendimento-4');
  const annualGanho = document.getElementById('annual-ganho');
  const annualTbody = document.getElementById('annual-tbody');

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

  function renderTopSelectors() {
    const clients = store.getClients();
    const active = store.getActiveClient();

    clientSelect.innerHTML = '';
    for (const c of clients) {
      const opt = document.createElement('option');
      opt.value = c.id;
      opt.textContent = c.name;
      if (active && c.id === active.id) {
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
  }

  function renderMonthNav(activeClientId) {
    const filledMonths = new Set(store.getMonthsWithEntries(activeClientId, selectedYear));
    monthNav.innerHTML = '';

    for (let m = 1; m <= 12; m += 1) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'month-btn';
      btn.dataset.month = String(m);
      btn.textContent = MONTH_SHORT_NAMES[m - 1];
      if (filledMonths.has(m)) {
        btn.classList.add('has-entries');
      }
      if (m === selectedMonth) {
        btn.classList.add('is-active');
      }
      btn.addEventListener('click', () => {
        selectedMonth = m;
        resetEntryForm();
        attachNumericMask(entrySaldo, {
    allowNegative: false,
    minDecimals: 2,
    maxDecimals: 2
  });

  attachNumericMask(entryRendimento, {
    allowNegative: true,
    minDecimals: 2,
    maxDecimals: 4
  });

  render();
      });
      monthNav.appendChild(btn);
    }
  }

  function renderMonthSection(activeClientId) {
    const entries = store.getEntries(activeClientId, selectedYear, selectedMonth);
    const resumo = consolidarMes(entries);
    const pct = formatPercentPair(resumo.rendimentoConsolidadoPct);

    kpiInicial.textContent = formatBRL(resumo.patrimonioInicialTotal);
    kpiRendimento2.textContent = pct.short;
    kpiRendimento2.className = `kpi-value ${getSignClass(resumo.rendimentoConsolidadoPct)}`.trim();
    kpiRendimento4.textContent = `(${pct.exact})`;

    kpiGanho.textContent = formatBRL(resumo.ganhoTotalMes);
    kpiGanho.className = `kpi-value mono ${getSignClass(resumo.ganhoTotalMes)}`.trim();
    kpiFinal.textContent = formatBRL(resumo.patrimonioFinalTotal);

    monthTitle.textContent = `Lançamentos — ${MONTH_FULL_NAMES[selectedMonth - 1]} ${selectedYear}`;
    monthCount.textContent =
      resumo.itens.length === 1 ? '1 instituição' : `${resumo.itens.length} instituições`;

    entriesTbody.innerHTML = '';
    entriesTfoot.innerHTML = '';

    if (resumo.itens.length === 0) {
      const tr = document.createElement('tr');
      const td = document.createElement('td');
      td.colSpan = 7;
      td.className = 'empty-row';
      td.textContent = 'Nenhum lançamento neste mês. Adicione uma instituição acima ou carregue a carteira de teste.';
      tr.appendChild(td);
      entriesTbody.appendChild(tr);
      return;
    }

    for (const item of resumo.itens) {
      const tr = document.createElement('tr');
      const itemPct = formatPercentPair(item.rendimentoPct);
      const pesoPct = formatPercentPair(item.pesoCarteiraPct);
      const signClass = getSignClass(item.rendimentoPct);

      tr.appendChild(createTextCell(item.instituicao));
      tr.appendChild(createTextCell(pesoPct.short, 'num'));
      tr.appendChild(createTextCell(formatBRL(item.saldoInicial), 'num'));
      tr.appendChild(createTextCell(itemPct.short, `num ${signClass}`.trim()));
      tr.appendChild(createTextCell(formatBRL(item.ganho), `num ${signClass}`.trim()));
      tr.appendChild(createTextCell(formatBRL(item.saldoFinal), 'num'));

      const actionsTd = document.createElement('td');
      actionsTd.className = 'actions-col';
      const actionsWrap = document.createElement('div');
      actionsWrap.className = 'row-actions';

      const editBtn = document.createElement('button');
      editBtn.type = 'button';
      editBtn.className = 'btn btn-sm';
      editBtn.textContent = 'Editar';
      editBtn.addEventListener('click', () => {
        editingEntryId = item.id;
        entryInstituicao.value = item.instituicao;
        entrySaldo.value = formatNumberForInput(item.saldoInicial, {
          allowNegative: false,
          minDecimals: 2,
          maxDecimals: 2
        });
        entryRendimento.value = formatNumberForInput(item.rendimentoPct, {
          allowNegative: true,
          minDecimals: 2,
          maxDecimals: 4
        });
        entrySubmitBtn.textContent = 'Salvar';
        entryCancelBtn.classList.remove('is-hidden');
        showFormError('');
        entryInstituicao.focus();
      });

      const removeBtn = document.createElement('button');
      removeBtn.type = 'button';
      removeBtn.className = 'btn btn-sm btn-danger';
      removeBtn.textContent = 'Remover';
      removeBtn.addEventListener('click', () => {
        if (editingEntryId === item.id) {
          resetEntryForm();
        }
        store.removeEntry(selectedYear, selectedMonth, item.id);
        attachNumericMask(entrySaldo, {
    allowNegative: false,
    minDecimals: 2,
    maxDecimals: 2
  });

  attachNumericMask(entryRendimento, {
    allowNegative: true,
    minDecimals: 2,
    maxDecimals: 4
  });

  render();
      });

      actionsWrap.appendChild(editBtn);
      actionsWrap.appendChild(removeBtn);
      actionsTd.appendChild(actionsWrap);
      tr.appendChild(actionsTd);
      entriesTbody.appendChild(tr);
    }

    const totalTr = document.createElement('tr');
    const totalSign = getSignClass(resumo.rendimentoConsolidadoPct);
    totalTr.appendChild(createTextCell('Consolidado'));
    totalTr.appendChild(createTextCell('100,00%', 'num'));
    totalTr.appendChild(createTextCell(formatBRL(resumo.patrimonioInicialTotal), 'num'));
    totalTr.appendChild(createTextCell(`${pct.short} (${pct.exact})`, `num ${totalSign}`.trim()));
    totalTr.appendChild(createTextCell(formatBRL(resumo.ganhoTotalMes), `num ${totalSign}`.trim()));
    totalTr.appendChild(createTextCell(formatBRL(resumo.patrimonioFinalTotal), 'num'));
    totalTr.appendChild(createTextCell('', 'actions-col'));
    entriesTfoot.appendChild(totalTr);
  }

  function renderAnnualSection(activeClientId) {
    const yearEntries = store.getYearEntries(activeClientId, selectedYear);
    const anual = consolidarAno(yearEntries);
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

    annualGanho.textContent = formatBRL(anual.ganhoAnualTotal);
    annualGanho.className = `annual-value mono ${getSignClass(anual.ganhoAnualTotal)}`.trim();

    annualTbody.innerHTML = '';
    for (const row of anual.meses) {
      const tr = document.createElement('tr');
      tr.className = row.temLancamentos ? 'annual-row' : 'annual-row is-empty';

      const pct = formatPercentPair(row.rendimentoConsolidadoPct);
      const sign = row.temLancamentos ? getSignClass(row.rendimentoConsolidadoPct) : '';

      tr.appendChild(createTextCell(MONTH_SHORT_NAMES[row.mes - 1]));
      tr.appendChild(
        createTextCell(row.temLancamentos ? formatBRL(row.patrimonioInicialTotal) : '—', 'num')
      );
      tr.appendChild(
        createTextCell(
          row.temLancamentos ? `${pct.short} (${pct.exact})` : '—',
          `num ${sign}`.trim()
        )
      );
      tr.appendChild(
        createTextCell(
          row.temLancamentos ? formatBRL(row.ganhoTotalMes) : '—',
          `num ${sign}`.trim()
        )
      );
      tr.appendChild(
        createTextCell(row.temLancamentos ? formatBRL(row.patrimonioFinalTotal) : '—', 'num')
      );

      tr.addEventListener('click', () => {
        selectedMonth = row.mes;
        resetEntryForm();
        attachNumericMask(entrySaldo, {
    allowNegative: false,
    minDecimals: 2,
    maxDecimals: 2
  });

  attachNumericMask(entryRendimento, {
    allowNegative: true,
    minDecimals: 2,
    maxDecimals: 4
  });

  render();
      });

      annualTbody.appendChild(tr);
    }
  }

  function render() {
    renderTopSelectors();
    const activeClient = store.getActiveClient();
    if (!activeClient) return;
    renderMonthNav(activeClient.id);
    renderMonthSection(activeClient.id);
    renderAnnualSection(activeClient.id);
  }

  clientSelect.addEventListener('change', (event) => {
    store.selectClient(event.target.value);
    closeClientEditor();
    resetEntryForm();
    attachNumericMask(entrySaldo, {
    allowNegative: false,
    minDecimals: 2,
    maxDecimals: 2
  });

  attachNumericMask(entryRendimento, {
    allowNegative: true,
    minDecimals: 2,
    maxDecimals: 4
  });

  render();
  });

  yearSelect.addEventListener('change', (event) => {
    selectedYear = Number(event.target.value);
    resetEntryForm();
    attachNumericMask(entrySaldo, {
    allowNegative: false,
    minDecimals: 2,
    maxDecimals: 2
  });

  attachNumericMask(entryRendimento, {
    allowNegative: true,
    minDecimals: 2,
    maxDecimals: 4
  });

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
      if (active) {
        store.renameClient(active.id, name);
      }
    }
    closeClientEditor();
    resetEntryForm();
    attachNumericMask(entrySaldo, {
    allowNegative: false,
    minDecimals: 2,
    maxDecimals: 2
  });

  attachNumericMask(entryRendimento, {
    allowNegative: true,
    minDecimals: 2,
    maxDecimals: 4
  });

  render();
  });

  deleteClientBtn.addEventListener('click', () => {
    const active = store.getActiveClient();
    if (!active) return;
    store.deleteClient(active.id);
    closeClientEditor();
    resetEntryForm();
    attachNumericMask(entrySaldo, {
    allowNegative: false,
    minDecimals: 2,
    maxDecimals: 2
  });

  attachNumericMask(entryRendimento, {
    allowNegative: true,
    minDecimals: 2,
    maxDecimals: 4
  });

  render();
  });

  loadSampleBtn.addEventListener('click', () => {
    store.loadSamplePortfolio(selectedYear, selectedMonth);
    closeClientEditor();
    resetEntryForm();
    attachNumericMask(entrySaldo, {
    allowNegative: false,
    minDecimals: 2,
    maxDecimals: 2
  });

  attachNumericMask(entryRendimento, {
    allowNegative: true,
    minDecimals: 2,
    maxDecimals: 4
  });

  render();
  });

  entryCancelBtn.addEventListener('click', resetEntryForm);

  entryForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const instituicao = entryInstituicao.value.trim();
    const saldoInicial = parseLocaleNumber(entrySaldo.value);
    const rendimentoPct = parseLocaleNumber(entryRendimento.value);

    if (!instituicao) {
      showFormError('Informe o nome da instituição.');
      return;
    }
    if (!Number.isFinite(saldoInicial) || saldoInicial < 0) {
      showFormError('Informe um Saldo Inicial válido (maior ou igual a zero).');
      return;
    }
    if (!Number.isFinite(rendimentoPct)) {
      showFormError('Informe um Rendimento (%) numérico válido (ex.: 1,15 ou -0,80).');
      return;
    }

    if (editingEntryId) {
      store.updateEntry(selectedYear, selectedMonth, editingEntryId, {
        instituicao,
        saldoInicial,
        rendimentoPct
      });
    } else {
      store.addEntry(selectedYear, selectedMonth, {
        instituicao,
        saldoInicial,
        rendimentoPct
      });
    }

    resetEntryForm();
    attachNumericMask(entrySaldo, {
    allowNegative: false,
    minDecimals: 2,
    maxDecimals: 2
  });

  attachNumericMask(entryRendimento, {
    allowNegative: true,
    minDecimals: 2,
    maxDecimals: 4
  });

  render();
  });

  attachNumericMask(entrySaldo, {
    allowNegative: false,
    minDecimals: 2,
    maxDecimals: 2
  });

  attachNumericMask(entryRendimento, {
    allowNegative: true,
    minDecimals: 2,
    maxDecimals: 4
  });

  render();
}

if (typeof document !== 'undefined') {
  initApp();
}
