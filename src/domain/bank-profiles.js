import {
  toCents,
  fromCents,
  VALID_CLASSES,
  VALID_TRIBUTACOES,
  normalizeAssetClass,
  normalizeAssetType
} from './calculator.js';

export function normalizeTextKey(value) {
  return String(value ?? '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ');
}

export function normalizeInstitutionKey(value) {
  return normalizeTextKey(value);
}

const COMMON_SYNONYMS = {
  fundo: [
    'ativo', 'fundo', 'produto', 'nome do produto', 'descricao', 'papel',
    'titulo', 'investimento', 'emissor', 'nome', 'carteira', 'especificacao', 'codigo'
  ],
  valor: [
    'valor', 'saldo bruto', 'r$ bruto', 'valor bruto', 'posicao', 'saldo atual',
    'patrimonio', 'valor atual', 'saldo', 'valor aplicado', 'financeiro',
    'valor de mercado', 'saldo disponivel', 'montante', 'total (r$)', 'valor (r$)'
  ],
  retornoPct: [
    'retorno', 'rentabilidade', 'rendimento', 'variacao', 'rentab',
    'retorno (%)', 'rentabilidade (%)', '% mes', 'no mes', 'mes (%)', 'rentab. mes'
  ],
  classe: [
    'classe', 'classe de ativo', 'estrategia', 'categoria', 'indexador', 'subclasse', 'risco'
  ],
  tipoAtivo: [
    'tipo', 'tipo de ativo', 'modalidade', 'veiculo', 'segmento', 'grupo'
  ],
  tributacao: [
    'tributacao', 'ir', 'imposto', 'regime', 'isento', 'tipo previdencia'
  ],
  taxa: [
    'taxa', 'indexador', 'remuneracao', 'cupom', 'taxa contratada'
  ]
};

