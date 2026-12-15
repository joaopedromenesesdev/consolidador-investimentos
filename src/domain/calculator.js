const PCT_SCALE = 1_000_000;
const PCT_SCALE_BIG = 1_000_000n;
const ONE_HUNDRED_PCT_BIG = 100_000_000n;
const RESULT_PRECISION_SCALE = 100_000_000n;

export const DEFAULT_CLASSES = Object.freeze([
  'Pós fixado',
  'Pré-Fixado',
  'Inflação',
  'Multimercado',
  'RV Local',
  'Alternativos/Hedge',
  'Caixa'
]);

export const DEFAULT_TIPOS_ATIVO = Object.freeze([
  'Fundos',
  'Renda Fixa (Emissão Bancária, Crédito Privado, TPF)',
  'Renda Variável',
  'Alternativos (FIIs, Estruturadas, COE, Cripto)',
  'Previdência',
  'Offshore'
]);

export const VALID_CLASSES = Object.freeze([
  ...DEFAULT_CLASSES,
  'Renda Fixa',
  'Fundos',
  'Previdência',
  'Renda Variável',
  'Exterior',
  'Outros'
]);

export function normalizeAssetClass(raw, fallback = 'Fundos') {
  const text = String(raw ?? '').trim();
  if (!text) return fallback;
  const lower = text.toLowerCase();
  const match = VALID_CLASSES.find((c) => c.toLowerCase() === lower);
  return match || text;
}

export function normalizeAssetType(raw) {
  const text = String(raw ?? '').trim();
  if (!text) return '';
  const lower = text.toLowerCase();
  const match = DEFAULT_TIPOS_ATIVO.find((t) => t.toLowerCase() === lower);
  return match || text;
}

export function isAtivoIsento(entry) {
  const trib = String(entry?.tributacao ?? '').trim().toLowerCase();
  if (trib === 'isento') return true;
  const tipo = String(entry?.tipoAtivo ?? '').trim().toLowerCase();
  return tipo.includes('isent');
}

export function calcularComposicaoTributaria(lancamentos = []) {
  if (!Array.isArray(lancamentos) || lancamentos.length === 0) {
    return {
      patrimonioIsento: 0,
      patrimonioIsentoCents: 0,
      isentoPct: 0,
      quantidadeIsentos: 0,
      patrimonioTributavel: 0,
      patrimonioTributavelCents: 0,
      tributavelPct: 0,
      quantidadeTributaveis: 0
    };
  }

  let isentoCents = 0;
  let tributavelCents = 0;
  let quantidadeIsentos = 0;
  let quantidadeTributaveis = 0;

  for (const item of lancamentos) {
    const cents =
      Number.isInteger(item?.valorCents) ? item.valorCents : toCents(item?.valor ?? 0);
    if (isAtivoIsento(item)) {
      isentoCents += cents;
      quantidadeIsentos += 1;
    } else {
      tributavelCents += cents;
      quantidadeTributaveis += 1;
    }
  }

  const totalCents = isentoCents + tributavelCents;
  const isentoPct =
    totalCents > 0 ? bigDivToNumber(BigInt(isentoCents) * 100n, BigInt(totalCents)) : 0;
  const tributavelPct =
    totalCents > 0 ? bigDivToNumber(BigInt(tributavelCents) * 100n, BigInt(totalCents)) : 0;

  return {
    patrimonioIsento: fromCents(isentoCents),
    patrimonioIsentoCents: isentoCents,
    isentoPct,
    quantidadeIsentos,
    patrimonioTributavel: fromCents(tributavelCents),
    patrimonioTributavelCents: tributavelCents,
    tributavelPct,
    quantidadeTributaveis
  };
}

export const VALID_TRIBUTACOES = Object.freeze([
  'Tributado',
  'Isento',
  'PGBL',
  'VGBL'
]);

function roundHalfAwayFromZero(value) {
  const num = Number(value);
  if (!Number.isFinite(num) || num === 0) {
    return 0;
  }
  const sign = num < 0 ? -1 : 1;
  return sign * Math.round(Math.abs(num));
}

export function toCents(valor) {
  const num = Number(valor);
  if (!Number.isFinite(num)) {
    return 0;
  }
  const scaled = Number((num * 100).toFixed(6));
  return roundHalfAwayFromZero(scaled);
}

