// Pure, deterministic bank-specific PDF report parsers (P-001 & P-002 compliant).
// Supports: Itaú, XP (XPerformance / white-labels like Davos), Santander Book,
// Santander Corretora (Toro), and BTG Pactual (Extrato da Conta Investimento / white-labels like Pace).

import { toCents, fromCents } from './calculator.js';
import {
  normalizeTextKey,
  parseLocaleFinancialNumber,
  inferirClassificacaoAtivo,
  extractEntriesFromPdfLines
} from './bank-profiles.js';

const PT_MONTH_ABBR = {
  jan: 1, fev: 2, mar: 3, abr: 4, mai: 5, jun: 6,
  jul: 7, ago: 8, set: 9, out: 10, nov: 11, dez: 12
};

const PT_MONTH_FULL = {
  janeiro: 1, fevereiro: 2, marco: 3, abril: 4, maio: 5, junho: 6,
  julho: 7, agosto: 8, setembro: 9, outubro: 10, novembro: 11, dezembro: 12
};

function sanitizePdfText(text) {
  return String(text ?? '')
    .replace(/\u00A0/g, ' ')
    .replace(/\uFFFD/g, '-')
    // Fix common UTF-8-as-Latin1 mojibake seen in BTG statements (e.g. COOXUPÃ‰ -> COOXUPÉ)
    .replace(/Ã‰/g, 'É')
    .replace(/Ã‡/g, 'Ç')
    .replace(/Ãƒ/g, 'Ã')
    .replace(/Ã“/g, 'Ó')
    .replace(/Ãš/g, 'Ú')
    .replace(/Ã\u0081/g, 'Á')
    .replace(/Ã¡/g, 'á')
    .replace(/Ã©/g, 'é')
    .replace(/Ã­/g, 'í')
    .replace(/Ã³/g, 'ó')
    .replace(/Ãº/g, 'ú')
    .replace(/Ã£/g, 'ã')
    .replace(/Ãµ/g, 'õ')
    .replace(/Ã§/g, 'ç')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizePagesInput(input) {
  if (Array.isArray(input) && input.length > 0 && typeof input[0] === 'object' && Array.isArray(input[0].lines)) {
    return input.map((p, idx) => ({
      pageNumber: p.pageNumber || idx + 1,
      lines: p.lines.map((l) => String(l ?? '').trim()).filter(Boolean),
      rows: Array.isArray(p.rows) ? p.rows : [],
      text: p.text || p.lines.join('\n')
    }));
  }
  if (Array.isArray(input)) {
    const lines = input.map((l) => String(l ?? '').trim()).filter(Boolean);
    return [{ pageNumber: 1, lines, rows: [], text: lines.join('\n') }];
  }
  if (typeof input === 'string') {
    const lines = input.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n').map((l) => l.trim()).filter(Boolean);
    return [{ pageNumber: 1, lines, rows: [], text: lines.join('\n') }];
  }
  return [];
}

function parseDateBR(dateStr) {
  const m = /(\d{2})\/(\d{2})\/(\d{2,4})/.exec(String(dateStr ?? ''));
  if (!m) return null;
  const day = Number(m[1]);
  const month = Number(m[2]);
  let year = Number(m[3]);
  if (year < 100) year += 2000;
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return {
    day,
    month,
    year,
    formatted: `${String(day).padStart(2, '0')}/${String(month).padStart(2, '0')}/${year}`
  };
}

function parseMonthYearBR(str) {
  const m = /(\d{2})\/(\d{2,4})/.exec(String(str ?? ''));
  if (!m) return null;
  const month = Number(m[1]);
  let year = Number(m[2]);
  if (year < 100) year += 2000;
  if (month < 1 || month > 12) return null;
  return { month, year };
}

function parsePtMonthYearName(str) {
  const key = normalizeTextKey(str);
  for (const [name, month] of Object.entries(PT_MONTH_FULL)) {
    const re = new RegExp(`\\b${name}\\s*(?:de\\s*)?(\\d{4})\\b`);
    const m = re.exec(key);
    if (m) return { month, year: Number(m[1]) };
  }
  for (const [abbr, month] of Object.entries(PT_MONTH_ABBR)) {
    const re = new RegExp(`\\b${abbr}\\.?\\s*\\/\\s*(\\d{2,4})\\b`);
    const m = re.exec(key);
    if (m) {
      let year = Number(m[1]);
      if (year < 100) year += 2000;
      return { month, year };
    }
  }
  return null;
}

function sumCents(entries) {
  let total = 0;
  for (const e of entries) {
    total += toCents(e.valor || 0);
  }
  return total;
}

function buildChecksumStatus(extractedCents, expectedValue) {
  if (!Number.isFinite(expectedValue) || expectedValue <= 0) {
    return { expectedTotal: null, extractedTotal: fromCents(extractedCents), diffCents: null, matched: null };
  }
  const expectedCents = toCents(expectedValue);
  const diffCents = extractedCents - expectedCents;
  return {
    expectedTotal: fromCents(expectedCents),
    extractedTotal: fromCents(extractedCents),
    diffCents,
    matched: Math.abs(diffCents) <= 5 // up to R$ 0.05 rounding tolerance
  };
}

/**
 * Detects which bank PDF layout the extracted pages correspond to.
 */
export function detectBankReportType(pagesInput) {
  const pages = normalizePagesInput(pagesInput);
  const fullText = normalizeTextKey(pages.map((p) => p.lines.join('\n')).join('\n'));
  const compactText = fullText.replace(/\s+/g, '');

  if (
    fullText.includes('book de investimentos') &&
    (fullText.includes('santander') || fullText.includes('rentabilidade por classe de ativos'))
  ) {
    return { type: 'santander_book', label: 'Santander (Book de Investimentos)', instituicao: 'Santander' };
  }

  if (
    (fullText.includes('santander') && fullText.includes('corretora')) ||
    fullText.includes('toro corretora') ||
    fullText.includes('toroinvestimentos') ||
    fullText.includes('composicao de produtos da sua carteira')
  ) {
    return { type: 'santander_corretora', label: 'Santander Corretora (Toro)', instituicao: 'Santander Corretora' };
  }

  if (
    fullText.includes('xperformance') ||
    fullText.includes('xp investimentos corretora') ||
    compactText.includes('posicaodetalhadadosativos')
  ) {
    return { type: 'xp', label: 'XP (XPerformance)', instituicao: 'XP' };
  }

  if (
    fullText.includes('extrato da conta investimento') &&
    (fullText.includes('btg') ||
      fullText.includes('fundo de investimento - posicao') ||
      fullText.includes('renda fixa - posicao') ||
      fullText.includes('previdencia individual - posicao'))
  ) {
    return { type: 'btg', label: 'BTG Pactual (Extrato Conta Investimento)', instituicao: 'BTG' };
  }

  if (
    (fullText.includes('posicao de investimentos') || fullText.includes('detalhamento de ativos')) &&
    (fullText.includes('itau') || fullText.includes('rentab. simulada') || /ag\s+\d{2,4}[x\d]*\s*\/\s*cc/.test(fullText))
  ) {
    return { type: 'itau', label: 'Itaú (Posição de Investimentos)', instituicao: 'Itaú' };
  }

  return { type: 'generic', label: 'PDF Genérico', instituicao: '' };
}

// ============================================================================
// 1. ITAÚ — Posição de Investimentos
// ============================================================================

const ITAU_CLASS_MAP = {
  'pos-fixado': 'Pós fixado',
  'pos fixado': 'Pós fixado',
  'renda fixa ativo': 'Pós fixado',
  'rf ativo': 'Pós fixado',
  prefixado: 'Pré-Fixado',
  'pre-fixado': 'Pré-Fixado',
  'pre fixado': 'Pré-Fixado',
  inflacao: 'Inflação',
  multimercado: 'Multimercado',
  'renda variavel': 'RV Local',
  acoes: 'RV Local',
  internacional: 'Alternativos/Hedge',
  alternativos: 'Alternativos/Hedge',
  imobiliario: 'Alternativos/Hedge'
};

function mapItauClass(label) {
  const key = normalizeTextKey(label);
  return ITAU_CLASS_MAP[key] || null;
}

export function parseItauPdf(pagesInput, { instituicao = 'Itaú' } = {}) {
  const pages = normalizePagesInput(pagesInput);
  const fullText = pages.map((p) => p.lines.join('\n')).join('\n');
  const warnings = [];

  // Metadata
  const posDateMatch = /Data da posi[çc][ãa]o:\s*(\d{2}\/\d{2}\/\d{4})/i.exec(fullText);
  const parsedPosDate = posDateMatch ? parseDateBR(posDateMatch[1]) : null;
  const coverMonthYear = !parsedPosDate ? parsePtMonthYearName(pages[0]?.lines.join(' ') || '') : null;
  const refMonth = parsedPosDate?.month || coverMonthYear?.month || null;
  const refYear = parsedPosDate?.year || coverMonthYear?.year || null;

  const hasGrossUpSimulated = /rentab(?:ilidade)?\.?\s*simulada/i.test(fullText);

  // Expected total from Resumo Financeiro
  let expectedTotal = null;
  const saldoBrutoSummaryMatch = /Saldo bruto\s*(?:\n|\s)+(?:R\$\s*)?(\d{1,3}(?:\.\d{3})*,\d{2})/i.exec(fullText);
  if (saldoBrutoSummaryMatch) {
    expectedTotal = parseLocaleFinancialNumber(saldoBrutoSummaryMatch[1]);
  }

  // Benchmarks (prefer Rentabilidade 12m table or Performance da carteira table)
  let cdiPct = null;
  let ipcaPct = null;
  for (const page of pages) {
    const pKey = normalizeTextKey(page.lines.join('\n'));
    if (pKey.includes('performance da carteira') || pKey.includes('historico de rentabilidade')) {
      for (const line of page.lines) {
        const lKey = normalizeTextKey(line);
        const nums = [...line.matchAll(/(-?\s*\d{1,2},\d{2})/g)]
          .map((m) => parseLocaleFinancialNumber(m[1].replace(/\s+/g, '')))
          .filter(Number.isFinite);
        if (pKey.includes('performance da carteira')) {
          // Columns: Out/26 | Nov/26 | 2025 | 2026 | 12m | 24m | 36m => index 1 is current month
          if (lKey.startsWith('cdi') && nums.length >= 2 && cdiPct === null) {
            cdiPct = nums[1];
          } else if ((lKey.startsWith('inflacao') || lKey.startsWith('ipca')) && nums.length >= 2 && ipcaPct === null) {
            ipcaPct = nums[1];
          }
        } else if (pKey.includes('historico de rentabilidade')) {
          // Last column is Acumulado; second-to-last is reference month
          if (lKey.startsWith('cdi') && nums.length >= 2 && cdiPct === null) {
            cdiPct = nums[nums.length - 2];
          } else if (lKey.startsWith('ipca') && nums.length >= 2 && ipcaPct === null) {
            ipcaPct = nums[nums.length - 2];
          }
        }
      }
    }
  }

  // Extract monthly movements from Extrato page
  const movementsByFundHint = [];
  for (const page of pages) {
    const pKey = normalizeTextKey(page.lines.join('\n'));
    if (!pKey.includes('movimentacoes no mes')) continue;
    for (const line of page.lines) {
      const m = /^\d{2}\/\d{2}\/\d{4}\s+(.+?)\s+(Resgate|Aplica[çc][ãa]o)\s+R\$\s*(\d{1,3}(?:\.\d{3})*,\d{2})/i.exec(line);
      if (m) {
        const desc = sanitizePdfText(m[1]);
        const isOut = /resgate/i.test(m[2]) || /resgate/i.test(desc);
        const val = parseLocaleFinancialNumber(m[3]);
        if (Number.isFinite(val)) {
          movementsByFundHint.push({ descKey: normalizeTextKey(desc), value: isOut ? -val : val });
        }
      }
    }
  }

  // Extrai ativos das páginas de Detalhamento de Ativos
  const entries = [];
  let currentClasse = 'Pós fixado';
  let currentSectionRaw = '';
  let lastEntry = null;
  let lastEntryMonthGainAssigned = false;

  const isHeaderOrFooter = (lineKey) =>
    lineKey.startsWith('detalhamento de ativos') ||
    lineKey.startsWith('ag ') ||
    lineKey.startsWith('data da posicao') ||
    lineKey.startsWith('rentab. simulada') ||
    lineKey.startsWith('ativos saldo bruto') ||
    lineKey.startsWith('rentabilidade (%)') ||
    lineKey.startsWith('rent. ') ||
    /^\d{2}\s+de\s+[a-z]+\s+de\s+\d{4}/.test(lineKey) ||
    /^\d+\s+de\s+\d+$/.test(lineKey);

  // Asset main row: <Name> <SaldoBruto> <SaldoLiquido> <Alocacao%> [dates/taxa] [rentabilidade tokens...]
  const assetRowRe = /^(.+?)\s+(\d{1,3}(?:\.\d{3})*,\d{2})\s+(\d{1,3}(?:\.\d{3})*,\d{2})\s+(\d{1,3},\d{2})%(.*)$/;
  // Section subtotal row: <ClassName> <SaldoBruto> - <Alocacao%>
  const sectionRowRe = /^([A-Za-zÀ-ÿ\s\-]+?)\s+(\d{1,3}(?:\.\d{3})*,\d{2})\s+-\s+(\d{1,3},\d{2})%/;
  // Upper stacked percentage-only line emitted by PDF.js when % sits slightly above vertically-centered asset name
  const pctOnlyLineRe = /^(?:(?:-?\d{1,3},\d{2}%|-)\s*){2,8}$/;

  for (const page of pages) {
    const pKey = normalizeTextKey(page.lines.join('\n'));
    if (!pKey.includes('detalhamento de ativos')) continue;

    // Collect pending percentage/R$ lines if OCR/PDF split columns across lines
    const lines = page.lines.map((l) => l.replace(/\t+/g, ' ').replace(/\s+/g, ' ').trim());
    let pendingUpperPcts = null;

    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i];
      const lineKey = normalizeTextKey(line);
      if (!line || isHeaderOrFooter(lineKey)) {
        pendingUpperPcts = null;
        continue;
      }

      // Check standalone class header
      const standaloneClass = mapItauClass(line);
      if (standaloneClass) {
        currentClasse = standaloneClass;
        currentSectionRaw = line;
        lastEntry = null;
        pendingUpperPcts = null;
        continue;
      }

      // Check class subtotal row (e.g. "Pós-fixado 3.748.557,92 - 73,80% ...")
      const secMatch = sectionRowRe.exec(line);
      if (secMatch) {
        const mapped = mapItauClass(secMatch[1]);
        if (mapped) {
          currentClasse = mapped;
          currentSectionRaw = secMatch[1].trim();
          lastEntry = null;
          pendingUpperPcts = null;
          continue;
        }
      }

      // Check upper stacked percentage-only line (PDF.js splits top/middle/bottom of Itaú rows)
      if (pctOnlyLineRe.test(line) && line.includes('%')) {
        pendingUpperPcts = line
          .split(/\s+/)
          .filter((t) => t === '-' || /^-?\d{1,3},\d{2}%$/.test(t))
          .map((t) => (t === '-' ? null : parseLocaleFinancialNumber(t)));
        continue;
      }

      // Check asset row
      const assetMatch = assetRowRe.exec(line);
      if (assetMatch) {
        const fundo = sanitizePdfText(assetMatch[1]);
        const saldoBruto = parseLocaleFinancialNumber(assetMatch[2]);
        const saldoLiquido = parseLocaleFinancialNumber(assetMatch[3]);
        const tail = assetMatch[5] || '';

        if (!fundo || !Number.isFinite(saldoBruto) || saldoBruto <= 0) {
          pendingUpperPcts = null;
          continue;
        }

        // Parse tail: Data de aplicação | Taxa contratada | Data de venc. | Rent. Prev | Rent. Curr | ...
        const dates = [...tail.matchAll(/\b(\d{2}\/\d{2}\/\d{4})\b/g)].map((m) => m[1]);
        const liquidez = dates.length >= 2 ? `Venc. ${dates[1]}` : '';

        // Strip dates and "Taxa contratada" (which appears between the two dates, e.g. "23/09/2026 100,00% 28/08/2031")
        let rentTail = tail;
        if (dates.length >= 2) {
          const secondDateIdx = rentTail.indexOf(dates[1]);
          if (secondDateIdx !== -1) {
            rentTail = rentTail.slice(secondDateIdx + dates[1].length);
          }
        } else {
          // Remove leading 3 placeholder dashes ("- - -")
          rentTail = rentTail.replace(/^\s*(?:-\s+){1,3}/, '');
        }

        // Extract rentability tokens on the same line (could be "%" or "-")
        const sameLinePcts = [...rentTail.matchAll(/(-?\d{1,3},\d{2})%/g)].map((m) =>
          parseLocaleFinancialNumber(m[1])
        );

        let retornoPct = 0;
        let retornoInferido = true;
        let ganhoMesReais = null;

        if (sameLinePcts.length >= 2) {
          // [0] = Mês anterior (Out/26), [1] = Mês atual (Nov/26)
          retornoPct = sameLinePcts[1];
          retornoInferido = false;
        } else if (sameLinePcts.length === 1) {
          retornoPct = sameLinePcts[0];
          retornoInferido = false;
        } else if (pendingUpperPcts && pendingUpperPcts.length >= 2) {
          if (Number.isFinite(pendingUpperPcts[1])) {
            retornoPct = pendingUpperPcts[1];
            retornoInferido = false;
          } else if (Number.isFinite(pendingUpperPcts[0])) {
            retornoPct = pendingUpperPcts[0];
            retornoInferido = false;
          }
        } else {
          // Multi-line fallback (when each Rent column sits on consecutive lines: pct then R$)
          const collectedPcts = [];
          const collectedReais = [];
          let look = i + 1;
          while (look < lines.length && collectedPcts.length < 6) {
            const nxt = lines[look];
            if (assetRowRe.test(nxt) || sectionRowRe.test(nxt) || mapItauClass(nxt) || isHeaderOrFooter(normalizeTextKey(nxt))) {
              break;
            }
            const pctOnly = /^(-?\d{1,3},\d{2})%$/.exec(nxt);
            const rOnly = /^R\$\s*(-?\d{1,3}(?:\.\d{3})*,\d{2})$/.exec(nxt);
            if (pctOnly) {
              collectedPcts.push(parseLocaleFinancialNumber(pctOnly[1]));
            } else if (rOnly) {
              collectedReais.push(parseLocaleFinancialNumber(rOnly[1]));
            } else if (nxt === '-') {
              // Each "-" pair represents missing pct + R$
              collectedPcts.push(null);
            } else {
              break;
            }
            look += 1;
          }
          if (collectedPcts.length >= 2 && Number.isFinite(collectedPcts[1])) {
            retornoPct = collectedPcts[1];
            retornoInferido = false;
            if (collectedReais.length >= 2 && Number.isFinite(collectedReais[1])) {
              ganhoMesReais = collectedReais[1];
            }
            i = look - 1;
          }
        }
        pendingUpperPcts = null;

        const inferred = inferirClassificacaoAtivo({
          fundo,
          classeRaw: currentClasse,
          sectionClass: currentClasse
        });

        // Refine Itaú specifics:
        // - If "Internacional" section and COE -> Alternativos
        if (normalizeTextKey(currentSectionRaw) === 'internacional' && !/\bcoe\b/i.test(fundo)) {
          inferred.tipoAtivo = 'Offshore';
        }
        // - If LCA/LCI/CRI/CRA and Saldo Bruto == Saldo Líquido, confirm Isento
        if (/\b(lci|lca|cri|cra)\b/i.test(fundo)) {
          inferred.tributacao = 'Isento';
        }

        // Match monthly movement if found in Extrato
        let movimentacaoLiquida = 0;
        const fundKey = normalizeTextKey(fundo);
        for (const mv of movementsByFundHint) {
          const coreName = fundKey.replace(/^\(\d+\)\s*/, '');
          if (coreName.length >= 6 && mv.descKey.includes(coreName)) {
            movimentacaoLiquida += mv.value;
          }
        }

        const entryObj = {
          instituicao,
          fundo,
          classe: inferred.classe,
          tipoAtivo: inferred.tipoAtivo,
          tributacao: inferred.tributacao,
          regimeIrPrevidencia: null,
          liquidez,
          movimentacaoLiquida,
          valor: fromCents(toCents(saldoBruto)),
          saldoLiquido: fromCents(toCents(saldoLiquido)),
          retornoPct,
          retornoInferido,
          ganhoMesReais
        };

        entries.push(entryObj);
        lastEntry = entryObj;
        lastEntryMonthGainAssigned = ganhoMesReais !== null;
        continue;
      }

      // Check R$ gain sub-row immediately below an asset row (e.g. "R$ 13.031,32 R$ 8.395,80 ...")
      if (lastEntry && !lastEntryMonthGainAssigned && /^R\$\s*-?\d/.test(line)) {
        const gainMatches = [...line.matchAll(/R\$\s*(-?\d{1,3}(?:\.\d{3})*,\d{2})/g)].map((m) =>
          parseLocaleFinancialNumber(m[1])
        );
        if (gainMatches.length >= 2 && Number.isFinite(gainMatches[1])) {
          lastEntry.ganhoMesReais = gainMatches[1];
          lastEntryMonthGainAssigned = true;
        }
        pendingUpperPcts = null;
      }
    }
  }

  // Handle simulated gross-up on exempt assets (e.g. LCA/LCI)
  let grossUpAdjustedCount = 0;
  if (hasGrossUpSimulated) {
    for (const e of entries) {
      if (e.tributacao === 'Isento' && !e.retornoInferido && e.retornoPct > 0) {
        if (Number.isFinite(e.ganhoMesReais) && e.ganhoMesReais > 0 && e.valor > e.ganhoMesReais) {
          // Recover effective exempt monthly return from R$ gain so Consolidador's Gross-Up doesn't double-count
          const base = e.valor - e.ganhoMesReais;
          e.retornoPct = Number(((e.ganhoMesReais / base) * 100).toFixed(4));
          grossUpAdjustedCount += 1;
        } else {
          // Revert 15% simulated gross-up: r_isento = r_simulado * 0.85
          e.retornoPct = Number((e.retornoPct * 0.85).toFixed(4));
          grossUpAdjustedCount += 1;
        }
      }
    }
  }

  if (hasGrossUpSimulated && grossUpAdjustedCount > 0) {
    warnings.push(
      `Itaú ("Rentab. simulada"): ${grossUpAdjustedCount} ativo(s) isento(s) tiveram o gross-up de 15% revertido para a taxa efetiva isenta, evitando duplo gross-up no Consolidador.`
    );
  }

  const subtotalCents = sumCents(entries);
  const checksum = buildChecksumStatus(subtotalCents, expectedTotal);
  if (checksum.matched === false) {
    warnings.push(
      `Soma extraída (R$ ${checksum.extractedTotal.toFixed(2)}) difere do Saldo Bruto do resumo (R$ ${checksum.expectedTotal.toFixed(2)}). Revise os itens.`
    );
  }

  return {
    bankType: 'itau',
    bankLabel: 'Itaú (Posição de Investimentos)',
    instituicao,
    clientName: null,
    refDate: parsedPosDate?.formatted || null,
    refMonth,
    refYear,
    benchmarks: { cdiPct, ipcaPct },
    entries,
    subtotal: fromCents(subtotalCents),
    subtotalCents,
    checksum,
    warnings
  };
}