export const BANK_PROFILES = Object.freeze({
  xp: {
    label: 'XP',
    synonyms: {
      fundo: ['produto', 'ativo', 'fundo', 'emissor', 'descricao'],
      valor: ['posicao', 'valor bruto', 'saldo bruto', 'valor aplicado', 'financeiro'],
      retornoPct: ['rentabilidade', 'no mes', '% mes', 'retorno'],
      classe: ['estrategia', 'classe', 'categoria', 'indexador'],
      tipoAtivo: ['tipo', 'tipo de ativo', 'produto']
    }
  },
  btg: {
    label: 'BTG',
    synonyms: {
      fundo: ['ativo', 'produto', 'fundo', 'descricao', 'papel'],
      valor: ['saldo bruto', 'valor bruto', 'posicao', 'valor de mercado', 'patrimonio'],
      retornoPct: ['rentab', 'rentabilidade', 'retorno', 'mes (%)'],
      classe: ['classe', 'estrategia', 'subclasse', 'categoria'],
      tipoAtivo: ['mercado', 'tipo', 'tipo de ativo', 'segmento']
    }
  },
  safra: {
    label: 'Safra',
    synonyms: {
      fundo: ['fundo', 'produto', 'ativo', 'descricao', 'titulo'],
      valor: ['saldo bruto', 'valor bruto', 'saldo atual', 'patrimonio', 'valor'],
      retornoPct: ['rentabilidade', 'rendimento', 'retorno', '% mes'],
      classe: ['classe', 'estrategia', 'categoria'],
      tipoAtivo: ['modalidade', 'tipo', 'tipo de ativo']
    }
  },
  itau: {
    label: 'Itaú',
    synonyms: {
      fundo: ['produto', 'ativo', 'fundo', 'descricao', 'papel'],
      valor: ['valor bruto', 'saldo bruto', 'saldo atual', 'valor', 'posicao'],
      retornoPct: ['rentabilidade', 'rendimento', 'retorno', 'mes (%)'],
      classe: ['classe', 'estrategia', 'categoria'],
      tipoAtivo: ['segmento', 'tipo', 'tipo de ativo']
    }
  },
  bradesco: {
    label: 'Bradesco',
    synonyms: {
      fundo: ['fundo', 'produto', 'ativo', 'descricao'],
      valor: ['saldo bruto', 'saldo atual', 'valor bruto', 'valor'],
      retornoPct: ['rentabilidade', 'rendimento', 'retorno']
    }
  },
  caixa: {
    label: 'Caixa',
    synonyms: {
      fundo: ['fundo', 'produto', 'ativo', 'modalidade', 'descricao'],
      valor: ['saldo bruto', 'saldo atual', 'valor', 'saldo'],
      retornoPct: ['rentabilidade', 'rendimento', 'retorno']
    }
  },
  santander: {
    label: 'Santander',
    synonyms: {
      fundo: ['produto', 'ativo', 'fundo', 'descricao'],
      valor: ['saldo bruto', 'valor bruto', 'saldo', 'valor'],
      retornoPct: ['rentabilidade', 'rendimento', 'retorno']
    }
  },
  'banco do brasil': {
    label: 'Banco do Brasil',
    synonyms: {
      fundo: ['fundo', 'produto', 'ativo', 'modalidade', 'descricao'],
      valor: ['saldo atual', 'saldo bruto', 'valor', 'saldo'],
      retornoPct: ['rentabilidade', 'rendimento', 'retorno']
    }
  },
  c6: {
    label: 'C6',
    synonyms: {
      fundo: ['ativo', 'produto', 'fundo', 'descricao'],
      valor: ['valor atual', 'valor bruto', 'saldo bruto', 'posicao', 'valor'],
      retornoPct: ['rentabilidade', 'retorno', 'variacao']
    }
  },
  inter: {
    label: 'Inter',
    synonyms: {
      fundo: ['ativo', 'produto', 'titulo', 'fundo', 'descricao'],
      valor: ['valor atual', 'saldo bruto', 'posicao', 'valor'],
      retornoPct: ['rentabilidade', 'retorno', 'variacao']
    }
  },
  nu: {
    label: 'NU',
    synonyms: {
      fundo: ['ativo', 'produto', 'fundo', 'caixinha', 'descricao'],
      valor: ['valor atual', 'saldo bruto', 'saldo', 'valor'],
      retornoPct: ['rendimento', 'rentabilidade', 'retorno']
    }
  }
});

export function getBankProfile(instituicao) {
  const key = normalizeInstitutionKey(instituicao);
  if (BANK_PROFILES[key]) return BANK_PROFILES[key];
  if (key.includes('btg')) return BANK_PROFILES.btg;
  if (key.includes('xp')) return BANK_PROFILES.xp;
  if (key.includes('safra')) return BANK_PROFILES.safra;
  if (key.includes('itau')) return BANK_PROFILES.itau;
  if (key.includes('bradesco')) return BANK_PROFILES.bradesco;
  if (key.includes('caixa') || key === 'cef') return BANK_PROFILES.caixa;
  if (key.includes('santander')) return BANK_PROFILES.santander;
  if (key.includes('banco do brasil') || key === 'bb') return BANK_PROFILES['banco do brasil'];
  if (key.includes('c6')) return BANK_PROFILES.c6;
  if (key.includes('inter')) return BANK_PROFILES.inter;
  if (key === 'nu' || key.includes('nubank') || key.includes('nuinvest')) return BANK_PROFILES.nu;
  return { label: instituicao || 'Genérico', synonyms: {} };
}

