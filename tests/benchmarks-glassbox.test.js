import test from 'node:test';
import assert from 'node:assert/strict';
import {
  consolidarMes,
  consolidarAno,
  calcularPercentualCdi,
  calcularRetornoReal,
  calcularAlphaCdi,
  calcularGrossUp,
  detectarAlertasConcentracao,
  simularImpactoTaxaAdmin,
  calcularComposicaoTributaria,
  isAtivoIsento
} from '../src/domain/calculator.js';

test('@spec:AC-010 @principle:P-003 Consolidado por Classe de Ativo calcula patrimônio, pesos (100%), retorno ponderado e separa movimentação líquida', () => {
  const lancamentos = [
    {
      instituicao: 'Safra',
      fundo: 'Safra Prev Soberano',
      classe: 'Previdência',
      tributacao: 'VGBL',
      regimeIrPrevidencia: 'Regressivo',
      taxaAdminPct: 0.5,
      liquidez: 'D+5',
      movimentacaoLiquida: 100_000,
      valor: 1_500_000,
      retornoPct: 1.2
    },
    {
      instituicao: 'Safra',
      fundo: 'Kinea Alpes Prev',
      classe: 'Previdência',
      tributacao: 'PGBL',
      regimeIrPrevidencia: 'Regressivo',
      taxaAdminPct: 1.5,
      liquidez: 'D+15',
      movimentacaoLiquida: -20_000,
      valor: 500_000,
      retornoPct: 0.4
    },
    {
      instituicao: 'Itaú',
      fundo: 'LCI Itaú 2028',
      classe: 'Renda Fixa',
      tributacao: 'Isento',
      liquidez: 'Venc. 2028',
      movimentacaoLiquida: 0,
      valor: 2_000_000,
      retornoPct: 0.85
    }
  ];

  const resumo = consolidarMes(lancamentos);

  assert.equal(resumo.patrimonioTotal, 4_000_000);
  assert.equal(resumo.movimentacaoLiquidaTotal, 80_000);
  assert.equal(resumo.classes.length, 2);

  const somaPesosClasses = resumo.classes.reduce((acc, c) => acc + c.pesoCarteiraPct, 0);
  assert.ok(Math.abs(somaPesosClasses - 100) < 1e-9);

  const prev = resumo.classes.find((c) => c.classe === 'Previdência');
  assert.equal(prev.quantidadeFundos, 2);
  assert.equal(prev.patrimonioTotal, 2_000_000);
  assert.equal(prev.pesoCarteiraPct, 50);
  assert.ok(Math.abs(prev.retornoConsolidadoPct - 1.0) < 1e-9);

  const rf = resumo.classes.find((c) => c.classe === 'Renda Fixa');
  assert.equal(rf.quantidadeFundos, 1);
  assert.equal(rf.patrimonioTotal, 2_000_000);
  assert.equal(rf.pesoCarteiraPct, 50);
  assert.ok(Math.abs(rf.retornoConsolidadoPct - 0.85) < 1e-9);

  // Movimentação líquida não altera a rentabilidade percentual ponderada
  assert.ok(Math.abs(resumo.retornoConsolidadoPct - 0.925) < 1e-9);
});