export function fromCents(cents) {
  const num = Number(cents);
  if (!Number.isFinite(num)) {
    return 0;
  }
  return num / 100;
}

function toPctScaledBig(retornoPct) {
  const pct = Number(retornoPct);
  if (!Number.isFinite(pct) || pct === 0) {
    return 0n;
  }
  return BigInt(roundHalfAwayFromZero(Number((pct * PCT_SCALE).toFixed(2))));
}

function bigDivToNumber(numerator, denominator) {
  if (denominator === 0n) {
    return 0;
  }
  const scaled = (numerator * RESULT_PRECISION_SCALE) / denominator;
  return Number(scaled) / Number(RESULT_PRECISION_SCALE);
}

export function calcularPercentualCdi(retornoPct, cdiPct) {
  const cdiNum = Number(cdiPct);
  if (!Number.isFinite(cdiNum) || cdiNum === 0) {
    return null;
  }
  const retScaled = toPctScaledBig(retornoPct);
  const cdiScaled = toPctScaledBig(cdiNum);
  if (cdiScaled === 0n) {
    return null;
  }
  return bigDivToNumber(retScaled * 100n, cdiScaled);
}

export function calcularRetornoReal(retornoPct, ipcaPct) {
  const ipcaNum = Number(ipcaPct);
  const retNum = Number(retornoPct);
  if (!Number.isFinite(retNum)) {
    return 0;
  }
  if (!Number.isFinite(ipcaNum) || ipcaNum === 0) {
    return retNum;
  }
  const retFactor = ONE_HUNDRED_PCT_BIG + toPctScaledBig(retNum);
  const ipcaFactor = ONE_HUNDRED_PCT_BIG + toPctScaledBig(ipcaNum);
  if (ipcaFactor <= 0n) {
    return 0;
  }
  const diff = retFactor - ipcaFactor;
  return bigDivToNumber(diff * 100n, ipcaFactor);
}

export function calcularAlphaCdi(retornoPct, cdiPct) {
  const cdiNum = Number(cdiPct);
  if (!Number.isFinite(cdiNum)) {
    return { alphaPct: null, alphaBps: null };
  }
  const diffScaled = toPctScaledBig(retornoPct) - toPctScaledBig(cdiNum);
  const alphaPct = Number(diffScaled) / PCT_SCALE;
  const alphaBps = Number(diffScaled) / (PCT_SCALE / 100);
  return { alphaPct, alphaBps };
}

export function calcularGrossUp(retornoPct, aliquotaIrPct = 15) {
  const retNum = Number(retornoPct);
  const irNum = Number(aliquotaIrPct);
  if (!Number.isFinite(retNum) || retNum === 0) {
    return 0;
  }
  if (retNum < 0 || !Number.isFinite(irNum) || irNum <= 0 || irNum >= 100) {
    return retNum;
  }
  const retScaled = toPctScaledBig(retNum);
  const denom = ONE_HUNDRED_PCT_BIG - toPctScaledBig(irNum);
  if (denom <= 0n) {
    return retNum;
  }
  return bigDivToNumber(retScaled * 100n, denom);
}

function calcularRetornoPonderadoPct(itens, totalCents) {
  if (totalCents <= 0 || itens.length === 0) {
    return 0;
  }
  let weightedSum = 0n;
  for (const item of itens) {
    if (item.valorCents <= 0) continue;
    weightedSum += BigInt(item.valorCents) * item.pctScaledBig;
  }
  if (weightedSum === 0n) {
    return 0;
  }
  return bigDivToNumber(weightedSum, BigInt(totalCents) * PCT_SCALE_BIG);
}

function calcularContribuicaoPct(valorCents, pctScaledBig, totalCents) {
  if (totalCents <= 0 || valorCents <= 0 || pctScaledBig === 0n) {
    return 0;
  }
  const numerator = BigInt(valorCents) * pctScaledBig;
  return bigDivToNumber(numerator, BigInt(totalCents) * PCT_SCALE_BIG);
}