export function parseLocaleFinancialNumber(raw) {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? raw : NaN;
  }
  const str = String(raw ?? '').trim();
  if (!str || str === '-' || str === '—' || str.startsWith('#')) {
    return NaN;
  }

  let isParenNeg = false;
  let cleaned = str;
  if (cleaned.startsWith('(') && cleaned.endsWith(')')) {
    isParenNeg = true;
    cleaned = cleaned.slice(1, -1);
  }

  cleaned = cleaned
    .replace(/R\$/gi, '')
    .replace(/%/g, '')
    .replace(/\s+/g, '')
    .replace(/\u00A0/g, '');

  if (!cleaned || cleaned === '-') return NaN;

  let normalized = cleaned;
  if (cleaned.includes(',') && cleaned.includes('.')) {
    const lastComma = cleaned.lastIndexOf(',');
    const lastDot = cleaned.lastIndexOf('.');
    if (lastComma > lastDot) {
      normalized = cleaned.replace(/\./g, '').replace(',', '.');
    } else {
      normalized = cleaned.replace(/,/g, '');
    }
  } else if (cleaned.includes(',')) {
    normalized = cleaned.replace(/\./g, '').replace(',', '.');
  } else {
    const dots = cleaned.match(/\./g);
    if (dots && dots.length > 1) {
      normalized = cleaned.replace(/\./g, '');
    }
  }

  const parsed = Number(normalized);
  if (!Number.isFinite(parsed)) return NaN;
  return isParenNeg ? -Math.abs(parsed) : parsed;
}

const SECTION_CLASS_MATCHERS = [
  { match: (k) => k === 'pos fixado' || k === 'pos-fixado' || k.startsWith('renda fixa pos'), classe: 'Pós fixado' },
  { match: (k) => k === 'pre fixado' || k === 'pre-fixado' || k === 'prefixado' || k.startsWith('renda fixa pre'), classe: 'Pré-Fixado' },
  { match: (k) => k === 'inflacao' || k.startsWith('renda fixa inflacao') || k === 'ipca', classe: 'Inflação' },
  { match: (k) => k === 'multimercado' || k === 'multimercados', classe: 'Multimercado' },
  { match: (k) => k === 'rv local' || k === 'renda variavel' || k === 'acoes' || k === 'renda variavel local', classe: 'RV Local' },
  { match: (k) => k.includes('alternativo') || k.includes('hedge'), classe: 'Alternativos/Hedge' },
  { match: (k) => k === 'caixa' || k === 'liquidez', classe: 'Caixa' }
];

export function detectSectionClass(label) {
  const key = normalizeTextKey(label);
  if (!key) return null;
  for (const item of SECTION_CLASS_MATCHERS) {
    if (item.match(key)) return item.classe;
  }
  return null;
}