// ============================================================================
// 2. XP / XPERFORMANCE (incl. White-labels como DAVOS)
// ============================================================================

const XP_STRATEGY_MAP = {
  'pos fixado': 'Pós fixado',
  'pos-fixado': 'Pós fixado',
  'pre fixado': 'Pré-Fixado',
  'pre-fixado': 'Pré-Fixado',
  prefixado: 'Pré-Fixado',
  inflacao: 'Inflação',
  multimercado: 'Multimercado',
  'renda variavel': 'RV Local',
  acoes: 'RV Local',
  internacional: 'Alternativos/Hedge',
  'fundos imobiliarios': 'Alternativos/Hedge',
  alternativos: 'Alternativos/Hedge',
  caixa: 'Caixa',
  proventos: 'Caixa',
  previdencia: 'Pós fixado'
};

function mapXpStrategy(label) {
  const key = normalizeTextKey(label);
  return XP_STRATEGY_MAP[key] || null;
}

export function parseXpPdf(pagesInput, { instituicao = 'XP' } = {}) {
  const pages = normalizePagesInput(pagesInput);
  const fullText = pages.map((p) => p.lines.join('\n')).join('\n');
  const warnings = [];

  const refDateMatch = /Data de [Rr]efer[êe]ncia:?\s*(\d{2}\/\d{2}\/\d{4})/i.exec(fullText);
  const parsedRefDate = refDateMatch ? parseDateBR(refDateMatch[1]) : null;
  const hasGrossUp = /contempla gross up|simula a incid[êe]ncia de ir/i.test(fullText);

  let expectedTotal = null;
  const patMatch = /PATRIM[ÔO]NIO TOTAL BRUTO:?\s*(?:\n|\s)+R\$\s*(\d{1,3}(?:\.\d{3})*,\d{2})/i.exec(fullText);
  if (patMatch) {
    expectedTotal = parseLocaleFinancialNumber(patMatch[1]);
  }

  // Benchmarks (CDI / IPCA) from Referências (%) or Índices de Referência
  let cdiPct = null;
  let ipcaPct = null;
  for (const page of pages) {
    for (const line of page.lines) {
      const lKey = normalizeTextKey(line);
      const pcts = [...line.matchAll(/(-?\d{1,2},\d{2})%/g)].map((m) => parseLocaleFinancialNumber(m[1]));
      if (lKey.startsWith('cdi ') && pcts.length >= 2 && cdiPct === null) {
        cdiPct = pcts[0];
      } else if (lKey.startsWith('ipca ') && pcts.length >= 2 && ipcaPct === null) {
        ipcaPct = pcts[0];
      }
    }
  }

  // Extract assets from POSIÇÃO DETALHADA DOS ATIVOS page(s)
  const entries = [];
  let currentClasse = 'Pós fixado';

  const assetLineRe = /^(.*?)\s*R\$\s*(\d{1,3}(?:\.\d{3})*,\d{2})\s+([\d.,]+|-)\s+(\d{1,3},\d{2})%(.*)$/;
  const isXpNoise = (lineKey) => {
    const compact = lineKey.replace(/\s+/g, '');
    return (
      compact.includes('posicaodetalhada') ||
      compact.includes('precificacaoderendafixa') ||
      compact.startsWith('estrategiassaldobruto') ||
      compact.startsWith('mesatualano') ||
      lineKey.startsWith('legenda') ||
      lineKey.includes('xperformance') ||
      lineKey.includes('os dados dos ativos') ||
      lineKey.startsWith('caixa (0,00%)') ||
      lineKey.startsWith('proventos (0,00%)') ||
      /^\d{2}$/.test(lineKey) ||
      lineKey === '1' ||
      lineKey === '¹'
    );
  };

  for (const page of pages) {
    const pCompact = normalizeTextKey(page.lines.join('\n')).replace(/\s+/g, '');
    if (!pCompact.includes('posicaodetalhadadosativos') && !pCompact.includes('saldobrutoqtd')) {
      continue;
    }

    const lines = page.lines.map((l) => l.replace(/\t+/g, ' ').replace(/\s+/g, ' ').trim());
    let pendingName = '';
    let lastEntry = null;

    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i];
      const lineKey = normalizeTextKey(line);
      if (!line || isXpNoise(lineKey)) {
        pendingName = '';
        continue;
      }

      const m = assetLineRe.exec(line);
      if (m) {
        let label = sanitizePdfText(m[1]);
        const saldoBruto = parseLocaleFinancialNumber(m[2]);
        const qtdToken = m[3];
        const tail = m[5] || '';

        if (!label && pendingName) {
          label = pendingName;
        } else if (pendingName && label) {
          label = `${pendingName} ${label}`.trim();
        }
        pendingName = '';

        // Check if this is a strategy subtotal row (e.g. "Pós Fixado R$ 3.280.680,36 - 100,00% ...")
        const stratMapped = mapXpStrategy(label);
        if (stratMapped && qtdToken === '-') {
          currentClasse = stratMapped;
          lastEntry = null;
          continue;
        }

        if (!label || !Number.isFinite(saldoBruto) || saldoBruto <= 0) {
          lastEntry = null;
          continue;
        }

        // First % in tail (after %Aloc.) is MÊS ATUAL -> Rent.
        const pctMatches = [...tail.matchAll(/(-?\d{1,3},\d{2})%/g)].map((x) =>
          parseLocaleFinancialNumber(x[1])
        );
        const retornoPct = pctMatches.length > 0 ? pctMatches[0] : 0;
        const retornoInferido = pctMatches.length === 0;

        const inferred = inferirClassificacaoAtivo({
          fundo: label,
          classeRaw: currentClasse,
          sectionClass: currentClasse
        });

        const entryObj = {
          instituicao,
          fundo: label,
          classe: inferred.classe,
          tipoAtivo: inferred.tipoAtivo,
          tributacao: inferred.tributacao,
          regimeIrPrevidencia: null,
          liquidez: '',
          movimentacaoLiquida: 0,
          valor: fromCents(toCents(saldoBruto)),
          retornoPct,
          retornoInferido
        };

        entries.push(entryObj);
        lastEntry = entryObj;
        continue;
      }

      // Continuation of long asset name on the line before or after the value line
      if (!line.includes('R$') && !line.includes('%') && /[a-zA-ZÀ-ÿ]{3,}/.test(line) && line.length <= 80) {
        const nextLine = lines[i + 1] || '';
        if (assetLineRe.test(nextLine) && !assetLineRe.exec(nextLine)[1].trim()) {
          pendingName = pendingName ? `${pendingName} ${sanitizePdfText(line)}` : sanitizePdfText(line);
        } else if (lastEntry && !mapXpStrategy(line)) {
          lastEntry.fundo = `${lastEntry.fundo} ${sanitizePdfText(line)}`.trim();
          const reinferred = inferirClassificacaoAtivo({
            fundo: lastEntry.fundo,
            classeRaw: currentClasse,
            sectionClass: currentClasse
          });
          lastEntry.tipoAtivo = reinferred.tipoAtivo;
          lastEntry.tributacao = reinferred.tributacao;
        } else {
          pendingName = pendingName ? `${pendingName} ${sanitizePdfText(line)}` : sanitizePdfText(line);
        }
      } else {
        pendingName = '';
      }
    }
  }

  let grossUpAdjustedCount = 0;
  if (hasGrossUp) {
    for (const e of entries) {
      if (e.tributacao === 'Isento' && !e.retornoInferido && e.retornoPct > 0) {
        e.retornoPct = Number((e.retornoPct * 0.85).toFixed(4));
        grossUpAdjustedCount += 1;
      }
    }
  }
  if (grossUpAdjustedCount > 0) {
    warnings.push(
      `XP (XPerformance): ${grossUpAdjustedCount} ativo(s) isento(s) tiveram o gross-up de 15% revertido para evitar duplo gross-up.`
    );
  }

  const subtotalCents = sumCents(entries);
  const checksum = buildChecksumStatus(subtotalCents, expectedTotal);
  if (checksum.matched === false) {
    warnings.push(
      `Soma extraída (R$ ${checksum.extractedTotal.toFixed(2)}) difere do Patrimônio Total Bruto (R$ ${checksum.expectedTotal.toFixed(2)}).`
    );
  }

  return {
    bankType: 'xp',
    bankLabel: 'XP (XPerformance)',
    instituicao,
    clientName: null,
    refDate: parsedRefDate?.formatted || null,
    refMonth: parsedRefDate?.month || null,
    refYear: parsedRefDate?.year || null,
    benchmarks: { cdiPct, ipcaPct },
    entries,
    subtotal: fromCents(subtotalCents),
    subtotalCents,
    checksum,
    warnings
  };
}

