import test from 'node:test';
import assert from 'node:assert/strict';
import {
  toCents,
  fromCents,
  consolidarMes,
  consolidarAno
} from '../src/domain/calculator.js';

test('@spec:AC-004 @principle:P-003 Caso canônico XP/Bradesco/Itaú/BTG consolida patrimônio, ganho, pesos e rendimento ponderado', () => {
  const lancamentos = [
    { instituicao: 'XP', saldoInicial: 3_000_000, rendimentoPct: 1.15 },
    { instituicao: 'Bradesco', saldoInicial: 300_000, rendimentoPct: 0.95 },
    { instituicao: 'Itaú', saldoInicial: 5_000_000, rendimentoPct: 1.02 },
    { instituicao: 'BTG', saldoInicial: 10_000_000, rendimentoPct: 1.01 }
  ];

  const resultado = consolidarMes(lancamentos);

  assert.equal(resultado.patrimonioInicialTotal, 18_300_000);
  assert.equal(resultado.ganhoTotalMes, 189_350);
  assert.equal(resultado.patrimonioFinalTotal, 18_489_350);
  assert.equal(Number(resultado.rendimentoConsolidadoPct.toFixed(2)), 1.03);
  assert.equal(Number(resultado.rendimentoConsolidadoPct.toFixed(4)), 1.0347);

  assert.equal(resultado.itens.length, 4);
  assert.equal(resultado.itens[0].ganho, 34_500);
  assert.equal(resultado.itens[0].saldoFinal, 3_034_500);
  assert.equal(resultado.itens[1].ganho, 2_850);
  assert.equal(resultado.itens[2].ganho, 51_000);
  assert.equal(resultado.itens[3].ganho, 101_000);

  const somaPesos = resultado.itens.reduce((acc, item) => acc + item.pesoCarteiraPct, 0);
  assert.ok(Math.abs(somaPesos - 100) < 1e-9);
});

test('@spec:AC-005 Rendimento negativo, rendimento zero e mês vazio retornam valores válidos sem NaN ou Infinity', () => {
  const mesNegativo = consolidarMes([
    { instituicao: 'BTG', saldoInicial: 100_000, rendimentoPct: -0.8 },
    { instituicao: 'Itaú', saldoInicial: 50_000, rendimentoPct: 0 }
  ]);

  assert.equal(mesNegativo.patrimonioInicialTotal, 150_000);
  assert.equal(mesNegativo.ganhoTotalMes, -800);
  assert.equal(mesNegativo.patrimonioFinalTotal, 149_200);
  assert.ok(Number.isFinite(mesNegativo.rendimentoConsolidadoPct));
  assert.ok(mesNegativo.rendimentoConsolidadoPct < 0);

  const mesVazio = consolidarMes([]);
  assert.equal(mesVazio.patrimonioInicialTotal, 0);
  assert.equal(mesVazio.ganhoTotalMes, 0);
  assert.equal(mesVazio.patrimonioFinalTotal, 0);
  assert.equal(mesVazio.rendimentoConsolidadoPct, 0);
  assert.equal(mesVazio.itens.length, 0);

  const saldoZero = consolidarMes([
    { instituicao: 'XP', saldoInicial: 0, rendimentoPct: 5 }
  ]);
  assert.equal(saldoZero.rendimentoConsolidadoPct, 0);
  assert.equal(saldoZero.itens[0].pesoCarteiraPct, 0);
});

test('@spec:AC-006 @principle:P-003 Precisão em centavos elimina drift de ponto flutuante (0.1 + 0.2)', () => {
  assert.equal(toCents(0.1) + toCents(0.2), 30);
  assert.equal(fromCents(toCents(0.1) + toCents(0.2)), 0.3);

  const resultado = consolidarMes([
    { instituicao: 'A', saldoInicial: 0.1, rendimentoPct: 0 },
    { instituicao: 'B', saldoInicial: 0.2, rendimentoPct: 0 }
  ]);

  assert.equal(resultado.patrimonioInicialTotal, 0.3);
  assert.equal(resultado.patrimonioFinalTotal, 0.3);

  const fracionado = consolidarMes([
    { instituicao: 'C', saldoInicial: 100, rendimentoPct: 0.125 },
    { instituicao: 'D', saldoInicial: 100, rendimentoPct: -0.125 }
  ]);
  assert.equal(fracionado.itens[0].ganho, 0.13);
  assert.equal(fracionado.itens[1].ganho, -0.13);
  assert.equal(fracionado.ganhoTotalMes, 0);
});

test('@spec:AC-007 @principle:P-003 Consolidação anual usa composição geométrica apenas nos meses com lançamentos', () => {
  const lancamentosPorMes = {
    1: [{ instituicao: 'XP', saldoInicial: 100_000, rendimentoPct: 1.0 }],
    2: [{ instituicao: 'XP', saldoInicial: 101_000, rendimentoPct: 2.0 }]
  };

  const anual = consolidarAno(lancamentosPorMes);

  assert.equal(anual.meses.length, 12);
  assert.equal(anual.mesesComLancamento, 2);
  assert.equal(anual.ganhoAnualTotal, 3_020);
  assert.ok(Math.abs(anual.rendimentoAnualCompostoPct - 3.02) < 1e-9);
  assert.notEqual(Number(anual.rendimentoAnualCompostoPct.toFixed(2)), 3.0);

  const anoVazio = consolidarAno({});
  assert.equal(anoVazio.mesesComLancamento, 0);
  assert.equal(anoVazio.ganhoAnualTotal, 0);
  assert.equal(anoVazio.rendimentoAnualCompostoPct, 0);
});