export function inferirClassificacaoAtivo({
  fundo = '',
  classeRaw = '',
  tipoAtivoRaw = '',
  tributacaoRaw = '',
  taxaRaw = '',
  sectionClass = ''
} = {}) {
  const combined = normalizeTextKey(`${fundo} ${classeRaw} ${tipoAtivoRaw} ${tributacaoRaw} ${taxaRaw}`);
  const taxaKey = normalizeTextKey(taxaRaw);
  const tribKey = normalizeTextKey(tributacaoRaw);

  // 1. Tributação
  let tributacao = 'Tributado';
  const exactTrib = VALID_TRIBUTACOES.find((t) => normalizeTextKey(t) === tribKey);
  if (exactTrib) {
    tributacao = exactTrib;
  } else if (
    tribKey.includes('isent') ||
    /\b(lci|lca|cri|cra)\b/.test(combined) ||
    combined.includes('debenture incent') ||
    combined.includes('incentivada') ||
    combined.includes('isento') ||
    combined.includes('isenta')
  ) {
    tributacao = 'Isento';
  } else if (tribKey.includes('pgbl') || /\bpgbl\b/.test(combined)) {
    tributacao = 'PGBL';
  } else if (tribKey.includes('vgbl') || /\bvgbl\b/.test(combined)) {
    tributacao = 'VGBL';
  }

  // 2. Tipo de Ativo
  let tipoAtivo = normalizeAssetType(tipoAtivoRaw);
  if (!tipoAtivo) {
    if (
      taxaKey === 'prev' ||
      /\b(prev|previdencia|pgbl|vgbl)\b/.test(combined)
    ) {
      tipoAtivo = 'Previdência';
    } else if (
      /\b(offshore|bdr|usd|dolar|exterior|internacional|s&p|nasdaq|treasury)\b/.test(combined)
    ) {
      tipoAtivo = 'Offshore';
    } else if (
      /\b(fii|fiis|coe|cripto|btc|eth|estruturada|estruturadas|fip|fidc)\b/.test(combined)
    ) {
      tipoAtivo = 'Alternativos (FIIs, Estruturadas, COE, Cripto)';
    } else if (
      /\b(cdb|lci|lca|cri|cra|tesouro|ntn|lft|ltn|debenture|lf|letra financeira|tpf|lc|rdb)\b/.test(combined)
    ) {
      tipoAtivo = 'Renda Fixa (Emissão Bancária, Crédito Privado, TPF)';
    } else if (
      /\b(acao|acoes|fia|etf|bova11|smal11|ivvb11|dividendos|small caps)\b/.test(combined) ||
      /^[a-z]{4}(3|4|5|6|11)\b/.test(normalizeTextKey(fundo))
    ) {
      tipoAtivo = 'Renda Variável';
    } else if (/\b(fim|fic|fundo|rf|di|macro|soberano|caixa)\b/.test(combined)) {
      tipoAtivo = 'Fundos';
    }
  }

  // 3. Classe de Ativo
  let classe = '';
  const cleanedClasseRaw = String(classeRaw ?? '').trim();
  if (cleanedClasseRaw) {
    const exactKnown = VALID_CLASSES.find((c) => normalizeTextKey(c) === normalizeTextKey(cleanedClasseRaw));
    classe = exactKnown || detectSectionClass(cleanedClasseRaw) || normalizeAssetClass(cleanedClasseRaw);
  }
  if (!classe && sectionClass) {
    classe = sectionClass;
  }
  if (!classe) {
    if (/\b(ipca|ntn-?b|inflac|ima-?b)\b/.test(combined)) {
      classe = 'Inflação';
    } else if (/\b(pre-?fixad|ltn|ntn-?f|irf-?m)\b/.test(combined)) {
      classe = 'Pré-Fixado';
    } else if (/\b(caixa|conta corrente|saldo em conta)\b/.test(combined)) {
      classe = 'Caixa';
    } else if (/\b(fii|fiis|coe|cripto|hedge|ouro|dolar|estruturad|offshore)\b/.test(combined)) {
      classe = 'Alternativos/Hedge';
    } else if (
      /\b(acao|acoes|fia|rv|ibov|dividendos|small)\b/.test(combined) ||
      tipoAtivo === 'Renda Variável'
    ) {
      classe = 'RV Local';
    } else if (/\b(fim|macro|multi|multimercado|long\s*&\s*short|long\s+short)\b/.test(combined)) {
      classe = 'Multimercado';
    } else if (/\b(cdi|selic|lft|di|soberano|pos-?fix|cdb|lci|lca|rdb|tesouro)\b/.test(combined)) {
      classe = 'Pós fixado';
    } else {
      classe = 'Pós fixado';
    }
  }

  return { classe, tipoAtivo, tributacao };
}

function scoreHeaderCell(cellKey, fieldSynonyms) {
  if (!cellKey) return 0;
  for (let i = 0; i < fieldSynonyms.length; i += 1) {
    const syn = fieldSynonyms[i];
    if (cellKey === syn) return 100 - i;
    if (cellKey.includes(syn) && syn.length >= 3) return 70 - i;
  }
  return 0;
}

