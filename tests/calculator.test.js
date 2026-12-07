import test from 'node:test';
import assert from 'node:assert/strict';
import {
  toCents,
  fromCents,
  consolidarMes,
  consolidarAno
} from '../src/domain/calculator.js';

test('@spec:AC-004 @principle:P-003 Consolidação multi-fundo e agrupamento por instituição calcula patrimônio, pesos (100%) e retorno ponderado sem ganho em R$', () => {
  const lancamentos = [
    { instituicao: 'Safra', fundo: 'Safra Prev Soberano', valor: 1_500_000, retornoPct: 1.15 },
    { instituicao: 'Safra', fundo: 'Kinea Alpes Prev', valor: 500_000, retornoPct: -0.4 },
    { instituicao: 'BTG', fundo: 'BTG Pactual Tesouro Selic', valor: 2_500_000, retornoPct: 1.05 },
    { instituicao: 'BTG', fundo: 'BTG Macro FIC FIM', valor: 1_500_000, retornoPct: 1.45 },
    { instituicao: 'Itaú', fundo: 'Itaú Private Renda Fixa', valor: 1_500_000, retornoPct: 1.02 },
    { instituicao: 'Itaú', fundo: 'Itaú Ações Dividendos', valor: 500_000, retornoPct: 0.6 },
    { instituicao: 'XP', fundo: 'XP Macro Plus FIC FIM', valor: 1_200_000, retornoPct: 1.25 },
    { instituicao: 'Bradesco', fundo: 'Bradesco Prime DI', valor: 800_000, retornoPct: 0.95 }
  ];

  const resultado = consolidarMes(lancamentos);

  assert.equal(resultado.patrimonioTotal, 10_000_000);
  assert.ok(Math.abs(resultado.retornoConsolidadoPct - 1.0415) < 1e-9);
  assert.equal(Number(resultado.retornoConsolidadoPct.toFixed(2)), 1.04);
  assert.equal(Number(resultado.retornoConsolidadoPct.toFixed(4)), 1.0415);

  assert.equal('ganhoTotalMes' in resultado, false);
  assert.equal('patrimonioFinalTotal' in resultado, false);

  assert.equal(resultado.itens.length, 8);
  assert.equal('ganho' in resultado.itens[0], false);
  assert.equal('saldoFinal' in resultado.itens[0], false);

  const somaPesosFundos = resultado.itens.reduce((acc, item) => acc + item.pesoCarteiraPct, 0);
  assert.ok(Math.abs(somaPesosFundos - 100) < 1e-9);

  assert.equal(resultado.instituicoes.length, 5);
  const somaPesosBancos = resultado.instituicoes.reduce((acc, inst) => acc + inst.pesoCarteiraPct, 0);
  assert.ok(Math.abs(somaPesosBancos - 100) < 1e-9);

  const safra = resultado.instituicoes.find((i) => i.instituicao === 'Safra');
  assert.equal(safra.quantidadeFundos, 2);
  assert.equal(safra.patrimonioTotal, 2_000_000);
  assert.equal(safra.pesoCarteiraPct, 20);
  assert.ok(Math.abs(safra.retornoConsolidadoPct - 0.7625) < 1e-9);

  const btg = resultado.instituicoes.find((i) => i.instituicao === 'BTG');
  assert.equal(btg.quantidadeFundos, 2);
  assert.equal(btg.patrimonioTotal, 4_000_000);
  assert.equal(btg.pesoCarteiraPct, 40);
  assert.ok(Math.abs(btg.retornoConsolidadoPct - 1.2) < 1e-9);
});

test('@spec:AC-005 Retorno negativo, retorno zero e mês vazio retornam valores válidos sem NaN ou Infinity', () => {
  const mesNegativo = consolidarMes([
    { instituicao: 'BTG', fundo: 'Fundo A', valor: 100_000, retornoPct: -0.8 },
    { instituicao: 'BTG', fundo: 'Fundo B', valor: 100_000, retornoPct: 0 }
  ]);

  assert.equal(mesNegativo.patrimonioTotal, 200_000);
  assert.ok(Math.abs(mesNegativo.retornoConsolidadoPct - -0.4) < 1e-9);
  assert.equal(mesNegativo.instituicoes.length, 1);
  assert.ok(Math.abs(mesNegativo.instituicoes[0].retornoConsolidadoPct - -0.4) < 1e-9);

  const mesVazio = consolidarMes([]);
  assert.equal(mesVazio.patrimonioTotal, 0);
  assert.equal(mesVazio.retornoConsolidadoPct, 0);
  assert.equal(mesVazio.itens.length, 0);
  assert.equal(mesVazio.instituicoes.length, 0);

  const valorZero = consolidarMes([
    { instituicao: 'XP', fundo: 'Fundo Zerado', valor: 0, retornoPct: 5 }
  ]);
  assert.equal(valorZero.retornoConsolidadoPct, 0);
  assert.equal(valorZero.itens[0].pesoCarteiraPct, 0);
  assert.equal(valorZero.instituicoes[0].retornoConsolidadoPct, 0);
});

test('@spec:AC-006 @principle:P-003 Precisão em centavos elimina drift de ponto flutuante (0.1 + 0.2) e ponderação exata', () => {
  assert.equal(toCents(0.1) + toCents(0.2), 30);
  assert.equal(fromCents(toCents(0.1) + toCents(0.2)), 0.3);

  const resultado = consolidarMes([
    { instituicao: 'Banco A', fundo: 'Fundo 1', valor: 0.1, retornoPct: 1.0 },
    { instituicao: 'Banco A', fundo: 'Fundo 2', valor: 0.2, retornoPct: 2.5 }
  ]);

  assert.equal(resultado.patrimonioTotal, 0.3);
  assert.equal(resultado.patrimonioTotalCents, 30);
  assert.ok(Math.abs(resultado.retornoConsolidadoPct - 2.0) < 1e-9);
  assert.ok(Math.abs(resultado.instituicoes[0].retornoConsolidadoPct - 2.0) < 1e-9);
});

test('@spec:AC-007 @principle:P-003 Consolidação anual usa composição geométrica apenas nos meses com lançamentos e sem ganho em R$', () => {
  const lancamentosPorMes = {
    1: [{ instituicao: 'XP', fundo: 'XP Macro', valor: 100_000, retornoPct: 1.0 }],
    2: [{ instituicao: 'XP', fundo: 'XP Macro', valor: 101_000, retornoPct: 2.0 }]
  };

  const anual = consolidarAno(lancamentosPorMes);

  assert.equal(anual.meses.length, 12);
  assert.equal(anual.mesesComLancamento, 2);
  assert.ok(Math.abs(anual.rendimentoAnualCompostoPct - 3.02) < 1e-9);
  assert.notEqual(Number(anual.rendimentoAnualCompostoPct.toFixed(2)), 3.0);
  assert.equal('ganhoAnualTotal' in anual, false);
  assert.equal('ganhoTotalMes' in anual.meses[0], false);
  assert.equal('patrimonioFinalTotal' in anual.meses[0], false);

  const anoVazio = consolidarAno({});
  assert.equal(anoVazio.mesesComLancamento, 0);
  assert.equal(anoVazio.rendimentoAnualCompostoPct, 0);
});