test('@spec:AC-012 @principle:P-003 Benchmarks (% do CDI, Retorno Real acima do IPCA e Alpha/Spread) no mês e no ano composto', () => {
  assert.ok(Math.abs(calcularPercentualCdi(1.05, 1.05) - 100) < 1e-9);
  assert.ok(Math.abs(calcularPercentualCdi(-0.8, 1.0) - -80) < 1e-9);
  assert.equal(calcularPercentualCdi(1.2, 0), null);

  // ((1.0104 / 1.0040) - 1) * 100 = 0.6374501992...
  const realPos = calcularRetornoReal(1.04, 0.4);
  assert.ok(Math.abs(realPos - ((1.0104 / 1.004) - 1) * 100) < 1e-6);

  // Retorno negativo com IPCA positivo
  const realNeg = calcularRetornoReal(-0.8, 0.5);
  assert.ok(realNeg < -1.29 && Number.isFinite(realNeg));

  const alpha = calcularAlphaCdi(1.25, 1.05);
  assert.equal(alpha.alphaPct, 0.2);
  assert.equal(alpha.alphaBps, 20);

  const mes = consolidarMes(
    [
      { instituicao: 'BTG', fundo: 'BTG DI', classe: 'Renda Fixa', valor: 1_000_000, retornoPct: 1.2 },
      { instituicao: 'XP', fundo: 'XP Multi', classe: 'Fundos', valor: 1_000_000, retornoPct: 0.8 }
    ],
    { cdiPct: 1.0, ipcaPct: 0.5 }
  );

  assert.ok(Math.abs(mes.benchmarks.pctCdi - 100) < 1e-9);
  assert.equal(mes.benchmarks.alphaCdiPct, 0);
  assert.equal(mes.benchmarks.alphaCdiBps, 0);
  assert.ok(Math.abs(mes.benchmarks.retornoRealPct - ((1.01 / 1.005) - 1) * 100) < 1e-6);
  assert.ok(Math.abs(mes.itens[0].pctCdi - 120) < 1e-9);
  assert.ok(Math.abs(mes.instituicoes[0].pctCdi - 120) < 1e-9);

  const anual = consolidarAno(
    {
      1: [{ instituicao: 'XP', fundo: 'XP Macro', valor: 100_000, retornoPct: 1.0 }],
      2: [{ instituicao: 'XP', fundo: 'XP Macro', valor: 101_000, retornoPct: 2.0 }]
    },
    {
      1: { cdiPct: 1.0, ipcaPct: 0.5 },
      2: { cdiPct: 1.0, ipcaPct: 0.5 },
      3: { cdiPct: 5.0, ipcaPct: 5.0 } // mês vazio deve ser ignorado na composição do benchmark
    }
  );

  // CDI composto só nos 2 meses ativos: (1.01 * 1.01 - 1) * 100 = 2.01%
  assert.ok(Math.abs(anual.benchmarks.cdiAnualCompostoPct - 2.01) < 1e-6);
  // IPCA composto só nos 2 meses ativos: (1.005 * 1.005 - 1) * 100 = 1.0025%
  assert.ok(Math.abs(anual.benchmarks.ipcaAnualCompostoPct - 1.0025) < 1e-6);
  assert.ok(Math.abs(anual.benchmarks.pctCdiAnual - (3.02 / 2.01) * 100) < 1e-4);
  assert.ok(Math.abs(anual.benchmarks.alphaCdiAnualPct - 1.01) < 1e-6);

  const anoVazio = consolidarAno({}, { 1: { cdiPct: 1.0, ipcaPct: 0.4 } });
  assert.equal(anoVazio.benchmarks.cdiAnualCompostoPct, 0);
  assert.equal(anoVazio.benchmarks.pctCdiAnual, null);
  assert.equal(anoVazio.benchmarks.retornoRealAnualPct, 0);
});

test('@spec:AC-013 @principle:P-003 Atribuição de retorno (p.p. e bps) por fundo, instituição e classe soma exatamente o retorno consolidado', () => {
  const mes = consolidarMes([
    { instituicao: 'Safra', fundo: 'F1', classe: 'Previdência', valor: 1_500_000, retornoPct: 1.15 },
    { instituicao: 'Safra', fundo: 'F2', classe: 'Previdência', valor: 500_000, retornoPct: -0.4 },
    { instituicao: 'BTG', fundo: 'F3', classe: 'Renda Fixa', valor: 3_000_000, retornoPct: 1.05 }
  ]);

  const somaFundos = mes.itens.reduce((acc, item) => acc + item.contribuicaoPct, 0);
  const somaBancos = mes.instituicoes.reduce((acc, inst) => acc + inst.contribuicaoPct, 0);
  const somaClasses = mes.classes.reduce((acc, cls) => acc + cls.contribuicaoPct, 0);

  assert.ok(Math.abs(somaFundos - mes.retornoConsolidadoPct) < 1e-6);
  assert.ok(Math.abs(somaBancos - mes.retornoConsolidadoPct) < 1e-6);
  assert.ok(Math.abs(somaClasses - mes.retornoConsolidadoPct) < 1e-6);

  // Fundo negativo tem contribuição negativa em p.p. e bps
  assert.ok(mes.itens[1].contribuicaoPct < 0);
  assert.ok(Math.abs(mes.itens[1].contribuicaoBps - mes.itens[1].contribuicaoPct * 100) < 1e-6);
});