export function detectHeaderAndColumns(rows = [], instituicao = '') {
  const profile = getBankProfile(instituicao);
  const fields = ['fundo', 'valor', 'retornoPct', 'classe', 'tipoAtivo', 'tributacao', 'taxa'];

  const mergedSynonyms = {};
  for (const f of fields) {
    const specific = (profile.synonyms && profile.synonyms[f]) || [];
    const base = COMMON_SYNONYMS[f] || [];
    mergedSynonyms[f] = [...new Set([...specific, ...base])];
  }

  let bestRowIdx = -1;
  let bestScore = 0;
  let bestMap = null;

  const limit = Math.min(rows.length, 25);
  for (let r = 0; r < limit; r += 1) {
    const row = rows[r];
    if (!Array.isArray(row) || row.length < 2) continue;

    const assigned = {};
    const usedCols = new Set();
    let totalScore = 0;

    for (const field of fields) {
      let bestCol = -1;
      let colScore = 0;
      for (let c = 0; c < row.length; c += 1) {
        if (usedCols.has(c)) continue;
        const cellKey = normalizeTextKey(row[c]);
        // Avoid mapping "%" weight column to retornoPct
        if (field === 'retornoPct' && (cellKey === '%' || cellKey === 'peso' || cellKey === 'peso (%)' || cellKey.includes('aloc'))) {
          continue;
        }
        const s = scoreHeaderCell(cellKey, mergedSynonyms[field]);
        if (s > colScore) {
          colScore = s;
          bestCol = c;
        }
      }
      if (bestCol !== -1 && colScore >= 50) {
        assigned[field] = bestCol;
        usedCols.add(bestCol);
        totalScore += colScore;
      }
    }

    // Must match at least ativo + valor to be considered a solid header
    if (assigned.fundo !== undefined && assigned.valor !== undefined && totalScore > bestScore) {
      bestScore = totalScore;
      bestRowIdx = r;
      bestMap = assigned;
    }
  }

  if (bestRowIdx !== -1 && bestMap) {
    return {
      headerRowIndex: bestRowIdx,
      headers: rows[bestRowIdx].map((h, idx) => String(h || '').trim() || `Coluna ${idx + 1}`),
      columnMap: {
        fundoCol: bestMap.fundo ?? -1,
        valorCol: bestMap.valor ?? -1,
        retornoCol: bestMap.retornoPct ?? -1,
        classeCol: bestMap.classe ?? -1,
        tipoAtivoCol: bestMap.tipoAtivo ?? -1,
        tributacaoCol: bestMap.tributacao ?? -1,
        taxaCol: bestMap.taxa ?? -1
      }
    };
  }

  // Fallback: infer columns from first data-like row
  const maxCols = rows.reduce((m, r) => Math.max(m, Array.isArray(r) ? r.length : 0), 0);
  const headers = Array.from({ length: maxCols }, (_, idx) => `Coluna ${idx + 1}`);
  let fundoCol = -1;
  let valorCol = -1;
  let retornoCol = -1;

  for (let r = 0; r < Math.min(rows.length, 15); r += 1) {
    const row = rows[r] || [];
    for (let c = 0; c < row.length; c += 1) {
      const cell = String(row[c] ?? '').trim();
      if (!cell) continue;
      const num = parseLocaleFinancialNumber(cell);
      if (fundoCol === -1 && Number.isNaN(num) && cell.length >= 3) {
        fundoCol = c;
      } else if (valorCol === -1 && Number.isFinite(num) && !cell.includes('%') && Math.abs(num) >= 1) {
        valorCol = c;
      } else if (retornoCol === -1 && Number.isFinite(num) && cell.includes('%')) {
        retornoCol = c;
      }
    }
    if (fundoCol !== -1 && valorCol !== -1) break;
  }

  return {
    headerRowIndex: -1,
    headers,
    columnMap: {
      fundoCol,
      valorCol,
      retornoCol,
      classeCol: -1,
      tipoAtivoCol: -1,
      tributacaoCol: -1,
      taxaCol: -1
    }
  };
}

function isSummaryOrNoiseRow(label) {
  const key = normalizeTextKey(label);
  if (!key) return true;
  if (
    key === 'total' ||
    key.startsWith('total ') ||
    key.startsWith('subtotal') ||
    key.startsWith('patrimonio total') ||
    key.startsWith('saldo total') ||
    key.startsWith('consolidado') ||
    key === 'carteira atual' ||
    key === 'resumo' ||
    key === 'ativo' ||
    key === 'produto' ||
    key === 'fundo'
  ) {
    return true;
  }
  return false;
}

