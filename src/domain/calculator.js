const PCT_SCALE = 1_000_000;
const GAIN_DIVISOR = 100_000_000n;
const GAIN_HALF_ROUND = 50_000_000n;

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

export function calcularGanhoCents(saldoInicialCents, rendimentoPct) {
  const pct = Number(rendimentoPct);
  if (!Number.isFinite(pct) || !Number.isFinite(saldoInicialCents) || saldoInicialCents === 0 || pct === 0) {
    return 0;
  }
  const pctScaled = BigInt(roundHalfAwayFromZero(Number((pct * PCT_SCALE).toFixed(2))));
  const numerator = BigInt(saldoInicialCents) * pctScaled;
  const absNumerator = numerator < 0n ? -numerator : numerator;
  const roundedAbs = (absNumerator + GAIN_HALF_ROUND) / GAIN_DIVISOR;
  const signed = numerator < 0n ? -roundedAbs : roundedAbs;
  return Number(signed);
}

export function consolidarMes(lancamentos = []) {
  if (!Array.isArray(lancamentos) || lancamentos.length === 0) {
    return {
      itens: [],
      patrimonioInicialTotal: 0,
      ganhoTotalMes: 0,
      patrimonioFinalTotal: 0,
      rendimentoConsolidadoPct: 0,
      patrimonioInicialTotalCents: 0,
      ganhoTotalMesCents: 0,
      patrimonioFinalTotalCents: 0
    };
  }

  let patrimonioInicialTotalCents = 0;
  let ganhoTotalMesCents = 0;

  const parciais = lancamentos.map((item) => {
    const saldoInicialCents = toCents(item?.saldoInicial ?? 0);
    const rendimentoPct = Number.isFinite(Number(item?.rendimentoPct)) ? Number(item.rendimentoPct) : 0;
    const ganhoCents = calcularGanhoCents(saldoInicialCents, rendimentoPct);
    const saldoFinalCents = saldoInicialCents + ganhoCents;

    patrimonioInicialTotalCents += saldoInicialCents;
    ganhoTotalMesCents += ganhoCents;

    return {
      id: item?.id ?? null,
      instituicao: String(item?.instituicao ?? '').trim(),
      saldoInicialCents,
      rendimentoPct,
      ganhoCents,
      saldoFinalCents
    };
  });

  const patrimonioFinalTotalCents = patrimonioInicialTotalCents + ganhoTotalMesCents;
  const rendimentoConsolidadoPct =
    patrimonioInicialTotalCents > 0
      ? (ganhoTotalMesCents / patrimonioInicialTotalCents) * 100
      : 0;

  const itens = parciais.map((p) => {
    const pesoCarteiraPct =
      patrimonioInicialTotalCents > 0
        ? (p.saldoInicialCents / patrimonioInicialTotalCents) * 100
        : 0;

    return {
      id: p.id,
      instituicao: p.instituicao,
      saldoInicial: fromCents(p.saldoInicialCents),
      rendimentoPct: p.rendimentoPct,
      ganho: fromCents(p.ganhoCents),
      saldoFinal: fromCents(p.saldoFinalCents),
      pesoCarteiraPct,
      saldoInicialCents: p.saldoInicialCents,
      ganhoCents: p.ganhoCents,
      saldoFinalCents: p.saldoFinalCents
    };
  });

  return {
    itens,
    patrimonioInicialTotal: fromCents(patrimonioInicialTotalCents),
    ganhoTotalMes: fromCents(ganhoTotalMesCents),
    patrimonioFinalTotal: fromCents(patrimonioFinalTotalCents),
    rendimentoConsolidadoPct,
    patrimonioInicialTotalCents,
    ganhoTotalMesCents,
    patrimonioFinalTotalCents
  };
}

export function consolidarAno(lancamentosPorMes = {}) {
  const meses = [];
  let mesesComLancamento = 0;
  let ganhoAnualTotalCents = 0;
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
      ganhoAnualTotalCents += consolidado.ganhoTotalMesCents;
      fatorComposto *= 1 + consolidado.rendimentoConsolidadoPct / 100;
    }

    meses.push({
      mes,
      temLancamentos,
      quantidadeInstituicoes: lista.length,
      patrimonioInicialTotal: consolidado.patrimonioInicialTotal,
      rendimentoConsolidadoPct: consolidado.rendimentoConsolidadoPct,
      ganhoTotalMes: consolidado.ganhoTotalMes,
      patrimonioFinalTotal: consolidado.patrimonioFinalTotal
    });
  }

  const rendimentoAnualCompostoPct =
    mesesComLancamento > 0 ? (fatorComposto - 1) * 100 : 0;

  return {
    meses,
    mesesComLancamento,
    rendimentoAnualCompostoPct,
    ganhoAnualTotal: fromCents(ganhoAnualTotalCents),
    ganhoAnualTotalCents
  };
}