function agruparPorChave(parciais, patrimonioTotalCents, keyGetter, labelField, cdiPct) {
  const gruposMap = new Map();
  for (const p of parciais) {
    const label = keyGetter(p);
    const key = label.toLowerCase();
    let grupo = gruposMap.get(key);
    if (!grupo) {
      grupo = {
        label,
        itens: [],
        patrimonioTotalCents: 0
      };
      gruposMap.set(key, grupo);
    }
    grupo.itens.push(p);
    grupo.patrimonioTotalCents += p.valorCents;
  }

  return Array.from(gruposMap.values()).map((grupo) => {
    const pesoCarteiraPct =
      patrimonioTotalCents > 0 ? (grupo.patrimonioTotalCents / patrimonioTotalCents) * 100 : 0;
    const retornoConsolidadoPct = calcularRetornoPonderadoPct(
      grupo.itens,
      grupo.patrimonioTotalCents
    );
    const contribuicaoPct = calcularRetornoPonderadoPct(grupo.itens, patrimonioTotalCents);
    const pctCdi =
      cdiPct !== null && Number.isFinite(Number(cdiPct))
        ? calcularPercentualCdi(retornoConsolidadoPct, cdiPct)
        : null;
    const alpha =
      cdiPct !== null && Number.isFinite(Number(cdiPct))
        ? calcularAlphaCdi(retornoConsolidadoPct, cdiPct)
        : { alphaPct: null, alphaBps: null };

    return {
      [labelField]: grupo.label,
      quantidadeFundos: grupo.itens.length,
      patrimonioTotal: fromCents(grupo.patrimonioTotalCents),
      patrimonioTotalCents: grupo.patrimonioTotalCents,
      pesoCarteiraPct,
      retornoConsolidadoPct,
      contribuicaoPct,
      contribuicaoBps: contribuicaoPct * 100,
      pctCdi,
      alphaCdiPct: alpha.alphaPct,
      alphaCdiBps: alpha.alphaBps
    };
  });
}