export function extractEntriesFromRows(
  rows = [],
  { instituicao = '', columnOverride = null } = {}
) {
  const cleanInst = String(instituicao ?? '').trim();
  const warnings = [];

  if (!Array.isArray(rows) || rows.length === 0) {
    return {
      entries: [],
      subtotal: 0,
      subtotalCents: 0,
      headerRowIndex: -1,
      headers: [],
      detectedMap: {
        fundoCol: -1,
        valorCol: -1,
        retornoCol: -1,
        classeCol: -1,
        tipoAtivoCol: -1,
        tributacaoCol: -1,
        taxaCol: -1
      },
      effectiveMap: {
        fundoCol: -1,
        valorCol: -1,
        retornoCol: -1,
        classeCol: -1,
        tipoAtivoCol: -1,
        tributacaoCol: -1,
        taxaCol: -1
      },
      skippedRows: 0,
      warnings: ['Nenhuma linha encontrada na planilha.']
    };
  }

  const detected = detectHeaderAndColumns(rows, cleanInst);
  const effectiveMap = {
    ...detected.columnMap,
    ...(columnOverride || {})
  };

  if (effectiveMap.fundoCol < 0 || effectiveMap.valorCol < 0) {
    warnings.push(
      'Não foi possível identificar automaticamente as colunas de Ativo e Valor (R$). Use "Ajustar colunas / aba" para mapeá-las.'
    );
    return {
      entries: [],
      subtotal: 0,
      subtotalCents: 0,
      headerRowIndex: detected.headerRowIndex,
      headers: detected.headers,
      detectedMap: detected.columnMap,
      effectiveMap,
      skippedRows: rows.length,
      warnings
    };
  }

  const startRow = detected.headerRowIndex >= 0 ? detected.headerRowIndex + 1 : 0;
  let currentSectionClass = '';
  const entries = [];
  let subtotalCents = 0;
  let skippedRows = 0;
  let inferredReturnCount = 0;

  for (let r = startRow; r < rows.length; r += 1) {
    const row = rows[r];
    if (!Array.isArray(row) || row.every((c) => !String(c ?? '').trim())) continue;

    const fundoRaw = String(row[effectiveMap.fundoCol] ?? '').trim();
    const valorRaw = row[effectiveMap.valorCol];

    // Check if row is a class section header (e.g. PORT CONSOLIDADO: "PÓS FIXADO", "INFLAÇÃO")
    const maybeSection = detectSectionClass(fundoRaw);
    const otherCellsEmptyOrTotal =
      (effectiveMap.taxaCol < 0 || !String(row[effectiveMap.taxaCol] ?? '').trim()) &&
      (effectiveMap.classeCol < 0 || !String(row[effectiveMap.classeCol] ?? '').trim());
    if (maybeSection && otherCellsEmptyOrTotal) {
      currentSectionClass = maybeSection;
      skippedRows += 1;
      continue;
    }

    if (isSummaryOrNoiseRow(fundoRaw)) {
      skippedRows += 1;
      continue;
    }

    const valor = parseLocaleFinancialNumber(valorRaw);
    if (!Number.isFinite(valor) || valor <= 0) {
      skippedRows += 1;
      continue;
    }

    let retornoPct = 0;
    let retornoInferido = true;
    if (effectiveMap.retornoCol >= 0) {
      const retRaw = row[effectiveMap.retornoCol];
      const parsedRet = parseLocaleFinancialNumber(retRaw);
      if (Number.isFinite(parsedRet)) {
        retornoPct = parsedRet;
        retornoInferido = false;
      }
    }
    if (retornoInferido) {
      inferredReturnCount += 1;
    }

    const classeRaw = effectiveMap.classeCol >= 0 ? row[effectiveMap.classeCol] : '';
    const tipoAtivoRaw = effectiveMap.tipoAtivoCol >= 0 ? row[effectiveMap.tipoAtivoCol] : '';
    const tributacaoRaw = effectiveMap.tributacaoCol >= 0 ? row[effectiveMap.tributacaoCol] : '';
    const taxaRaw = effectiveMap.taxaCol >= 0 ? row[effectiveMap.taxaCol] : '';

    const inferred = inferirClassificacaoAtivo({
      fundo: fundoRaw,
      classeRaw,
      tipoAtivoRaw,
      tributacaoRaw,
      taxaRaw,
      sectionClass: currentSectionClass
    });

    const valorCents = toCents(valor);
    subtotalCents += valorCents;

    entries.push({
      instituicao: cleanInst,
      fundo: fundoRaw,
      classe: inferred.classe,
      tipoAtivo: inferred.tipoAtivo,
      tributacao: inferred.tributacao,
      valor: fromCents(valorCents),
      retornoPct,
      retornoInferido
    });
  }

  if (entries.length === 0) {
    warnings.push(
      'Nenhum ativo com valor positivo foi extraído. Verifique a aba selecionada ou ajuste o mapeamento de colunas.'
    );
  } else if (inferredReturnCount > 0) {
    warnings.push(
      `${inferredReturnCount} ativo(s) sem retorno mensal no arquivo foram preenchidos com 0,00% para revisão.`
    );
  }

  return {
    entries,
    subtotal: fromCents(subtotalCents),
    subtotalCents,
    headerRowIndex: detected.headerRowIndex,
    headers: detected.headers,
    detectedMap: detected.columnMap,
    effectiveMap,
    skippedRows,
    warnings
  };
}

