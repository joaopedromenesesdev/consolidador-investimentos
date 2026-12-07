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
  const monthSelect = document.getElementById('month-select');
  const loadSampleBtn = document.getElementById('load-sample-btn');

  const clientEditorForm = document.getElementById('client-editor-form');
  const clientEditorLabel = document.getElementById('client-editor-label');
  const clientEditorInput = document.getElementById('client-editor-input');
  const clientEditorCancel = document.getElementById('client-editor-cancel');

  const kpiPatrimonio = document.getElementById('kpi-patrimonio');
  const kpiRendimento2 = document.getElementById('kpi-rendimento-2');
  const kpiRendimento4 = document.getElementById('kpi-rendimento-4');
  const kpiContagem = document.getElementById('kpi-contagem');

  const monthTitle = document.getElementById('month-title');
  const monthCount = document.getElementById('month-count');
  const entryForm = document.getElementById('entry-form');
  const entryInstituicao = document.getElementById('entry-instituicao');
  const instituicoesDatalist = document.getElementById('instituicoes-datalist');
  const entryFundo = document.getElementById('entry-fundo');
  const entryValor = document.getElementById('entry-valor');
  const entryRetorno = document.getElementById('entry-retorno');
  const entrySubmitBtn = document.getElementById('entry-submit-btn');
  const entryCancelBtn = document.getElementById('entry-cancel-btn');
  const formError = document.getElementById('form-error');
  const entriesTbody = document.getElementById('entries-tbody');
  const entriesTfoot = document.getElementById('entries-tfoot');

  const institutionsCount = document.getElementById('institutions-count');
  const institutionsTbody = document.getElementById('institutions-tbody');
  const institutionsTfoot = document.getElementById('institutions-tfoot');

  const annualTitle = document.getElementById('annual-title');
  const annualMonthsCount = document.getElementById('annual-months-count');
  const annualRendimento2 = document.getElementById('annual-rendimento-2');
  const annualRendimento4 = document.getElementById('annual-rendimento-4');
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

  function renderTopSelectors(activeClientId) {
    const clients = store.getClients();

    clientSelect.innerHTML = '';
    for (const c of clients) {
      const opt = document.createElement('option');
      opt.value = c.id;
      opt.textContent = c.name;
      if (c.id === activeClientId) {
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

  function renderInstitutionSuggestions(activeClientId) {
    const uniqueBanks = store.getUniqueInstitutions(activeClientId);
    instituicoesDatalist.innerHTML = '';
    for (const bank of uniqueBanks) {
      const opt = document.createElement('option');
      opt.value = bank;
      instituicoesDatalist.appendChild(opt);
    }
  }

  function renderMonthSection(activeClientId) {
    const entries = store.getEntries(activeClientId, selectedYear, selectedMonth);
    const resumo = consolidarMes(entries);
    const pct = formatPercentPair(resumo.retornoConsolidadoPct);
    const signClassTotal = getSignClass(resumo.retornoConsolidadoPct);

    kpiPatrimonio.textContent = formatBRL(resumo.patrimonioTotal);
    kpiRendimento2.textContent = pct.short;
    kpiRendimento2.className = `kpi-value ${signClassTotal}`.trim();
    kpiRendimento4.textContent = `(${pct.exact})`;

    const numBancos = resumo.instituicoes.length;
    const numFundos = resumo.itens.length;
    const bancoLabel = numBancos === 1 ? '1 banco' : `${numBancos} bancos`;
    const fundoLabel = numFundos === 1 ? '1 fundo' : `${numFundos} fundos`;
    kpiContagem.textContent = `${bancoLabel} · ${fundoLabel}`;

    monthTitle.textContent = `Lançamentos — ${MONTH_FULL_NAMES[selectedMonth - 1]} ${selectedYear}`;
    monthCount.textContent = fundoLabel;

    entriesTbody.innerHTML = '';
    entriesTfoot.innerHTML = '';

    if (resumo.itens.length === 0) {
      const tr = document.createElement('tr');
      const td = document.createElement('td');
      td.colSpan = 6;
      td.className = 'empty-row';
      td.textContent = 'Nenhum fundo lançado neste mês. Adicione um lançamento acima ou carregue a carteira demo.';
      tr.appendChild(td);
      entriesTbody.appendChild(tr);
    } else {
      for (const item of resumo.itens) {
        const tr = document.createElement('tr');
        const itemPct = formatPercentPair(item.retornoPct);
        const pesoPct = formatPercentPair(item.pesoCarteiraPct);
        const signClass = getSignClass(item.retornoPct);

        tr.appendChild(createTextCell(item.instituicao));
        tr.appendChild(createTextCell(item.fundo));
        tr.appendChild(createTextCell(formatBRL(item.valor), 'num'));
        tr.appendChild(createTextCell(pesoPct.short, 'num'));
        tr.appendChild(createTextCell(itemPct.short, `num ${signClass}`.trim()));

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
          entryFundo.value = item.fundo;
          entryValor.value = formatNumberForInput(item.valor, {
            allowNegative: false,
            minDecimals: 2,
            maxDecimals: 2
          });
          entryRetorno.value = formatNumberForInput(item.retornoPct, {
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
        removeBtn.textContent = 'Excluir';
        removeBtn.addEventListener('click', () => {
          if (editingEntryId === item.id) {
            resetEntryForm();
          }
          store.removeEntry(selectedYear, selectedMonth, item.id);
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
      totalTr.appendChild(createTextCell('', 'actions-col'));
      entriesTfoot.appendChild(totalTr);
    }

    institutionsCount.textContent = bancoLabel;
    institutionsTbody.innerHTML = '';
    institutionsTfoot.innerHTML = '';

    if (resumo.instituicoes.length === 0) {
      const tr = document.createElement('tr');
      const td = document.createElement('td');
      td.colSpan = 5;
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
      institutionsTfoot.appendChild(totalInstTr);
    }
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

      tr.addEventListener('click', () => {
        selectedMonth = row.mes;
        resetEntryForm();
        render();
      });

      annualTbody.appendChild(tr);
    }
  }

  function render() {
    const activeClient = store.getActiveClient();
    if (!activeClient) return;
    renderTopSelectors(activeClient.id);
    renderInstitutionSuggestions(activeClient.id);
    renderMonthSection(activeClient.id);
    renderAnnualSection(activeClient.id);
  }

  clientSelect.addEventListener('change', (event) => {
    store.selectClient(event.target.value);
    closeClientEditor();
    resetEntryForm();
    render();
  });

  yearSelect.addEventListener('change', (event) => {
    selectedYear = Number(event.target.value);
    resetEntryForm();
    render();
  });

  monthSelect.addEventListener('change', (event) => {
    selectedMonth = Number(event.target.value);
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
      if (active) {
        store.renameClient(active.id, name);
      }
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

  loadSampleBtn.addEventListener('click', () => {
    store.loadSamplePortfolio(selectedYear, selectedMonth);
    closeClientEditor();
    resetEntryForm();
    render();
  });

  entryCancelBtn.addEventListener('click', resetEntryForm);

  entryForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const instituicao = entryInstituicao.value.trim();
    const fundo = entryFundo.value.trim();
    const valor = parseLocaleNumber(entryValor.value);
    const retornoPct = parseLocaleNumber(entryRetorno.value);

    if (!instituicao) {
      showFormError('Informe a Instituição (Banco).');
      return;
    }
    if (!fundo) {
      showFormError('Informe o nome do Fundo.');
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

    if (editingEntryId) {
      store.updateEntry(selectedYear, selectedMonth, editingEntryId, {
        instituicao,
        fundo,
        valor,
        retornoPct
      });
    } else {
      store.addEntry(selectedYear, selectedMonth, {
        instituicao,
        fundo,
        valor,
        retornoPct
      });
    }

    resetEntryForm();
    render();
  });

  attachNumericMask(entryValor, {
    allowNegative: false,
    minDecimals: 2,
    maxDecimals: 2
  });

  attachNumericMask(entryRetorno, {
    allowNegative: true,
    minDecimals: 2,
    maxDecimals: 4
  });

  render();
}

if (typeof document !== 'undefined') {
  initApp();
}
