import {
  VALID_CLASSES,
  VALID_TRIBUTACOES,
  normalizeAssetType
} from './calculator.js';

const MONTH_NAMES_CSV = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'
];

function parsePtNumber(raw) {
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

function normalizeClasse(raw) {
  const text = String(raw ?? '').trim();
  if (!text) return 'Fundos';
  const lower = text.toLowerCase();
  const match = VALID_CLASSES.find((c) => c.toLowerCase() === lower);
  if (match) return match;
  const plain = lower.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  if (plain.includes('pos') && plain.includes('fix')) return 'Pós fixado';
  if (plain.includes('pre') && plain.includes('fix')) return 'Pré-Fixado';
  if (plain.includes('inflac') || plain.includes('ipca')) return 'Inflação';
  if (plain.includes('multimercado')) return 'Multimercado';
  if (plain.includes('rv local')) return 'RV Local';
  if (plain.includes('alternativ') || plain.includes('hedge')) return 'Alternativos/Hedge';
  if (plain === 'caixa') return 'Caixa';
  if (plain.includes('prev')) return 'Previdência';
  if (plain.includes('fixa') || plain.includes('cdb') || plain.includes('lci') || plain.includes('lca') || plain.includes('tesouro')) {
    return 'Renda Fixa';
  }
  if (plain.includes('vari') || plain.includes('acao') || plain.includes('fii')) {
    return 'Renda Variável';
  }
  if (plain.includes('ext') || plain.includes('dolar') || plain.includes('offshore')) {
    return 'Exterior';
  }
  if (plain.includes('fundo') || plain.includes('multi')) return 'Fundos';
  return text;
}

function normalizeTributacao(raw) {
  const text = String(raw ?? '').trim().toLowerCase();
  if (!text) return 'Tributado';
  const match = VALID_TRIBUTACOES.find((t) => t.toLowerCase() === text);
  if (match) return match;
  if (text.includes('isent')) return 'Isento';
  if (text.includes('pgbl')) return 'PGBL';
  if (text.includes('vgbl')) return 'VGBL';
  return 'Tributado';
}

function detectDelimiter(lines) {
  const sample = lines.slice(0, 5);
  let tabs = 0;
  let semis = 0;
  let commas = 0;
  for (const line of sample) {
    tabs += (line.match(/\t/g) || []).length;
    semis += (line.match(/;/g) || []).length;
    commas += (line.match(/,/g) || []).length;
  }
  if (tabs >= semis && tabs >= commas && tabs > 0) return '\t';
  if (semis >= commas && semis > 0) return ';';
  return ',';
}

function splitDelimitedLine(line, delimiter) {
  const cells = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      cells.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  cells.push(current.trim());
  return cells;
}

function isHeaderRow(cells) {
  const joined = cells.join(' ').toLowerCase();
  return (
    (joined.includes('institui') || joined.includes('banco') || joined.includes('agente')) &&
    (joined.includes('fundo') || joined.includes('ativo') || joined.includes('valor'))
  );
}

export function parseTabularPortfolio(text) {
  const rawLines = String(text ?? '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n');

  const nonEmpty = [];
  for (let i = 0; i < rawLines.length; i += 1) {
    if (rawLines[i].trim()) {
      nonEmpty.push({ lineNumber: i + 1, raw: rawLines[i] });
    }
  }

  if (nonEmpty.length === 0) {
    return { validEntries: [], errors: [], delimiter: ';' };
  }

  const delimiter = detectDelimiter(nonEmpty.map((item) => item.raw));
  const validEntries = [];
  const errors = [];

  for (let idx = 0; idx < nonEmpty.length; idx += 1) {
    const { lineNumber, raw } = nonEmpty[idx];
    const cells = splitDelimitedLine(raw, delimiter);

    if (idx === 0 && isHeaderRow(cells)) {
      continue;
    }

    if (cells.length < 4) {
      errors.push({
        line: lineNumber,
        raw,
        reason: 'Esperado ao menos 4 colunas (Instituição, Fundo, [Classe], Valor, Retorno%).'
      });
      continue;
    }

    const instituicao = cells[0];
    const fundo = cells[1];

    let classe = 'Fundos';
    let tipoAtivo = '';
    let valorRaw;
    let retornoRaw;
    let tributacao = 'Tributado';
    let taxaAdminPct = null;
    let liquidez = '';
    let movimentacaoLiquida = 0;

    if (cells.length === 4) {
      valorRaw = cells[2];
      retornoRaw = cells[3];
    } else {
      classe = normalizeClasse(cells[2]);
      valorRaw = cells[3];
      retornoRaw = cells[4];
      if (cells[5]) tributacao = normalizeTributacao(cells[5]);
      if (cells[6]) {
        const parsedTaxa = parsePtNumber(cells[6]);
        if (Number.isFinite(parsedTaxa) && parsedTaxa >= 0) {
          taxaAdminPct = parsedTaxa;
        }
      }
      if (cells[7]) liquidez = cells[7];
      if (cells[8]) {
        const parsedMov = parsePtNumber(cells[8]);
        if (Number.isFinite(parsedMov)) {
          movimentacaoLiquida = parsedMov;
        }
      }
      if (cells[9]) tipoAtivo = normalizeAssetType(cells[9]);
    }

    const valor = parsePtNumber(valorRaw);
    const retornoPct = parsePtNumber(retornoRaw);

    if (!instituicao || !fundo) {
      errors.push({ line: lineNumber, raw, reason: 'Instituição e Fundo são obrigatórios.' });
      continue;
    }
    if (!Number.isFinite(valor) || valor < 0) {
      errors.push({ line: lineNumber, raw, reason: `Valor inválido: "${valorRaw}".` });
      continue;
    }
    if (!Number.isFinite(retornoPct)) {
      errors.push({ line: lineNumber, raw, reason: `Retorno (%) inválido: "${retornoRaw}".` });
      continue;
    }

    validEntries.push({
      instituicao,
      fundo,
      classe,
      tipoAtivo,
      tributacao,
      regimeIrPrevidencia: null,
      taxaAdminPct,
      liquidez,
      movimentacaoLiquida,
      valor,
      retornoPct
    });
  }

  return { validEntries, errors, delimiter };
}

function escapeCsvCell(value) {
  const str = String(value ?? '');
  if (str.includes(';') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function formatPtCsvNum(value, decimals = 2) {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) {
    return '';
  }
  return Number(value).toFixed(decimals).replace('.', ',');
}

export function exportMonthToCsv(consolidado, { clientName = '', year = '', monthLabel = '' } = {}) {
  const header = [
    'Cliente',
    'Ano',
    'Mês',
    'Instituição',
    'Fundo',
    'Classe',
    'Tipo de Ativo',
    'Tributação',
    'Regime IR',
    'Taxa Adm (% a.a.)',
    'Liquidez',
    'Movimentação Líquida (R$)',
    'Valor (R$)',
    'Peso (%)',
    'Retorno (%)',
    'Contribuição (p.p.)',
    '% do CDI',
    'Gross-Up Tributado (%)'
  ];

  const rows = [header.join(';')];
  for (const item of consolidado?.itens || []) {
    rows.push(
      [
        clientName,
        year,
        monthLabel,
        item.instituicao,
        item.fundo,
        item.classe,
        item.tipoAtivo || '',
        item.tributacao,
        item.regimeIrPrevidencia || '',
        item.taxaAdminPct !== null ? formatPtCsvNum(item.taxaAdminPct, 2) : '',
        item.liquidez || '',
        formatPtCsvNum(item.movimentacaoLiquida, 2),
        formatPtCsvNum(item.valor, 2),
        formatPtCsvNum(item.pesoCarteiraPct, 2),
        formatPtCsvNum(item.retornoPct, 4),
        formatPtCsvNum(item.contribuicaoPct, 4),
        item.pctCdi !== null ? formatPtCsvNum(item.pctCdi, 2) : '',
        item.grossUpPct !== null ? formatPtCsvNum(item.grossUpPct, 4) : ''
      ]
        .map(escapeCsvCell)
        .join(';')
    );
  }

  return `\uFEFF${rows.join('\r\n')}`;
}

export function exportYearToCsv(anual, { clientName = '', year = '' } = {}) {
  const header = [
    'Cliente',
    'Ano',
    'Mês',
    'Patrimônio Total (R$)',
    'Retorno Consolidado (%)',
    'CDI Mês (%)',
    '% do CDI',
    'IPCA Mês (%)',
    'Retorno Real (%)'
  ];

  const rows = [header.join(';')];
  for (const row of anual?.meses || []) {
    rows.push(
      [
        clientName,
        year,
        MONTH_NAMES_CSV[(row.mes || 1) - 1] || row.mes,
        row.temLancamentos ? formatPtCsvNum(row.patrimonioTotal, 2) : '',
        row.temLancamentos ? formatPtCsvNum(row.retornoConsolidadoPct, 4) : '',
        row.cdiPct !== null ? formatPtCsvNum(row.cdiPct, 4) : '',
        row.temLancamentos && row.pctCdi !== null ? formatPtCsvNum(row.pctCdi, 2) : '',
        row.ipcaPct !== null ? formatPtCsvNum(row.ipcaPct, 4) : '',
        row.temLancamentos ? formatPtCsvNum(row.retornoRealPct, 4) : ''
      ]
        .map(escapeCsvCell)
        .join(';')
    );
  }

  rows.push(
    [
      clientName,
      year,
      'TOTAL ANUAL COMPOSTO',
      '',
      formatPtCsvNum(anual?.rendimentoAnualCompostoPct, 4),
      formatPtCsvNum(anual?.benchmarks?.cdiAnualCompostoPct, 4),
      anual?.benchmarks?.pctCdiAnual !== null ? formatPtCsvNum(anual?.benchmarks?.pctCdiAnual, 2) : '',
      formatPtCsvNum(anual?.benchmarks?.ipcaAnualCompostoPct, 4),
      formatPtCsvNum(anual?.benchmarks?.retornoRealAnualPct, 4)
    ]
      .map(escapeCsvCell)
      .join(';')
  );

  return `\uFEFF${rows.join('\r\n')}`;
}