// ============================================================================
// 3. SANTANDER — Book de Investimentos
// ============================================================================

export function parseSantanderBookPdf(pagesInput, { instituicao = 'Santander' } = {}) {
  const pages = normalizePagesInput(pagesInput);
  const fullText = pages.map((p) => p.lines.join('\n')).join('\n');
  const warnings = [];

  const clientMatch = /CLIENTE:\s*\n?\s*([A-ZÀ-Ÿ ]{4,80})/i.exec(fullText);
  const clientName = clientMatch ? sanitizePdfText(clientMatch[1]) : null;

  const genDateMatch = /Gerado em:?\s*(\d{2}\/\d{2}\/\d{4})/i.exec(fullText);
  const generatedDate = genDateMatch ? parseDateBR(genDateMatch[1]) : null;

  const refMyMatch = /(?:Data de refer[êe]ncia|Refer[êe]ncia):\s*\n?\s*(\d{2}\/\d{2,4})/i.exec(fullText);
  const refMy = refMyMatch ? parseMonthYearBR(refMyMatch[1]) : null;
  const refMonth = refMy?.month || generatedDate?.month || null;
  const refYear = refMy?.year || generatedDate?.year || null;

  // Expected totals
  let positionTotal = null;
  const patMatch = /Patrim[ôo]nio\s*(?:\n|\s)+R\$\s*(\d{1,3}(?:\.\d{3})*,\d{2})/i.exec(fullText);
  if (patMatch) positionTotal = parseLocaleFinancialNumber(patMatch[1]);

  let closingTotal = null;
  const closeMatch = /Saldo Bruto em \d{2}\/\d{4}\s+R\$\s*(\d{1,3}(?:\.\d{3})*,\d{2})/i.exec(fullText);
  if (closeMatch) closingTotal = parseLocaleFinancialNumber(closeMatch[1]);

  // Benchmarks (Pág. 5 — BENCHMARKING)
  let cdiPct = null;
  let ipcaPct = null;
  for (const page of pages) {
    const pKey = normalizeTextKey(page.lines.join('\n'));
    if (!pKey.includes('benchmarking')) continue;
    let refColIdx = -1;
    const targetCol =
      refMonth && refYear
        ? `${String(refMonth).padStart(2, '0')}/${String(refYear).slice(-2)}`
        : null;
    for (const line of page.lines) {
      const lKey = normalizeTextKey(line);
      if (lKey.startsWith('indices')) {
        const cols = line.match(/\d{2}\/\d{2}/g) || [];
        if (targetCol) {
          refColIdx = cols.indexOf(targetCol);
        }
        if (refColIdx === -1 && cols.length > 0) {
          refColIdx = cols.length - 1;
        }
      }
      const pcts = [...line.matchAll(/(-?\d{1,2},\d{2})%/g)].map((m) => parseLocaleFinancialNumber(m[1]));
      if (lKey.startsWith('cdi ') && pcts.length > 0) {
        cdiPct = refColIdx >= 0 && refColIdx < pcts.length ? pcts[refColIdx] : pcts[Math.max(0, pcts.length - 3)];
      } else if (lKey.startsWith('ipca ') && pcts.length > 0) {
        ipcaPct = refColIdx >= 0 && refColIdx < pcts.length ? pcts[refColIdx] : pcts[Math.max(0, pcts.length - 3)];
      }
    }
  }

  // Pass A: "Rentabilidade por Classe de Ativos" (closed month-end balances + monthly return %)
  const passAItems = [];
  let zeroedCount = 0;

  const rentRowRe = /^(.*?)\s*R\$\s*(\d{1,3}(?:\.\d{3})*,\d{2})\s+(-?\d{1,3},\d{2}%|-)\s+(-?\d{1,3},\d{2}%|-)\s+(-?\d{1,3},\d{2}%|-)\s+(\d{2}\/\d{2}\/\d{4}|-)\s*$/;
  const isRentNoise = (lKey) =>
    lKey.startsWith('book de investimentos') ||
    lKey.startsWith('gerado em') ||
    lKey.startsWith('saldo bruto') ||
    lKey.startsWith('rentabilidade') ||
    lKey.startsWith('ultimos 12') ||
    lKey.startsWith('meses') ||
    lKey.startsWith('mes') ||
    lKey.startsWith('desde o inicio') ||
    lKey.startsWith('data de inicio') ||
    /^\d{1,2},\d{2}%\s/.test(lKey) ||
    /^\d{1,2},\d{2}%$/.test(lKey);

  for (const page of pages) {
    const pKey = normalizeTextKey(page.lines.join('\n'));
    if (!pKey.includes('rentabilidade por classe de ativos') || pKey.includes('benchmarking')) continue;

    const lines = page.lines.map((l) => l.replace(/\t+/g, ' ').replace(/\s+/g, ' ').trim());
    let pendingName = '';

    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i];
      const lKey = normalizeTextKey(line);
      if (!line || isRentNoise(lKey)) {
        pendingName = '';
        continue;
      }

      const m = rentRowRe.exec(line);
      if (m) {
        let name = sanitizePdfText(m[1]);
        if (pendingName) {
          // Join wrapped names like "DEBÊNTURES - NEOE16 - IPCA - 7,32% - 1" + "5/06/2029"
          const joiner = /[0-9A-Za-zÀ-ÿ]$/.test(pendingName) && /^[0-9a-z]/.test(name) ? '' : ' ';
          name = `${pendingName}${joiner}${name}`.trim();
          pendingName = '';
        }

        const valor = parseLocaleFinancialNumber(m[2]);
        const rentMesRaw = m[3];
        const dataInicio = m[6] !== '-' ? m[6] : '';

        // Skip section total rows (no name, "-" for all returns)
        if (!name || (rentMesRaw === '-' && m[4] === '-' && m[5] === '-')) {
          continue;
        }
        if (!Number.isFinite(valor) || valor <= 0) {
          zeroedCount += 1;
          continue;
        }

        const retornoPct = rentMesRaw !== '-' ? parseLocaleFinancialNumber(rentMesRaw) : 0;
        const retornoInferido = rentMesRaw === '-';

        // Extract maturity date if present at end of name (e.g. "CDB DI SANTANDER - CDI - 13/08/2029")
        const fixedName = name.replace(/(\d)\s+(\d\/\d{2}\/\d{4})/, '$1$2').replace(/(\d{2}\/\d)\s+(\d\/\d{4})/, '$1$2');
        const vencMatch = /(\d{2}\/\d{2}\/\d{4})\s*$/.exec(fixedName);
        const vencimento = vencMatch ? vencMatch[1] : '';

        passAItems.push({
          fundo: fixedName,
          valor,
          retornoPct,
          retornoInferido,
          vencimento,
          dataInicio,
          matched: false
        });
        continue;
      }

      // Skip standalone class labels from donut chart ("DI", "CRÉDITO PRIVADO", "PREV E", "ALTERNATIVOS")
      if (['di', 'credito privado', 'prev e', 'alternativos', 'prev e alternativos'].includes(lKey)) {
        pendingName = '';
        continue;
      }

      // Wrapped name prefix before the row with R$
      if (!line.includes('R$') && /[a-zA-ZÀ-ÿ]{2,}/.test(line) && line.length <= 70) {
        pendingName = pendingName ? `${pendingName} ${sanitizePdfText(line)}` : sanitizePdfText(line);
      } else {
        pendingName = '';
      }
    }
  }

  // Pass B: "Posição Detalhada de Produtos" (all active products as of generation date + Regime IR + Vencimento)
  const passBItems = [];
  let currentProdSection = '';
  const PROD_SECTIONS = new Set(['previdencia', 'fundos', 'cdb', 'lci', 'lca', 'credito privado', 'tesouro', 'acoes', 'fii', 'renda variavel']);

  for (const page of pages) {
    const pKey = normalizeTextKey(page.lines.join('\n'));
    if (!pKey.includes('posicao detalhada de produtos')) continue;

    const lines = page.lines.map((l) => l.replace(/\t+/g, ' ').replace(/\s+/g, ' ').trim());
    let block = null;

    const flushBlock = () => {
      if (block && block.valor > 0) {
        passBItems.push(block);
      }
      block = null;
    };

    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i];
      const lKey = normalizeTextKey(line);
      if (!line || lKey.startsWith('book de investimentos') || lKey.startsWith('gerado em')) continue;

      if (PROD_SECTIONS.has(lKey)) {
        flushBlock();
        currentProdSection = lKey;
        continue;
      }

      if (lKey === 'produto' || lKey.startsWith('produto ')) {
        flushBlock();
        block = {
          section: currentProdSection,
          fundo: '',
          dataContratacao: '',
          vencimento: '',
          valor: 0,
          regimeIrPrevidencia: null,
          taxaContratada: '',
          emissor: '',
          matched: false
        };
        continue;
      }

      if (!block) continue;

      // Capture Regime Tributação
      if (/\bREGRESSIVA\b/i.test(line)) block.regimeIrPrevidencia = 'Regressivo';
      if (/\bPROGRESSIVA\b/i.test(line)) block.regimeIrPrevidencia = 'Progressivo';

      // Capture main value line: [Name] DD/MM/YYYY R$ <Bruto> R$ <Resgate> ...
      const valLineMatch = /^(.*?)\s*(\d{2}\/\d{2}\/\d{4})\s+R\$\s*(\d{1,3}(?:\.\d{3})*,\d{2})\s+R\$\s*(\d{1,3}(?:\.\d{3})*,\d{2})(.*)$/.exec(line);
      if (valLineMatch && block.valor === 0) {
        const inlineName = sanitizePdfText(valLineMatch[1]);
        if (inlineName) {
          block.fundo = block.fundo ? `${block.fundo} ${inlineName}` : inlineName;
        }
        block.dataContratacao = valLineMatch[2];
        block.valor = parseLocaleFinancialNumber(valLineMatch[3]);
        const tail = valLineMatch[5] || '';
        const taxaMatch = /(IPCA\s*\+\s*[\d,]+%|PRE\s*\+\s*[\d,]+%|[\d,]+%\s*do\s*CDI)/i.exec(tail);
        if (taxaMatch) block.taxaContratada = taxaMatch[1];

        // Look ahead 1 line for wrapped product name tail (e.g. "SANTANDER PREV AD" + "\nVANCED DI TÍTULOS P")
        const nxt = lines[i + 1] || '';
        const nxtKey = normalizeTextKey(nxt);
        if (
          nxt &&
          !nxt.includes('R$') &&
          !/^\d{2}\/\d{2}\/\d{4}/.test(nxt) &&
          !nxtKey.startsWith('dia de') &&
          !nxtKey.startsWith('data ') &&
          !nxtKey.startsWith('contribuicao') &&
          !nxtKey.startsWith('valor ') &&
          !nxtKey.startsWith('quantidade') &&
          !nxtKey.startsWith('emissor') &&
          !PROD_SECTIONS.has(nxtKey) &&
          nxtKey !== 'produto' &&
          /^[A-ZÀ-Ÿ0-9\s\-/.]{1,30}$/.test(nxt)
        ) {
          const cleanNxt = sanitizePdfText(nxt);
          const joiner = /[A-ZÀ-Ÿ]$/.test(block.fundo) && /^[A-ZÀ-Ÿ]/.test(cleanNxt) ? '' : ' ';
          block.fundo = `${block.fundo}${joiner}${cleanNxt}`.trim();
          i += 1;
        }
        continue;
      }

      // Capture maturity date (appears under "Data de Vencimento")
      if (!block.vencimento && /^\d{2}\/\d{2}\/\d{4}\b/.test(line)) {
        const dt = /^(\d{2}\/\d{2}\/\d{4})/.exec(line)[1];
        // Ignore Data da Cota in Fundos (which is 08/12/2026)
        if (block.section !== 'fundos') {
          block.vencimento = dt;
          // In CRÉDITO PRIVADO, Emissor may sit on the same line after quantity: "15/06/2029 83 NEOENERGIA"
          const restEmissor = line.slice(dt.length).replace(/^\s*\d+\s*/, '').trim();
          if (restEmissor && /[A-Z]{3,}/.test(restEmissor)) {
            block.emissor = restEmissor;
          }
        }
        continue;
      }

      // Capture wrapped product name before value line
      const isFieldHeader =
        lKey.startsWith('data de') ||
        lKey.startsWith('data fim') ||
        lKey.startsWith('data da cota') ||
        lKey.startsWith('saldo bruto') ||
        lKey.startsWith('valor ') ||
        lKey.startsWith('regime ') ||
        lKey.startsWith('prazo') ||
        lKey.startsWith('rentabilidade') ||
        lKey.startsWith('quantidade') ||
        lKey.startsWith('dia de') ||
        lKey.startsWith('contribuicao') ||
        lKey.startsWith('vencimento') ||
        lKey.startsWith('contratacao') ||
        lKey.startsWith('resgate') ||
        lKey.startsWith('carencia') ||
        lKey.startsWith('emissor') ||
        lKey === 'ativos' ||
        lKey === '-' ||
        lKey === '- -';

      if (!isFieldHeader && block.valor === 0 && !line.includes('R$')) {
        const cleaned = sanitizePdfText(line);
        if (cleaned) {
          const joiner = block.fundo && /[A-Z]$/.test(block.fundo) && /^[A-Z]/.test(cleaned) && cleaned.length <= 12 ? '' : ' ';
          block.fundo = block.fundo ? `${block.fundo}${joiner}${cleaned}` : cleaned;
        }
      } else if (
        !isFieldHeader &&
        block.section === 'credito privado' &&
        block.valor > 0 &&
        !line.includes('R$') &&
        /^[A-ZÀ-Ÿ\s]+$/.test(line)
      ) {
        block.emissor = block.emissor ? `${block.emissor} ${sanitizePdfText(line)}` : sanitizePdfText(line);
      }
    }
    flushBlock();
  }

  // Reconcile Pass A (month-end + return %) with Pass B (full product list + metadata)
  const entries = [];
  const hasGrossUpNote = /simulados como se a al[íi]quota de 15%/i.test(fullText);

  for (const a of passAItems) {
    let bestB = null;

    // 1. Match by maturity date + product type (CDB, LCI, LCA, CRA, DEBÊNTURES)
    const aKey = normalizeTextKey(a.fundo);
    const aIsPrev = /\bprev\b/.test(aKey);
    const aIsBankBond = /\b(cdb|lci|lca|cra|cri|debenture)\b/.test(aKey);

    if (a.vencimento) {
      bestB = passBItems.find(
        (b) => !b.matched && b.section !== 'previdencia' && b.vencimento === a.vencimento
      );
    }

    // 2. Match Previdência strictly with Previdência, and Fundos strictly with Fundos
    if (!bestB && aIsPrev) {
      const candidates = passBItems.filter((b) => !b.matched && b.section === 'previdencia');
      if (candidates.length > 0) {
        candidates.sort((x, y) => Math.abs(x.valor - a.valor) - Math.abs(y.valor - a.valor));
        bestB = candidates[0];
      }
    } else if (!bestB && !aIsBankBond) {
      const candidates = passBItems.filter((b) => {
        if (b.matched || b.section === 'previdencia') return false;
        const bKey = normalizeTextKey(b.fundo);
        if (!bKey || bKey.length < 5) return false;
        const cleanA = aKey.replace(/\bsantander\b/g, '').trim();
        const cleanB = bKey.replace(/\bsantander\b/g, '').trim();
        return (
          cleanA.length >= 5 &&
          cleanB.length >= 5 &&
          (cleanB.includes(cleanA.slice(0, 10)) || cleanA.includes(cleanB.slice(0, 10)))
        );
      });
      if (candidates.length > 0) {
        candidates.sort((x, y) => Math.abs(x.valor - a.valor) - Math.abs(y.valor - a.valor));
        bestB = candidates[0];
      }
    }

    if (bestB) {
      bestB.matched = true;
      a.matched = true;
    }

    const inferred = inferirClassificacaoAtivo({
      fundo: a.fundo,
      taxaRaw: bestB?.taxaContratada || '',
      tipoAtivoRaw: bestB?.section === 'previdencia' ? 'Previdência' : bestB?.section === 'fundos' ? 'Fundos' : ''
    });

    // Fix "PRE - 13,20%" -> Pré-Fixado
    if (/\bpre\b/i.test(a.fundo) || /\bpre\b/i.test(bestB?.taxaContratada || '')) {
      inferred.classe = 'Pré-Fixado';
    }
    // Debênture incentivada / CRA / LCI / LCA
    if (/\b(lci|lca|cri|cra|deb[êe]nture)/i.test(a.fundo)) {
      inferred.tipoAtivo = 'Renda Fixa (Emissão Bancária, Crédito Privado, TPF)';
      if (/\b(lci|lca|cri|cra)\b/i.test(a.fundo)) inferred.tributacao = 'Isento';
    }

    let retornoPct = a.retornoPct;
    if (hasGrossUpNote && inferred.tributacao === 'Isento' && !a.retornoInferido && retornoPct > 0) {
      retornoPct = Number((retornoPct * 0.85).toFixed(4));
    }

    entries.push({
      instituicao,
      fundo: a.fundo,
      classe: inferred.classe,
      tipoAtivo: inferred.tipoAtivo,
      tributacao: inferred.tributacao,
      regimeIrPrevidencia: bestB?.regimeIrPrevidencia || null,
      liquidez: a.vencimento ? `Venc. ${a.vencimento}` : '',
      movimentacaoLiquida: 0,
      valor: fromCents(toCents(a.valor)),
      retornoPct,
      retornoInferido: a.retornoInferido
    });
  }

  // Add unmatched Pass B products (e.g., newly contracted Previdência plans absent from Pass A)
  const unmatchedB = passBItems.filter((b) => !b.matched && b.valor > 0);
  let unmatchedCents = 0;
  for (const b of unmatchedB) {
    const label = [
      b.fundo || b.section.toUpperCase(),
      b.regimeIrPrevidencia ? `(${b.regimeIrPrevidencia})` : '',
      b.dataContratacao ? `[Contr. ${b.dataContratacao}]` : ''
    ]
      .filter(Boolean)
      .join(' ');

    const inferred = inferirClassificacaoAtivo({
      fundo: label,
      taxaRaw: b.taxaContratada,
      tipoAtivoRaw: b.section === 'previdencia' ? 'Previdência' : b.section === 'fundos' ? 'Fundos' : ''
    });

    const c = toCents(b.valor);
    unmatchedCents += c;
    entries.push({
      instituicao,
      fundo: label,
      classe: inferred.classe,
      tipoAtivo: inferred.tipoAtivo,
      tributacao: b.section === 'previdencia' ? 'VGBL' : inferred.tributacao,
      regimeIrPrevidencia: b.regimeIrPrevidencia || null,
      liquidez: b.vencimento ? `Venc. ${b.vencimento}` : '',
      movimentacaoLiquida: 0,
      valor: fromCents(c),
      retornoPct: 0,
      retornoInferido: true
    });
  }

  if (unmatchedB.length > 0) {
    warnings.push(
      `Santander: ${unmatchedB.length} produto(s) da Posição Detalhada (R$ ${fromCents(unmatchedCents).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}) não constam na tabela de Rentabilidade de ${refMonth}/${refYear} e foram adicionados com retorno 0,00% para revisão.`
    );
  }
  if (closingTotal && positionTotal && Math.abs(positionTotal - closingTotal) > 100) {
    warnings.push(
      `Santander: Relatório gerado em ${generatedDate?.formatted || 'data posterior'} (Patrimônio R$ ${positionTotal.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}) vs. fechamento de ${refMonth}/${refYear} na tabela de rentabilidade (R$ ${closingTotal.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}).`
    );
  }
  if (zeroedCount > 0) {
    warnings.push(`Santander: ${zeroedCount} ativo(s) com saldo R$ 0,00 (resgatados no mês) foram ignorados.`);
  }

  const subtotalCents = sumCents(entries);
  const checksum = buildChecksumStatus(subtotalCents, unmatchedB.length > 0 ? null : closingTotal);

  return {
    bankType: 'santander_book',
    bankLabel: 'Santander (Book de Investimentos)',
    instituicao,
    clientName,
    refDate: refMonth && refYear ? `${String(refMonth).padStart(2, '0')}/${refYear}` : generatedDate?.formatted || null,
    refMonth,
    refYear,
    benchmarks: { cdiPct, ipcaPct },
    entries,
    subtotal: fromCents(subtotalCents),
    subtotalCents,
    checksum,
    warnings
  };
}