export function consolidarMes(lancamentos = [], options = {}) {
  const cdiPct =
    options?.cdiPct !== undefined && options?.cdiPct !== null && Number.isFinite(Number(options.cdiPct))
      ? Number(options.cdiPct)
      : null;
  const ipcaPct =
    options?.ipcaPct !== undefined && options?.ipcaPct !== null && Number.isFinite(Number(options.ipcaPct))
      ? Number(options.ipcaPct)
      : null;
  const aliquotaIrPct =
    options?.aliquotaIrPct !== undefined && Number.isFinite(Number(options.aliquotaIrPct))
      ? Number(options.aliquotaIrPct)
      : 15;

  if (!Array.isArray(lancamentos) || lancamentos.length === 0) {
    return {
      itens: [],
      instituicoes: [],
      classes: [],
      tiposAtivo: [],
      patrimonioTotal: 0,
      patrimonioTotalCents: 0,
      tributacaoResumo: calcularComposicaoTributaria([]),
      movimentacaoLiquidaTotal: 0,
      movimentacaoLiquidaTotalCents: 0,
      retornoConsolidadoPct: 0,
      benchmarks: {
        cdiPct,
        ipcaPct,
        pctCdi: null,
        retornoRealPct: 0,
        alphaCdiPct: cdiPct !== null ? calcularAlphaCdi(0, cdiPct).alphaPct : null,
        alphaCdiBps: cdiPct !== null ? calcularAlphaCdi(0, cdiPct).alphaBps : null
      },
      memoriaCalculo: {
        formula: 'Σ((Valor_i / PatrimônioTotal) × Retorno_i)',
        patrimonioTotal: 0,
        retornoConsolidadoPct: 0,
        parcelas: []
      }
    };
  }

  let patrimonioTotalCents = 0;
  let movimentacaoLiquidaTotalCents = 0;

  const parciais = lancamentos.map((entry) => {
    const valorCents = toCents(entry?.valor ?? 0);
    const movCents = toCents(entry?.movimentacaoLiquida ?? 0);
    const retornoPct = Number.isFinite(Number(entry?.retornoPct)) ? Number(entry.retornoPct) : 0;
    const classe = normalizeAssetClass(entry?.classe, 'Fundos');
    const tipoAtivo = normalizeAssetType(entry?.tipoAtivo);
    const tribRaw = String(entry?.tributacao ?? '').trim();
    const tributacao = VALID_TRIBUTACOES.includes(tribRaw) ? tribRaw : 'Tributado';
    const regimeIrPrevidencia =
      entry?.regimeIrPrevidencia === 'Regressivo' || entry?.regimeIrPrevidencia === 'Progressivo'
        ? entry.regimeIrPrevidencia
        : null;
    const taxaAdminPct =
      entry?.taxaAdminPct !== null &&
      entry?.taxaAdminPct !== undefined &&
      entry?.taxaAdminPct !== '' &&
      Number.isFinite(Number(entry.taxaAdminPct))
        ? Number(entry.taxaAdminPct)
        : null;
    const liquidez = String(entry?.liquidez ?? '').trim();

    patrimonioTotalCents += valorCents;
    movimentacaoLiquidaTotalCents += movCents;

    return {
      id: entry?.id ?? null,
      instituicao: String(entry?.instituicao ?? '').trim(),
      fundo: String(entry?.fundo ?? '').trim(),
      classe,
      tipoAtivo,
      tributacao,
      regimeIrPrevidencia,
      taxaAdminPct,
      liquidez,
      valorCents,
      movCents,
      retornoPct,
      pctScaledBig: toPctScaledBig(retornoPct)
    };
  });

  const itens = parciais.map((p) => {
    const pesoCarteiraPct =
      patrimonioTotalCents > 0 ? (p.valorCents / patrimonioTotalCents) * 100 : 0;
    const contribuicaoPct = calcularContribuicaoPct(
      p.valorCents,
      p.pctScaledBig,
      patrimonioTotalCents
    );
    const pctCdi = cdiPct !== null ? calcularPercentualCdi(p.retornoPct, cdiPct) : null;
    const alpha =
      cdiPct !== null
        ? calcularAlphaCdi(p.retornoPct, cdiPct)
        : { alphaPct: null, alphaBps: null };
    const isento = isAtivoIsento({ tributacao: p.tributacao, tipoAtivo: p.tipoAtivo });
    const grossUpPct = isento ? calcularGrossUp(p.retornoPct, aliquotaIrPct) : null;

    return {
      id: p.id,
      instituicao: p.instituicao,
      fundo: p.fundo,
      classe: p.classe,
      tipoAtivo: p.tipoAtivo,
      tributacao: p.tributacao,
      isento,
      regimeIrPrevidencia: p.regimeIrPrevidencia,
      taxaAdminPct: p.taxaAdminPct,
      liquidez: p.liquidez,
      movimentacaoLiquida: fromCents(p.movCents),
      valor: fromCents(p.valorCents),
      valorCents: p.valorCents,
      pesoCarteiraPct,
      retornoPct: p.retornoPct,
      contribuicaoPct,
      contribuicaoBps: contribuicaoPct * 100,
      pctCdi,
      alphaCdiPct: alpha.alphaPct,
      alphaCdiBps: alpha.alphaBps,
      grossUpPct
    };
  });

  const instituicoes = agruparPorChave(
    parciais,
    patrimonioTotalCents,
    (p) => p.instituicao,
    'instituicao',
    cdiPct
  );

  const classes = agruparPorChave(
    parciais,
    patrimonioTotalCents,
    (p) => p.classe,
    'classe',
    cdiPct
  );

  const tiposAtivo = agruparPorChave(
    parciais.filter((p) => p.tipoAtivo),
    patrimonioTotalCents,
    (p) => p.tipoAtivo,
    'tipoAtivo',
    cdiPct
  );

  const tributacaoResumo = calcularComposicaoTributaria(parciais);

  const retornoConsolidadoPct = calcularRetornoPonderadoPct(parciais, patrimonioTotalCents);
  const pctCdiTotal = cdiPct !== null ? calcularPercentualCdi(retornoConsolidadoPct, cdiPct) : null;
  const retornoRealTotal =
    ipcaPct !== null ? calcularRetornoReal(retornoConsolidadoPct, ipcaPct) : retornoConsolidadoPct;
  const alphaTotal =
    cdiPct !== null
      ? calcularAlphaCdi(retornoConsolidadoPct, cdiPct)
      : { alphaPct: null, alphaBps: null };

  return {
    itens,
    instituicoes,
    classes,
    tiposAtivo,
    patrimonioTotal: fromCents(patrimonioTotalCents),
    patrimonioTotalCents,
    tributacaoResumo,
    movimentacaoLiquidaTotal: fromCents(movimentacaoLiquidaTotalCents),
    movimentacaoLiquidaTotalCents,
    retornoConsolidadoPct,
    benchmarks: {
      cdiPct,
      ipcaPct,
      pctCdi: pctCdiTotal,
      retornoRealPct: retornoRealTotal,
      alphaCdiPct: alphaTotal.alphaPct,
      alphaCdiBps: alphaTotal.alphaBps
    },
    memoriaCalculo: {
      formula: 'Σ((Valor_i / PatrimônioTotal) × Retorno_i)',
      patrimonioTotal: fromCents(patrimonioTotalCents),
      retornoConsolidadoPct,
      parcelas: itens.map((item) => ({
        instituicao: item.instituicao,
        fundo: item.fundo,
        valor: item.valor,
        pesoCarteiraPct: item.pesoCarteiraPct,
        retornoPct: item.retornoPct,
        contribuicaoPct: item.contribuicaoPct
      }))
    }
  };
}