test('@spec:AC-014 @principle:P-003 Gross-Up de ativos isentos e memória de cálculo auditável (Raio-X mensal e anual)', () => {
  // 0.85% isento com IR 15% equivale a 1.00% tributado
  assert.ok(Math.abs(calcularGrossUp(0.85, 15) - 1.0) < 1e-9);
  // 0.775% isento com IR 22.5% equivale a 1.00% tributado
  assert.ok(Math.abs(calcularGrossUp(0.775, 22.5) - 1.0) < 1e-9);
  // Retorno negativo ou zero não sofre gross-up positivo
  assert.equal(calcularGrossUp(-0.5, 15), -0.5);
  assert.equal(calcularGrossUp(0, 15), 0);

  const mes = consolidarMes(
    [
      { instituicao: 'Itaú', fundo: 'LCI 2028', classe: 'Renda Fixa', tributacao: 'Isento', valor: 1_000_000, retornoPct: 0.85 },
      { instituicao: 'BTG', fundo: 'CDB DI', classe: 'Renda Fixa', tributacao: 'Tributado', valor: 1_000_000, retornoPct: 1.0 }
    ],
    { aliquotaIrPct: 15 }
  );

  assert.ok(Math.abs(mes.itens[0].grossUpPct - 1.0) < 1e-9);
  assert.equal(mes.itens[1].grossUpPct, null);
  assert.equal(mes.memoriaCalculo.parcelas.length, 2);
  assert.equal(mes.memoriaCalculo.patrimonioTotal, 2_000_000);

  const anual = consolidarAno({
    1: [{ instituicao: 'XP', fundo: 'F1', valor: 100_000, retornoPct: 1.0 }],
    2: [{ instituicao: 'XP', fundo: 'F1', valor: 100_000, retornoPct: 2.0 }]
  });

  assert.equal(anual.memoriaCalculo.passos.length, 2);
  assert.ok(Math.abs(anual.memoriaCalculo.fatorAcumulado - 1.0302) < 1e-9);
});

test('@spec:AC-017 @principle:P-003 Alertas de concentração por banco e simulador de impacto de taxa de administração em Previdência (5 e 10 anos)', () => {
  const mes = consolidarMes([
    { instituicao: 'BTG', fundo: 'BTG DI', valor: 4_000_000, retornoPct: 1.0 },
    { instituicao: 'Safra', fundo: 'Safra Prev', valor: 3_000_000, retornoPct: 1.0 },
    { instituicao: 'XP', fundo: 'XP Multi', valor: 3_000_000, retornoPct: 1.0 }
  ]);

  const alertas = detectarAlertasConcentracao(mes.instituicoes, 35);
  assert.equal(alertas.length, 1);
  assert.equal(alertas[0].instituicao, 'BTG');
  assert.equal(alertas[0].pesoCarteiraPct, 40);
  assert.equal(alertas[0].excessoPct, 5);

  const sim = simularImpactoTaxaAdmin({
    valorBase: 1_000_000,
    retornoBrutoAnualPct: 10,
    taxaAtualPct: 2.0,
    taxaNovaPct: 0.5,
    horizontes: [5, 10]
  });

  assert.equal(sim.projecoes.length, 2);
  assert.equal(sim.projecoes[0].anos, 5);
  assert.equal(sim.projecoes[1].anos, 10);
  assert.ok(sim.projecoes[0].economia > 0);
  assert.ok(sim.projecoes[1].economia > sim.projecoes[0].economia);
  assert.equal(
    sim.projecoes[1].economiaCents,
    sim.projecoes[1].saldoNovoCents - sim.projecoes[1].saldoAtualCents
  );

  // Casos extremos: valor zero e taxas iguais sem NaN
  const simZero = simularImpactoTaxaAdmin({
    valorBase: 0,
    retornoBrutoAnualPct: 10,
    taxaAtualPct: 2.0,
    taxaNovaPct: 0.5
  });
  assert.equal(simZero.projecoes[0].economia, 0);
  assert.ok(Number.isFinite(simZero.projecoes[0].saldoNovo));
});