// ============================================================================
// 4. SANTANDER CORRETORA (ex-Toro)
// ============================================================================

export function parseSantanderCorretoraPdf(pagesInput, { instituicao = 'Santander Corretora' } = {}) {
  const pages = normalizePagesInput(pagesInput);
  const fullText = pages.map((p) => p.lines.join('\n')).join('\n');
  const warnings = [];

  // Periodo de análise: DD/MM/YYYY a DD/MM/YYYY
  const periodMatch = /Per[íi]odo de an[áa]lise:?\s*\n?\s*\d{2}\/\d{2}\/\d{4}\s*a\s*(\d{2}\/\d{2}\/\d{4})/i.exec(fullText);
  const endDate = periodMatch ? parseDateBR(periodMatch[1]) : null;

  // If generated mid-month (e.g. 08/12/2026), closed reference month is previous month (11/2026)
  let refMonth = endDate?.month || null;
  let refYear = endDate?.year || null;
  let isMidMonth = false;
  if (endDate && endDate.day < 28) {
    isMidMonth = true;
    refMonth = endDate.month === 1 ? 12 : endDate.month - 1;
    refYear = endDate.month === 1 ? endDate.year - 1 : endDate.year;
    warnings.push(
      `Santander Corretora: PDF gerado com data-base parcial (${endDate.formatted}). Usando rentabilidade do último mês fechado (${String(refMonth).padStart(2, '0')}/${refYear}); se possível, gere o relatório fechado em 30/${String(refMonth).padStart(2, '0')}.`
    );
  }

  let expectedTotal = null;
  let disponivelCaixa = 0;
  const patMatch = /Patrim[ôo]nio total\s*(?:\n|\s)+R\$\s*(\d{1,3}(?:\.\d{3})*,\d{2})/i.exec(fullText);
  if (patMatch) expectedTotal = parseLocaleFinancialNumber(patMatch[1]);
  const dispMatch = /Dispon[íi]vel para investir\s*(?:\n|\s)+R\$\s*(\d{1,3}(?:\.\d{3})*,\d{2})/i.exec(fullText);
  if (dispMatch) disponivelCaixa = parseLocaleFinancialNumber(dispMatch[1]);

  // Extrai retorno mensal da carteira e CDI da seção Rentabilidade vs CDI (Pág. 8)
  let closedMonthPortfolioRet = null;
  let cdiPct = null;
  for (const page of pages) {
    const pKey = normalizeTextKey(page.lines.join('\n'));
    if (!pKey.includes('rentabilidade vs cdi')) continue;
    let activeYear = null;
    for (const line of page.lines) {
      const yMatch = /^(20\d{2})$/.exec(line.trim());
      if (yMatch) {
        activeYear = Number(yMatch[1]);
        continue;
      }
      if (activeYear === refYear && refMonth) {
        const lKey = normalizeTextKey(line);
        const pcts = [...line.matchAll(/(-?\d{1,3},\d{2})%/g)].map((m) => parseLocaleFinancialNumber(m[1]));
        if (lKey.startsWith('carteira ') && pcts.length >= refMonth) {
          closedMonthPortfolioRet = pcts[refMonth - 1];
        } else if (lKey.startsWith('cdi ') && pcts.length >= refMonth) {
          cdiPct = pcts[refMonth - 1];
        }
      }
    }
  }

  // Extrai ativos da seção Composição de produtos da sua carteira (Pág. 9)
  const entries = [];
  let currentClasse = 'Pós fixado';

  const prodLineRe = /^(.+?)\s+(-?\d{1,3},\d{2}%|-)\s+(-?\d{1,3},\d{2}%|-)\s+(\d{1,3},\d{2})%\s+R\$\s*(\d{1,3}(?:\.\d{3})*,\d{2})$/;

  for (const page of pages) {
    const pKey = normalizeTextKey(page.lines.join('\n'));
    if (!pKey.includes('composicao de produtos da sua carteira')) continue;

    for (const rawLine of page.lines) {
      const line = rawLine.replace(/\t+/g, ' ').replace(/\s+/g, ' ').trim();
      const lKey = normalizeTextKey(line);
      if (!line || lKey.startsWith('saldo investido') || lKey.startsWith('ativo ')) continue;

      // Section header like "Inflação 100,00%"
      const secHeader = /^([A-Za-zÀ-ÿ\s\-]+?)\s+\d{1,3},\d{2}%$/.exec(line);
      if (secHeader) {
        const inferredSec = inferirClassificacaoAtivo({ classeRaw: secHeader[1].trim() });
        currentClasse = inferredSec.classe;
        continue;
      }

      const m = prodLineRe.exec(line);
      if (m) {
        const fundo = sanitizePdfText(m[1]);
        const valor = parseLocaleFinancialNumber(m[5]);
        if (!fundo || !Number.isFinite(valor) || valor <= 0) continue;

        const inferred = inferirClassificacaoAtivo({
          fundo,
          classeRaw: currentClasse,
          sectionClass: currentClasse
        });

        entries.push({
          instituicao,
          fundo,
          classe: inferred.classe,
          tipoAtivo: inferred.tipoAtivo,
          tributacao: inferred.tributacao,
          regimeIrPrevidencia: null,
          liquidez: /\b(20\d{2})\b/.test(fundo) ? `Venc. ${/\b(20\d{2})\b/.exec(fundo)[1]}` : '',
          movimentacaoLiquida: 0,
          valor: fromCents(toCents(valor)),
          retornoPct: 0,
          retornoInferido: true
        });
      }
    }
  }

  // Assign closed-month portfolio return if there is a single invested asset
  if (entries.length === 1 && Number.isFinite(closedMonthPortfolioRet)) {
    entries[0].retornoPct = closedMonthPortfolioRet;
    entries[0].retornoInferido = false;
  } else if (entries.length > 1) {
    warnings.push(
      'Santander Corretora: o PDF não traz rentabilidade mensal individual por ativo. Revise os retornos mensais na prévia.'
    );
  }

  // Add "Disponível para investir" as Caixa if > 0
  if (Number.isFinite(disponivelCaixa) && disponivelCaixa > 0) {
    entries.push({
      instituicao,
      fundo: 'Saldo Disponível em Conta (Caixa)',
      classe: 'Caixa',
      tipoAtivo: 'Renda Fixa (Emissão Bancária, Crédito Privado, TPF)',
      tributacao: 'Tributado',
      regimeIrPrevidencia: null,
      liquidez: 'D+0',
      movimentacaoLiquida: 0,
      valor: fromCents(toCents(disponivelCaixa)),
      retornoPct: 0,
      retornoInferido: false
    });
  }

  const subtotalCents = sumCents(entries);
  const checksum = buildChecksumStatus(subtotalCents, expectedTotal);
  if (checksum.matched === false) {
    warnings.push(
      `Soma extraída (R$ ${checksum.extractedTotal.toFixed(2)}) difere do Patrimônio Total (R$ ${checksum.expectedTotal.toFixed(2)}).`
    );
  }

  return {
    bankType: 'santander_corretora',
    bankLabel: 'Santander Corretora (Toro)',
    instituicao,
    clientName: null,
    refDate: endDate?.formatted || null,
    refMonth,
    refYear,
    isMidMonth,
    benchmarks: { cdiPct, ipcaPct: null },
    entries,
    subtotal: fromCents(subtotalCents),
    subtotalCents,
    checksum,
    warnings
  };
}