export function consolidarAno(lancamentosPorMes = {}, benchmarksPorMes = {}) {
  const meses = [];
  let mesesComLancamento = 0;
  let fatorComposto = 1;
  let fatorCdi = 1;
  let fatorIpca = 1;
  let temCdiAtivo = false;
  let temIpcaAtivo = false;
  const passos = [];

  for (let mes = 1; mes <= 12; mes += 1) {
    const lista = Array.isArray(lancamentosPorMes?.[mes])
      ? lancamentosPorMes[mes]
      : Array.isArray(lancamentosPorMes?.[String(mes)])
        ? lancamentosPorMes[String(mes)]
        : [];

    const benchMes = benchmarksPorMes?.[mes] ?? benchmarksPorMes?.[String(mes)] ?? null;
    const cdiMes =
      benchMes && Number.isFinite(Number(benchMes.cdiPct)) ? Number(benchMes.cdiPct) : null;
    const ipcaMes =
      benchMes && Number.isFinite(Number(benchMes.ipcaPct)) ? Number(benchMes.ipcaPct) : null;

    const temLancamentos = lista.length > 0;
    const consolidado = consolidarMes(lista, { cdiPct: cdiMes, ipcaPct: ipcaMes });

    if (temLancamentos) {
      mesesComLancamento += 1;
      const fatorMes = 1 + consolidado.retornoConsolidadoPct / 100;
      fatorComposto *= fatorMes;
      passos.push({
        mes,
        retornoMesPct: consolidado.retornoConsolidadoPct,
        fatorMes,
        fatorAcumulado: fatorComposto
      });

      if (cdiMes !== null) {
        temCdiAtivo = true;
        fatorCdi *= 1 + cdiMes / 100;
      }
      if (ipcaMes !== null) {
        temIpcaAtivo = true;
        fatorIpca *= 1 + ipcaMes / 100;
      }
    }

    meses.push({
      mes,
      temLancamentos,
      quantidadeFundos: consolidado.itens.length,
      quantidadeInstituicoes: consolidado.instituicoes.length,
      patrimonioTotal: consolidado.patrimonioTotal,
      retornoConsolidadoPct: consolidado.retornoConsolidadoPct,
      cdiPct: cdiMes,
      ipcaPct: ipcaMes,
      pctCdi: temLancamentos ? consolidado.benchmarks.pctCdi : null,
      retornoRealPct: temLancamentos ? consolidado.benchmarks.retornoRealPct : 0,
      alphaCdiPct: temLancamentos ? consolidado.benchmarks.alphaCdiPct : null
    });
  }

  const rendimentoAnualCompostoPct =
    mesesComLancamento > 0 ? (fatorComposto - 1) * 100 : 0;
  const cdiAnualCompostoPct =
    mesesComLancamento > 0 && temCdiAtivo ? (fatorCdi - 1) * 100 : 0;
  const ipcaAnualCompostoPct =
    mesesComLancamento > 0 && temIpcaAtivo ? (fatorIpca - 1) * 100 : 0;

  const pctCdiAnual =
    mesesComLancamento > 0 && temCdiAtivo
      ? calcularPercentualCdi(rendimentoAnualCompostoPct, cdiAnualCompostoPct)
      : null;
  const retornoRealAnualPct =
    mesesComLancamento > 0
      ? temIpcaAtivo
        ? calcularRetornoReal(rendimentoAnualCompostoPct, ipcaAnualCompostoPct)
        : rendimentoAnualCompostoPct
      : 0;
  const alphaAnual =
    mesesComLancamento > 0 && temCdiAtivo
      ? calcularAlphaCdi(rendimentoAnualCompostoPct, cdiAnualCompostoPct)
      : { alphaPct: null, alphaBps: null };

  return {
    meses,
    mesesComLancamento,
    rendimentoAnualCompostoPct,
    benchmarks: {
      cdiAnualCompostoPct,
      ipcaAnualCompostoPct,
      pctCdiAnual,
      retornoRealAnualPct,
      alphaCdiAnualPct: alphaAnual.alphaPct,
      alphaCdiAnualBps: alphaAnual.alphaBps
    },
    memoriaCalculo: {
      formula: '(Π(1 + r_m / 100) - 1) × 100',
      fatorAcumulado: mesesComLancamento > 0 ? fatorComposto : 1,
      rendimentoAnualCompostoPct,
      passos
    }
  };
}