test('@principle:P-003 Composição tributária calcula % e R$ Isento vs. Sujeito a Imposto em centavos/BigInt por tributação ou tipo de ativo', () => {
  const mes = consolidarMes(
    [
      {
        instituicao: 'Itaú',
        fundo: 'LCI 2028',
        classe: 'Pós fixado',
        tipoAtivo: 'Renda Fixa (Emissão Bancária, Crédito Privado, TPF)',
        tributacao: 'Isento',
        valor: 2_500_000.1,
        retornoPct: 1.0
      },
      {
        instituicao: 'BTG',
        fundo: 'CRI Inflação 2030',
        classe: 'Inflação',
        tipoAtivo: 'Isento',
        tributacao: 'Tributado',
        valor: 1_500_000.2,
        retornoPct: 1.1
      },
      {
        instituicao: 'XP',
        fundo: 'XP Macro FIM',
        classe: 'Multimercado',
        tipoAtivo: 'Fundos',
        tributacao: 'Tributado',
        valor: 4_000_000.0,
        retornoPct: 1.2
      },
      {
        instituicao: 'Safra',
        fundo: 'Safra Prev VGBL',
        classe: 'Pós fixado',
        tipoAtivo: 'Previdência',
        tributacao: 'VGBL',
        valor: 1_999_999.7,
        retornoPct: 1.05
      }
    ],
    { aliquotaIrPct: 15 }
  );

  assert.equal(isAtivoIsento({ tributacao: 'Isento' }), true);
  assert.equal(isAtivoIsento({ tributacao: 'Tributado', tipoAtivo: 'Isento' }), true);
  assert.equal(isAtivoIsento({ tributacao: 'Tributado', tipoAtivo: 'Renda Fixa Isenta' }), true);
  assert.equal(isAtivoIsento({ tributacao: 'VGBL', tipoAtivo: 'Previdência' }), false);

  const tax = mes.tributacaoResumo;
  assert.equal(tax.quantidadeIsentos, 2);
  assert.equal(tax.quantidadeTributaveis, 2);
  assert.equal(tax.patrimonioIsentoCents, 400_000_030);
  assert.equal(tax.patrimonioTributavelCents, 599_999_970);
  assert.equal(tax.patrimonioIsentoCents + tax.patrimonioTributavelCents, mes.patrimonioTotalCents);
  assert.ok(Math.abs(tax.isentoPct - 40.000003) < 1e-6);
  assert.ok(Math.abs(tax.tributavelPct - 59.999997) < 1e-6);
  assert.ok(Math.abs(tax.isentoPct + tax.tributavelPct - 100) < 1e-9);

  // Ativo marcado como isento via tipoAtivo também recebe Gross-Up
  const cri = mes.itens.find((i) => i.fundo === 'CRI Inflação 2030');
  assert.equal(cri.isento, true);
  assert.ok(cri.grossUpPct !== null && cri.grossUpPct > cri.retornoPct);

  // Carteira vazia retorna 0% / 0% sem NaN
  const vazio = calcularComposicaoTributaria([]);
  assert.equal(vazio.isentoPct, 0);
  assert.equal(vazio.tributavelPct, 0);
  assert.equal(vazio.patrimonioIsento, 0);
  assert.equal(vazio.patrimonioTributavel, 0);
});