// ============================================================================
// 5. BTG PACTUAL — Extrato da Conta Investimento (incl. Pace Capital etc.)
// ============================================================================

export function parseBtgPdf(pagesInput, { instituicao = 'BTG' } = {}) {
  const pages = normalizePagesInput(pagesInput);
  const fullText = pages.map((p) => p.lines.join('\n')).join('\n');
  const warnings = [];

  // Period: "Período de 01/11/26 a 30/11/26"
  const periodMatch = /Per[íi]odo de\s+\d{2}\/\d{2}\/\d{2,4}\s+a\s+(\d{2}\/\d{2}\/\d{2,4})/i.exec(fullText);
  const endDate = periodMatch ? parseDateBR(periodMatch[1]) : null;

  // Client name on cover page (all-caps line before "Conta investimento <num>")
  let clientName = null;
  if (pages[0]) {
    const idxConta = pages[0].lines.findIndex((l) => /^conta investimento\b/i.test(l.trim()));
    if (idxConta > 0) {
      const candidate = sanitizePdfText(pages[0].lines[idxConta - 1]);
      if (candidate.length >= 5 && !/informa[çc][õo]es|investimentos/i.test(candidate)) {
        clientName = candidate;
      }
    }
  }

  // Expected total from Sumário (page 3): "Total <BrutoPrev> <LiqPrev> <BrutoCurr> <LiqCurr>"
  let expectedTotal = null;
  for (const page of pages) {
    const pKey = normalizeTextKey(page.lines.join('\n'));
    if (!pKey.includes('sumario - distribuicao')) continue;
    for (const line of page.lines) {
      if (/^Total\s+/i.test(line)) {
        const vals = [...line.matchAll(/(\d{1,3}(?:\.\d{3})*,\d{2})/g)].map((m) => parseLocaleFinancialNumber(m[1]));
        if (vals.length >= 3) {
          expectedTotal = vals[2]; // Saldo Bruto R$ <endDate>
        } else if (vals.length >= 1) {
          expectedTotal = vals[0];
        }
      }
    }
  }

  // Track sections across pages strictly (avoid Detalhamento / Movimentação / Consolidada / Alíquota!)
  const entries = [];
  const fundRentMap = new Map(); // normalized fund name -> monthly return %
  const prevPlansMap = new Map(); // cert number -> { produto, regime }
  const prevRentMap = new Map(); // normalized fund name -> monthly return %
  let cdiPct = null;

  // Pre-scan Rentabilidade tables (Fundos + Previdência) and Plano headers (Previdência)
  let scanSection = '';
  for (const page of pages) {
    const lines = page.lines.map((l) => l.replace(/\t+/g, ' ').replace(/\s+/g, ' ').trim());
    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i];
      const lKey = normalizeTextKey(line);

      if (lKey.startsWith('fundo de investimento - rentabilidade')) {
        scanSection = 'fund_rent';
        continue;
      }
      if (lKey.startsWith('previdencia individual - rentabilidade')) {
        scanSection = 'prev_rent';
        continue;
      }
      if (lKey.startsWith('previdencia individual - plano -')) {
        scanSection = 'prev_plan';
        continue;
      }
      if (
        lKey.startsWith('renda fixa -') ||
        lKey.startsWith('fundo de investimento -') ||
        lKey.startsWith('previdencia individual -') ||
        lKey.startsWith('renda variavel -') ||
        lKey.startsWith('conta corrente -') ||
        lKey.startsWith('valores em transito')
      ) {
        scanSection = '';
        continue;
      }

      if (scanSection === 'fund_rent' || scanSection === 'prev_rent') {
        // Example: "BTG Apolo II FICFIDC RL CDI 1,24 0,97 14,94 12,78 16,61 14,15"
        const rm = /^(.+?)\s+(CDI|IPCA|IBOV|IMA-?B|SELIC|IRF-?M|-)\s+(-?\d{1,3},\d{2})\s+(-?\d{1,3},\d{2})/.exec(line);
        if (rm) {
          const fKey = normalizeTextKey(sanitizePdfText(rm[1]));
          const fundoMes = parseLocaleFinancialNumber(rm[3]);
          const benchMes = parseLocaleFinancialNumber(rm[4]);
          if (scanSection === 'fund_rent') fundRentMap.set(fKey, fundoMes);
          else prevRentMap.set(fKey, fundoMes);
          if (rm[2].toUpperCase() === 'CDI' && cdiPct === null && Number.isFinite(benchMes)) {
            cdiPct = benchMes;
          }
        }
      } else if (scanSection === 'prev_plan') {
        // Example: "352101 VGBL 15414.900506/2018-63 22/12/25 Renda Mensal Vitalícia PROGRESSIVO"
        const pm = /^(\d{4,10})\s+(VGBL|PGBL)\b.*\b(PROGRESSIVO|REGRESSIVO)\b/i.exec(line);
        if (pm) {
          prevPlansMap.set(pm[1], {
            produto: pm[2].toUpperCase(),
            regime: pm[3].toUpperCase() === 'REGRESSIVO' ? 'Regressivo' : 'Progressivo'
          });
        }
      }
    }
  }

  // Main pass: strictly extract ONLY Position tables
  let activeSection = '';
  let rfSubType = '';
  let currentFundName = '';
  let currentPrevCert = '';
  let rfPendingPrefix = '';
  let rfMissingReturnCount = 0;
  let rvMissingReturnCount = 0;
  let transitTotalCents = 0;

  for (const page of pages) {
    const pKey = normalizeTextKey(page.lines.join('\n'));
    if (pKey.includes('disclaimers') || pKey.includes('perfil de risco') || pKey.includes('fale conosco')) {
      activeSection = '';
      continue;
    }

    const lines = page.lines.map((l) => l.replace(/\t+/g, ' ').replace(/\s+/g, ' ').trim());

    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i];
      const lKey = normalizeTextKey(line);
      if (!line || lKey === 'extrato da conta investimento' || lKey.startsWith('periodo de ')) continue;

      // Detect section transitions
      if (lKey.startsWith('fundo de investimento - posicao')) {
        activeSection = 'fund_pos';
        currentFundName = '';
        continue;
      }
      if (lKey.startsWith('renda fixa - posicao -')) {
        activeSection = 'rf_pos';
        rfSubType = sanitizePdfText(line.replace(/^Renda fixa\s*-\s*Posi[çc][ãa]o\s*-\s*/i, ''));
        rfPendingPrefix = '';
        continue;
      }
      if (lKey.startsWith('previdencia individual - posicao -')) {
        activeSection = 'prev_pos';
        const certM = /(\d{4,10})\/(VGBL|PGBL)/i.exec(line);
        currentPrevCert = certM ? certM[1] : '';
        continue;
      }
      if (lKey.startsWith('renda variavel - posicao')) {
        activeSection = 'rv_pos';
        continue;
      }
      if (lKey.startsWith('valores em transito')) {
        activeSection = 'transit';
        continue;
      }
      if (
        lKey.startsWith('fundo de investimento -') ||
        lKey.startsWith('renda fixa -') ||
        lKey.startsWith('previdencia individual -') ||
        lKey.startsWith('renda variavel -') ||
        lKey.startsWith('conta corrente -')
      ) {
        // Explicitly disable extraction on Detalhamento, Movimentação, Consolidada, Alíquota, Carência
        activeSection = '';
        rfPendingPrefix = '';
        continue;
      }

      // 1) Fundos de Investimento - Posição
      if (activeSection === 'fund_pos') {
        if (lKey.startsWith('total em fundos') || lKey.startsWith('data referencia')) continue;
        const cnpjIdx = line.search(/\s*-\s*Classe\s+CNPJ/i);
        if (cnpjIdx > 0) {
          currentFundName = sanitizePdfText(line.slice(0, cnpjIdx));
          continue;
        }
        const fm = /^\d{2}\/\d{2}\/\d{2,4}\s+[\d.,-]+\s+[\d.,]+\s+[\d.,]+\s+(\d{1,3}(?:\.\d{3})*,\d{2})\s+/.exec(line);
        if (fm && currentFundName) {
          const valor = parseLocaleFinancialNumber(fm[1]);
          const fKey = normalizeTextKey(currentFundName);
          const ret = fundRentMap.has(fKey) ? fundRentMap.get(fKey) : null;
          const inferred = inferirClassificacaoAtivo({ fundo: currentFundName, tipoAtivoRaw: 'Fundos' });

          entries.push({
            instituicao,
            fundo: currentFundName,
            classe: inferred.classe,
            tipoAtivo: 'Fundos',
            tributacao: inferred.tributacao,
            regimeIrPrevidencia: null,
            liquidez: '',
            movimentacaoLiquida: 0,
            valor: fromCents(toCents(valor)),
            retornoPct: ret !== null ? ret : 0,
            retornoInferido: ret === null
          });
          currentFundName = '';
        }
        continue;
      }

      // 2) Renda Fixa - Posição - <Subtipo>
      if (activeSection === 'rf_pos') {
        if (
          lKey.startsWith('emissor ') ||
          lKey.startsWith('dias de carencia') ||
          lKey.startsWith('data inicial') ||
          lKey.startsWith('taxa media') ||
          lKey.startsWith('saldo bruto') ||
          lKey.startsWith('saldo liquido') ||
          lKey.startsWith('liquidez') ||
          lKey === 'r$' ||
          /^\d$/.test(lKey)
        ) {
          rfPendingPrefix = '';
          continue;
        }

        // Skip subtotal line at bottom of table (starts directly with a number, no dates)
        if (/^\d{1,3}(?:\.\d{3})*,\d{2}\s/.test(line) && !/\d{2}\/\d{2}\/\d{2}/.test(line)) {
          rfPendingPrefix = '';
          continue;
        }

        // RF row contains Emissão (DD/MM/YY) + Vencimento (DD/MM/YY) + Taxa + Quantidade + Preço (6 dec) + Saldo Bruto + IR + IOF + Saldo Líquido
        const rfCoreRe = /^(.*?)\s*(\d{2}\/\d{2}\/\d{2,4})\s+(\d{2}\/\d{2}\/\d{2,4})\s+(?:Sim|N[ãa]o)\s+(?:-|\d+)\s+(?:-|\d{2}\/\d{2}\/\d{2,4})\s+(.+?)\s+(\d{1,3}(?:\.\d{3})*,\d+)\s+(\d{1,3}(?:\.\d{3})*,\d{4,6})\s+(\d{1,3}(?:\.\d{3})*,\d{2})\s+(.*)$/i;
        const m = rfCoreRe.exec(line);
        if (m) {
          const inlineLabel = sanitizePdfText(m[1]);
          let fullPrefix = sanitizePdfText(`${rfPendingPrefix} ${inlineLabel}`);
          rfPendingPrefix = '';

          // Look ahead 1 line in case PDF.js put the second line of wrapped Ativo/Emissor right below the main row
          // (e.g. "CDB-" above, main row middle, "CDB12694ESM" or "MULTIPLO S.A. CDB12694GI6" below)
          const nextLine = lines[i + 1] || '';
          const nextKey = normalizeTextKey(nextLine);
          if (
            nextLine &&
            !rfCoreRe.test(nextLine) &&
            !/\d{2}\/\d{2}\/\d{2}/.test(nextLine) &&
            !/^\d{1,3}(?:\.\d{3})*,\d{2}/.test(nextLine) &&
            !nextKey.startsWith('renda fixa') &&
            !nextKey.startsWith('extrato') &&
            (/^(?:CDB|CRA|CRI|DEB|PALF|TRPL|ISAE|LCAM|CCRO|MRSA|PEJA|TRRG)/i.test(nextLine) ||
              /(?:CDB|CRA|CRI|DEB)-$/i.test(fullPrefix) ||
              /MULTIPLO|AGROPECU|ALCOOL|MOBILIDADE|BRASIL|SAO PAULO/i.test(nextLine))
          ) {
            fullPrefix = sanitizePdfText(`${fullPrefix} ${nextLine}`);
            i += 1;
          }

          const vencimento = m[3];
          const taxa = sanitizePdfText(m[4]);
          const saldoBruto = parseLocaleFinancialNumber(m[7]);
          const afterBruto = m[8] || '';

          if (!Number.isFinite(saldoBruto) || saldoBruto <= 0) continue;

          // Determine if IR > 0 from tokens between Saldo Bruto and Saldo Líquido
          const afterTokens = afterBruto.split(/\s+/).filter(Boolean);
          const irToken = afterTokens[0] || '-';
          const irVal = irToken !== '-' ? parseLocaleFinancialNumber(irToken) : 0;
          const hasIr = Number.isFinite(irVal) && irVal > 0;

          // Build clean asset name
          const cleanedName = fullPrefix
            .replace(/\b(CDB|CRA|CRI|DEB)-\s*/gi, '$1 ')
            .replace(/\s+/g, ' ')
            .trim();
          const displayName = cleanedName.toLowerCase().includes(rfSubType.toLowerCase().slice(0, 3))
            ? cleanedName
            : `${rfSubType} ${cleanedName}`.trim();

          // Determine class from Taxa Média Ponderada
          let classe = 'Pós fixado';
          const taxaKey = normalizeTextKey(taxa);
          if (taxaKey.includes('ipca') || taxaKey.includes('igpm')) classe = 'Inflação';
          else if (taxaKey.includes('cdi') || taxaKey.includes('selic')) classe = 'Pós fixado';
          else if (taxaKey.includes('a.a') || taxaKey.includes('pre')) classe = 'Pré-Fixado';

          // Determine Tributação (CRA/CRI/LCI/LCA always Isento; Debêntures with IR='-' are Incentivadas/Isento!)
          const subKey = normalizeTextKey(rfSubType);
          let tributacao = 'Tributado';
          if (['cra', 'cri', 'lci', 'lca'].includes(subKey)) {
            tributacao = 'Isento';
          } else if (subKey.includes('debenture') && !hasIr) {
            tributacao = 'Isento';
          }

          rfMissingReturnCount += 1;
          entries.push({
            instituicao,
            fundo: `${displayName} (${taxa})`,
            classe,
            tipoAtivo: 'Renda Fixa (Emissão Bancária, Crédito Privado, TPF)',
            tributacao,
            regimeIrPrevidencia: null,
            liquidez: `Venc. ${vencimento}`,
            movimentacaoLiquida: 0,
            valor: fromCents(toCents(saldoBruto)),
            retornoPct: 0,
            retornoInferido: true
          });
          continue;
        }

        // Accumulate wrapped Emissor / Ativo lines before the main numeric row
        if (/[A-Za-zÀ-ÿ]{2,}/.test(line) && !/^\d{1,3}(?:\.\d{3})*,\d{2}$/.test(line)) {
          rfPendingPrefix = rfPendingPrefix ? `${rfPendingPrefix} ${sanitizePdfText(line)}` : sanitizePdfText(line);
        }
        continue;
      }

      // 3) Previdência Individual - Posição
      if (activeSection === 'prev_pos') {
        if (lKey.startsWith('fundo ') || lKey.startsWith('total ')) continue;
        // Example: "BTG PACT TESOURO SELIC PREV FI RF REF DI 29.078.039/0001-03 30/11/26 160.803,54345402 2,10949551 339.214,35"
        const pm = /^(.+?)\s+(\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2})\s+\d{2}\/\d{2}\/\d{2,4}\s+[\d.,]+\s+[\d.,]+\s+(\d{1,3}(?:\.\d{3})*,\d{2})$/.exec(line);
        if (pm) {
          const fundoBase = sanitizePdfText(pm[1]);
          const valor = parseLocaleFinancialNumber(pm[3]);
          const planMeta = prevPlansMap.get(currentPrevCert) || { produto: 'VGBL', regime: null };
          const fKey = normalizeTextKey(fundoBase);
          const ret = prevRentMap.has(fKey) ? prevRentMap.get(fKey) : null;

          const displayFund = currentPrevCert
            ? `${fundoBase} (Cert. ${currentPrevCert})`
            : fundoBase;

          const inferred = inferirClassificacaoAtivo({ fundo: fundoBase, tipoAtivoRaw: 'Previdência' });

          entries.push({
            instituicao,
            fundo: displayFund,
            classe: inferred.classe,
            tipoAtivo: 'Previdência',
            tributacao: planMeta.produto || 'VGBL',
            regimeIrPrevidencia: planMeta.regime || null,
            liquidez: '',
            movimentacaoLiquida: 0,
            valor: fromCents(toCents(valor)),
            retornoPct: ret !== null ? ret : 0,
            retornoInferido: ret === null
          });
        }
        continue;
      }

      // 4) Renda Variável - Posição
      if (activeSection === 'rv_pos') {
        if (lKey.startsWith('codigo ') || lKey.startsWith('total ')) continue;
        // Example: "COPN11 FIP COPN CI FIP 500 33,54 - 16.770,00"
        const rvm = /^([A-Z0-9]{4,8})\s+(.+?)\s+(?:FIP|FII|A[ÇC][ÃA]O|ETF|BDR|UNIT)\s+[\d.,]+\s+[\d.,]+\s+(?:[\d.,]+|-)\s+(\d{1,3}(?:\.\d{3})*,\d{2})$/i.exec(line);
        if (rvm) {
          const ticker = rvm[1];
          const desc = sanitizePdfText(rvm[2]);
          const valor = parseLocaleFinancialNumber(rvm[3]);
          const inferred = inferirClassificacaoAtivo({ fundo: `${ticker} ${desc}` });
          rvMissingReturnCount += 1;
          entries.push({
            instituicao,
            fundo: `${ticker} — ${desc}`,
            classe: inferred.classe,
            tipoAtivo: inferred.tipoAtivo || 'Renda Variável',
            tributacao: inferred.tributacao,
            regimeIrPrevidencia: null,
            liquidez: 'D+2',
            movimentacaoLiquida: 0,
            valor: fromCents(toCents(valor)),
            retornoPct: 0,
            retornoInferido: true
          });
        }
        continue;
      }

      // 5) Valores em Trânsito
      if (activeSection === 'transit') {
        if (lKey.startsWith('data liquidacao') || lKey.startsWith('total ')) continue;
        const tm = /^(\d{2}\/\d{2}\/\d{2,4})\s+(.+?)\s+(\d{1,3}(?:\.\d{3})*,\d{2})$/.exec(line);
        if (tm) {
          const liqDate = tm[1];
          const desc = sanitizePdfText(tm[2]);
          const valor = parseLocaleFinancialNumber(tm[3]);
          const c = toCents(valor);
          transitTotalCents += c;
          entries.push({
            instituicao,
            fundo: `Em Trânsito — ${desc} (Liq. ${liqDate})`,
            classe: 'Caixa',
            tipoAtivo: 'Previdência',
            tributacao: 'VGBL',
            regimeIrPrevidencia: null,
            liquidez: `Liq. ${liqDate}`,
            movimentacaoLiquida: 0,
            valor: fromCents(c),
            retornoPct: 0,
            retornoInferido: true,
            emTransito: true
          });
        }
      }
    }
  }

  if (rfMissingReturnCount > 0 || rvMissingReturnCount > 0) {
    warnings.push(
      `BTG: O Extrato da Conta Investimento traz rentabilidade mensal para Fundos e Previdência, mas não para ${rfMissingReturnCount} ativo(s) de Renda Fixa${rvMissingReturnCount > 0 ? ` e ${rvMissingReturnCount} de Renda Variável` : ''} (preenchidos com 0,00% para revisão).`
    );
  }
  if (transitTotalCents > 0) {
    warnings.push(
      `BTG: Detectado R$ ${fromCents(transitTotalCents).toLocaleString('pt-BR', { minimumFractionDigits: 2 })} em "Valores em Trânsito" (portabilidade). Verifique se não está duplicado no banco de origem.`
    );
  }

  const subtotalCents = sumCents(entries);
  const checksum = buildChecksumStatus(subtotalCents, expectedTotal);
  if (checksum.matched === false) {
    warnings.push(
      `Soma extraída (R$ ${checksum.extractedTotal.toFixed(2)}) difere do Total do Sumário BTG (R$ ${checksum.expectedTotal.toFixed(2)}).`
    );
  }

  return {
    bankType: 'btg',
    bankLabel: 'BTG Pactual (Extrato Conta Investimento)',
    instituicao,
    clientName,
    refDate: endDate?.formatted || null,
    refMonth: endDate?.month || null,
    refYear: endDate?.year || null,
    benchmarks: { cdiPct, ipcaPct: null },
    entries,
    subtotal: fromCents(subtotalCents),
    subtotalCents,
    checksum,
    warnings
  };
}