export function extractEntriesFromPdfLines(lines = [], { instituicao = '' } = {}) {
  const cleanInst = String(instituicao ?? '').trim();
  const warnings = [];
  const entries = [];
  let subtotalCents = 0;
  let currentSectionClass = '';
  let inferredReturnCount = 0;
  let pendingAssetLabel = '';

  const moneyRegex = /(?:R\$\s*)?(-?\d{1,3}(?:\.\d{3})*,\d{2})(?!\d|\s*%)/g;
  const pctRegex = /([+-]?\d{1,3},\d{1,4})\s*%/g;

  const isPdfNoiseLine = (lineKey) =>
    lineKey.startsWith('total') ||
    lineKey.startsWith('subtotal') ||
    lineKey.startsWith('patrimonio') ||
    lineKey.startsWith('saldo total') ||
    lineKey.startsWith('pagina ') ||
    lineKey.startsWith('emissao') ||
    lineKey.startsWith('posicao consolidada') ||
    lineKey.startsWith('posicao em') ||
    lineKey.startsWith('data base') ||
    lineKey.startsWith('ouvidoria') ||
    lineKey.startsWith('sac ') ||
    lineKey.startsWith('agencia') ||
    lineKey.startsWith('cliente:') ||
    lineKey.startsWith('assessor') ||
    lineKey.includes('rentabilidade passada') ||
    lineKey.includes('garantia de rentabilidade') ||
    lineKey.includes('cnpj') ||
    lineKey.includes('cpf');

  for (const rawLine of lines) {
    const line = String(rawLine ?? '').trim();
    if (!line || line.length < 3) continue;

    // Detect standalone section headers in PDF
    const maybeSection = detectSectionClass(line);
    if (maybeSection) {
      currentSectionClass = maybeSection;
      pendingAssetLabel = '';
      continue;
    }

    const lineKey = normalizeTextKey(line);
    if (isPdfNoiseLine(lineKey)) {
      pendingAssetLabel = '';
      continue;
    }

    const moneyMatches = [...line.matchAll(moneyRegex)];
    if (moneyMatches.length === 0) {
      // Remember candidate asset label in case the PDF breaks asset name and values onto consecutive lines
      if (/[a-zA-ZÀ-ÿ]{3,}/.test(line) && !isSummaryOrNoiseRow(line) && line.length <= 90) {
        pendingAssetLabel = line.replace(/\t+/g, ' ').replace(/\s+/g, ' ').trim();
      } else {
        pendingAssetLabel = '';
      }
      continue;
    }

    const parsedMoneys = moneyMatches
      .map((m) => ({ raw: m[1], index: m.index, value: parseLocaleFinancialNumber(m[1]) }))
      .filter((m) => Number.isFinite(m.value) && m.value > 0);

    if (parsedMoneys.length === 0) {
      pendingAssetLabel = '';
      continue;
    }

    // In bank PDFs with multiple columns (e.g. Valor Aplicado | Saldo Bruto | Saldo Líquido), prefer Saldo Bruto
    const chosenMoney = parsedMoneys.length >= 2 ? parsedMoneys[1] : parsedMoneys[0];

    // Extract asset name before first monetary token (or fallback to pending label from previous line)
    let fundo = line
      .slice(0, parsedMoneys[0].index)
      .replace(/\t+/g, ' ')
      .replace(/R\$\s*$/i, '')
      .replace(/\b\d{2}\/\d{2}\/\d{2,4}\b/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

    fundo = fundo.replace(/[-|:;]+$/, '').trim();
    if ((!fundo || fundo.length < 2) && pendingAssetLabel) {
      fundo = pendingAssetLabel;
    }
    pendingAssetLabel = '';

    if (!fundo || fundo.length < 2 || isSummaryOrNoiseRow(fundo)) continue;

    // Extract optional return percentage
    const pctMatches = [...line.matchAll(pctRegex)]
      .map((m) => parseLocaleFinancialNumber(m[1]))
      .filter((v) => Number.isFinite(v) && Math.abs(v) < 80);

    let retornoPct = 0;
    let retornoInferido = true;
    if (pctMatches.length > 0) {
      retornoPct = pctMatches[pctMatches.length - 1];
      retornoInferido = false;
    } else {
      inferredReturnCount += 1;
    }

    const inferred = inferirClassificacaoAtivo({
      fundo,
      sectionClass: currentSectionClass
    });

    const valorCents = toCents(chosenMoney.value);
    subtotalCents += valorCents;

    entries.push({
      instituicao: cleanInst,
      fundo,
      classe: inferred.classe,
      tipoAtivo: inferred.tipoAtivo,
      tributacao: inferred.tributacao,
      valor: fromCents(valorCents),
      retornoPct,
      retornoInferido
    });
  }

  if (entries.length === 0) {
    warnings.push(
      'Nenhum ativo foi identificado automaticamente nas linhas do PDF. Você pode colar o texto copiado do PDF abaixo ou adicionar/editar linhas na prévia.'
    );
  } else if (inferredReturnCount > 0) {
    warnings.push(
      `${inferredReturnCount} ativo(s) do PDF sem retorno mensal foram preenchidos com 0,00% para revisão.`
    );
  }

  return {
    entries,
    subtotal: fromCents(subtotalCents),
    subtotalCents,
    warnings
  };
}

export function summarizeConsolidatedBatch(entries = []) {
  let totalCents = 0;
  let inferredReturnCount = 0;
  const byInstMap = new Map();

  for (const item of entries) {
    const cents = toCents(item?.valor ?? 0);
    totalCents += cents;
    if (item?.retornoInferido) inferredReturnCount += 1;

    const instLabel = String(item?.instituicao ?? '').trim() || 'Sem instituição';
    const key = normalizeInstitutionKey(instLabel);
    const existing = byInstMap.get(key) || { instituicao: instLabel, count: 0, totalCents: 0 };
    existing.count += 1;
    existing.totalCents += cents;
    byInstMap.set(key, existing);
  }

  const porInstituicao = Array.from(byInstMap.values()).map((g) => ({
    instituicao: g.instituicao,
    count: g.count,
    total: fromCents(g.totalCents),
    totalCents: g.totalCents
  }));

  return {
    total: fromCents(totalCents),
    totalCents,
    totalAtivos: entries.length,
    totalInstituicoes: porInstituicao.length,
    inferredReturnCount,
    porInstituicao
  };
}