export function detectarAlertasConcentracao(instituicoes = [], limitePct = 35) {
  const limite = Number.isFinite(Number(limitePct)) && Number(limitePct) > 0 ? Number(limitePct) : 35;
  if (!Array.isArray(instituicoes) || instituicoes.length === 0) {
    return [];
  }
  return instituicoes
    .filter((inst) => Number.isFinite(inst?.pesoCarteiraPct) && inst.pesoCarteiraPct > limite)
    .map((inst) => {
      const excessoScaled = toPctScaledBig(inst.pesoCarteiraPct) - toPctScaledBig(limite);
      return {
        instituicao: inst.instituicao,
        pesoCarteiraPct: inst.pesoCarteiraPct,
        limitePct: limite,
        excessoPct: Number(excessoScaled) / PCT_SCALE
      };
    });
}

export function simularImpactoTaxaAdmin({
  valorBase = 0,
  retornoBrutoAnualPct = 10,
  taxaAtualPct = 2.0,
  taxaNovaPct = 0.5,
  horizontes = [5, 10]
} = {}) {
  const baseCents = Math.max(0, toCents(valorBase));
  const bruto = Number.isFinite(Number(retornoBrutoAnualPct)) ? Number(retornoBrutoAnualPct) : 0;
  const atual = Number.isFinite(Number(taxaAtualPct)) ? Math.max(0, Number(taxaAtualPct)) : 0;
  const nova = Number.isFinite(Number(taxaNovaPct)) ? Math.max(0, Number(taxaNovaPct)) : 0;

  const fatorAtualAnual = (1 + bruto / 100) * (1 - atual / 100);
  const fatorNovoAnual = (1 + bruto / 100) * (1 - nova / 100);
  const baseReais = fromCents(baseCents);

  const projecoes = (Array.isArray(horizontes) ? horizontes : [5, 10]).map((anosRaw) => {
    const anos = Math.max(1, Math.round(Number(anosRaw) || 1));
    const saldoAtualCents =
      baseCents > 0 ? toCents(baseReais * Math.pow(fatorAtualAnual, anos)) : 0;
    const saldoNovoCents =
      baseCents > 0 ? toCents(baseReais * Math.pow(fatorNovoAnual, anos)) : 0;
    const economiaCents = saldoNovoCents - saldoAtualCents;

    return {
      anos,
      saldoAtualCents,
      saldoNovoCents,
      economiaCents,
      saldoAtual: fromCents(saldoAtualCents),
      saldoNovo: fromCents(saldoNovoCents),
      economia: fromCents(economiaCents)
    };
  });

  return {
    valorBase: baseReais,
    retornoBrutoAnualPct: bruto,
    taxaAtualPct: atual,
    taxaNovaPct: nova,
    diferencaTaxaPct: Number(toPctScaledBig(atual) - toPctScaledBig(nova)) / PCT_SCALE,
    projecoes
  };
}