// ============================================================================
// Unified Entrypoint: Auto-Detect & Dispatch
// ============================================================================

export function parseBankPdfReport(pagesOrLines, { instituicao = '' } = {}) {
  const pages = normalizePagesInput(pagesOrLines);
  const detected = detectBankReportType(pages);
  const resolvedInst = String(instituicao || '').trim() || detected.instituicao;

  if (detected.type === 'itau') {
    return parseItauPdf(pages, { instituicao: resolvedInst || 'Itaú' });
  }
  if (detected.type === 'xp') {
    return parseXpPdf(pages, { instituicao: resolvedInst || 'XP' });
  }
  if (detected.type === 'santander_book') {
    return parseSantanderBookPdf(pages, { instituicao: resolvedInst || 'Santander' });
  }
  if (detected.type === 'santander_corretora') {
    return parseSantanderCorretoraPdf(pages, { instituicao: resolvedInst || 'Santander Corretora' });
  }
  if (detected.type === 'btg') {
    return parseBtgPdf(pages, { instituicao: resolvedInst || 'BTG' });
  }

  // Fallback to generic PDF line extractor
  const allLines = pages.flatMap((p) => p.lines);
  const generic = extractEntriesFromPdfLines(allLines, { instituicao: resolvedInst });
  return {
    bankType: 'generic',
    bankLabel: 'PDF Genérico',
    instituicao: resolvedInst,
    clientName: null,
    refDate: null,
    refMonth: null,
    refYear: null,
    benchmarks: { cdiPct: null, ipcaPct: null },
    entries: generic.entries,
    subtotal: generic.subtotal,
    subtotalCents: generic.subtotalCents,
    checksum: { expectedTotal: null, extractedTotal: generic.subtotal, diffCents: null, matched: null },
    warnings: generic.warnings
  };
}
