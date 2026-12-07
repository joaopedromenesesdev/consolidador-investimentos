const PCT_SCALE = 1_000_000;
const PCT_SCALE_BIG = 1_000_000n;
const RESULT_PRECISION_SCALE = 100_000_000n;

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
  const denominator = BigInt(totalCents) * PCT_SCALE_BIG;
  const scaledResult = (weightedSum * RESULT_PRECISION_SCALE) / denominator;
  return Number(scaledResult) / Number(RESULT_PRECISION_SCALE);
}

export function consolidarMes(lancamentos = []) {
  if (!Array.isArray(lancamentos) || lancamentos.length === 0) {
    return {
      itens: [],
      instituicoes: [],
      patrimonioTotal: 0,
      patrimonioTotalCents: 0,
      retornoConsolidadoPct: 0
    };
  }

  let patrimonioTotalCents = 0;
  const parciais = lancamentos.map((entry) => {
    const valorCents = toCents(entry?.valor ?? 0);
    const retornoPct = Number.isFinite(Number(entry?.retornoPct)) ? Number(entry.retornoPct) : 0;
    patrimonioTotalCents += valorCents;

    return {
      id: entry?.id ?? null,
      instituicao: String(entry?.instituicao ?? '').trim(),
      fundo: String(entry?.fundo ?? '').trim(),
      valorCents,
      retornoPct,
      pctScaledBig: toPctScaledBig(retornoPct)
    };
  });

  const itens = parciais.map((p) => {
    const pesoCarteiraPct =
      patrimonioTotalCents > 0 ? (p.valorCents / patrimonioTotalCents) * 100 : 0;
    return {
      id: p.id,
      instituicao: p.instituicao,
      fundo: p.fundo,
      valor: fromCents(p.valorCents),
      valorCents: p.valorCents,
      pesoCarteiraPct,
      retornoPct: p.retornoPct
    };
  });

  const gruposMap = new Map();
  for (const p of parciais) {
    const key = p.instituicao.toLowerCase();
    let grupo = gruposMap.get(key);
    if (!grupo) {
      grupo = {
        instituicao: p.instituicao,
        itens: [],
        patrimonioTotalCents: 0
      };
      gruposMap.set(key, grupo);
    }
    grupo.itens.push(p);
    grupo.patrimonioTotalCents += p.valorCents;
  }

  const instituicoes = Array.from(gruposMap.values()).map((grupo) => {
    const pesoCarteiraPct =
      patrimonioTotalCents > 0 ? (grupo.patrimonioTotalCents / patrimonioTotalCents) * 100 : 0;
    const retornoConsolidadoPct = calcularRetornoPonderadoPct(
      grupo.itens,
      grupo.patrimonioTotalCents
    );
    return {
      instituicao: grupo.instituicao,
      quantidadeFundos: grupo.itens.length,
      patrimonioTotal: fromCents(grupo.patrimonioTotalCents),
      patrimonioTotalCents: grupo.patrimonioTotalCents,
      pesoCarteiraPct,
      retornoConsolidadoPct
    };
  });

  const retornoConsolidadoPct = calcularRetornoPonderadoPct(parciais, patrimonioTotalCents);

  return {
    itens,
    instituicoes,
    patrimonioTotal: fromCents(patrimonioTotalCents),
    patrimonioTotalCents,
    retornoConsolidadoPct
  };
}

export function consolidarAno(lancamentosPorMes = {}) {
  const meses = [];
  let mesesComLancamento = 0;
  let fatorComposto = 1;

  for (let mes = 1; mes <= 12; mes += 1) {
    const lista = Array.isArray(lancamentosPorMes?.[mes])
      ? lancamentosPorMes[mes]
      : Array.isArray(lancamentosPorMes?.[String(mes)])
        ? lancamentosPorMes[String(mes)]
        : [];

    const temLancamentos = lista.length > 0;
    const consolidado = consolidarMes(lista);

    if (temLancamentos) {
      mesesComLancamento += 1;
      fatorComposto *= 1 + consolidado.retornoConsolidadoPct / 100;
    }

    meses.push({
      mes,
      temLancamentos,
      quantidadeFundos: consolidado.itens.length,
      quantidadeInstituicoes: consolidado.instituicoes.length,
      patrimonioTotal: consolidado.patrimonioTotal,
      retornoConsolidadoPct: consolidado.retornoConsolidadoPct
    });
  }

  const rendimentoAnualCompostoPct =
    mesesComLancamento > 0 ? (fatorComposto - 1) * 100 : 0;

  return {
    meses,
    mesesComLancamento,
    rendimentoAnualCompostoPct
  };
}
