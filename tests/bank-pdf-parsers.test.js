import test from 'node:test';
import assert from 'node:assert/strict';
import {
  detectBankReportType,
  parseBankPdfReport
} from '../src/domain/bank-pdf-parsers.js';
import { consolidarMes } from '../src/domain/calculator.js';
import { readPdfDocument } from '../src/pdf-reader.js';

function buildMinimalValidPdf(lines) {
  const ops = ['BT', '/F1 10 Tf'];
  let y = 760;
  for (const line of lines) {
    const escaped = String(line).replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
    ops.push(`1 0 0 1 40 ${y} Tm (${escaped}) Tj`);
    y -= 14;
  }
  ops.push('ET');
  const content = ops.join('\n');

  const parts = [];
  const offsets = [];
  const push = (s) => parts.push(Buffer.from(s, 'latin1'));
  const pos = () => parts.reduce((a, b) => a + b.length, 0);

  push('%PDF-1.4\n');
  offsets.push(pos()); push('1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n');
  offsets.push(pos()); push('2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n');
  offsets.push(pos()); push('3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >> endobj\n');
  offsets.push(pos()); push('4 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >> endobj\n');
  offsets.push(pos()); push(`5 0 obj << /Length ${content.length} >> stream\n${content}\nendstream endobj\n`);
  const xrefPos = pos();
  push('xref\n0 6\n0000000000 65535 f \n');
  for (const o of offsets) push(`${String(o).padStart(10, '0')} 00000 n \n`);
  push(`trailer << /Size 6 /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`);

  return new Uint8Array(Buffer.concat(parts));
}

const ITAU_PAGES = [
  {
    pageNumber: 1,
    lines: ['Posição de investimentos', 'Ag 40XX / CC XXX63-0', 'Novembro 2026']
  },
  {
    pageNumber: 3,
    lines: [
      'Resumo Financeiro 01/01',
      'Ag 40XX / CC XXX63-0',
      'Data da posição: 30/11/2026 / Data da rentabilidade: 30/11/2026',
      'Saldo bruto',
      'R$ 5.079.567,81',
      'Saldo líquido',
      'R$ 4.865.736,12',
      'Performance da carteira e principais índices de mercado',
      'Rentab. simulada Out/26 Nov/26 2025 2026 12 meses 24 meses 36 meses',
      'Carteira (%) 1,04% 0,88% 14,12% 11,78% 12,97% 28,57% 42,82%',
      'Inflação (%) 0,14 0,18 4,27 4,29 4,63 9,30 14,63',
      'CDI (%) 1,07 0,97 14,31 12,78 14,15 30,12 44,22'
    ]
  },
  {
    pageNumber: 5,
    lines: [
      'Detalhamento de Ativos 01/02',
      'Ag 40XX / CC XXX63-0',
      'Data da posição: 30/11/2026 / Data da rentabilidade: 30/11/2026',
      'Rentab. simulada',
      'Pós-fixado 3.748.557,92 - 73,80% - - -',
      // Simulate PDF.js 3-line stacked layout for first 2 rows, and single-line for remaining rows
      '1,05% 0,67% 14,58% 11,77% 13,12% 45,59%',
      'Flexprev Sinfonia Mm Cp Vgbl 1.263.211,82 1.168.301,94 24,87% - - -',
      'R$ 13.031,32 R$ 8.395,80 R$ 143.781,02 R$ 133.049,96 R$ 146.547,59 R$ 336.670,00',
      '0,92% 0,93% - 1,87% - 1,87%',
      'Itau Privilege Rf Referenciado Di Vgbl 1.159.508,19 1.127.778,51 22,83% - - -',
      'R$ 10.521,57 R$ 10.714,31 R$ 21.235,88 R$ 21.235,88',
      'CDB VIACERTACFI DI 06 2027 235.003,17 224.502,70 4,63% 25/06/2024 - 25/06/2027 1,23% 1,12% 16,63% 14,53% 16,14% 42,06%',
      'CDB AGIBANKBC DI 12 2027 220.754,89 209.541,66 4,35% 19/12/2023 - 20/12/2027 1,23% 1,11% 16,38% 14,15% 15,75% 50,00%',
      '1,19% 1,08% 16,13% 14,38% 15,94% 33,03%',
      'LCA CNHCAPITALBM DI 12 2027 203.935,13 203.935,13 4,01% 26/12/2024 - 27/12/2027',
      'R$ 2.036,64 R$ 1.860,53 R$ 21.710,36 R$ 22.017,15 R$ 24.100,71 R$ 43.935,13',
      'CDB-DI ITAU CDI 100,00 08 2031 186.390,51 185.443,15 3,67% 23/09/2026 100,00% 28/08/2031 1,07% 0,97% 2,31% 2,31%',
      'Itau Index Simples Selic Rf Vgbl 186.418,97 180.356,12 3,67% - - - 0,49% 0,94% 1,44% 1,44%',
      'CDB MERCANBRBM DI 12 2028 152.080,59 144.268,51 2,99% 20/12/2023 - 20/12/2028 1,25% 1,13% 16,86% 15,04% 16,67% 52,00%',
      '(54901) ACTIVE FIX ALL RF CP 132.829,65 132.819,88 2,61% - - - 0,99% 0,82% 14,59% 11,74% 13,18% 39,43%',
      'CDB-DI ITAU CDI 100,00 06 2030 8.425,00 8.175,63 0,17% 16/07/2025 100,00% 21/06/2030 1,07% 0,97% 6,72% 12,78% 14,15% 20,36%',
      'Renda Fixa Ativo 561.077,46 - 11,05% - - -',
      'Itau Sulamerica Prestige Rf Cp Vgbl 561.077,46 539.468,54 11,05% - - - 0,97% 0,88% 13,87% 12,27% 13,58% 34,59%'
    ]
  },
  {
    pageNumber: 6,
    lines: [
      'Detalhamento de Ativos 02/02',
      'Prefixado 421.664,40 - 8,30% - - -',
      'CDB C6CONSIGNADOBM 06 2029 223.734,87 215.074,64 4,40% 25/06/2024 - 25/06/2029 1,03% 0,93% 13,10% 10,45% 11,64% 33,24%',
      'CDB ANDBANKBM 12 2028 197.929,53 189.541,87 3,90% 26/12/2024 - 26/12/2028 1,22% 1,10% 15,60% 13,95% 15,40% 31,95%',
      'Inflação 223.969,79 - 4,41% - - -',
      'CDB FIBRABM IPCA 06 2029 223.969,79 215.874,33 4,41% 25/06/2024 - 25/06/2029 1,33% 0,67% 11,95% 10,17% 11,07% 30,54%',
      'Internacional 124.298,24 - 2,45% - - -',
      'COE SP 500 GANHO GARANTI ITAU 07 2029 124.298,24 120.653,51 2,45% 26/06/2024 - 06/07/2029 0,75% 0,68% 9,40% 8,43% 9,28% 24,30%'
    ]
  },
  {
    pageNumber: 7,
    lines: [
      'Extrato',
      'Movimentações no mês',
      '30/11/2026 Resgate por come-cotas no fundo ACTIVE FIX ALL RF CP (54901) Resgate R$ 1.238,24'
    ]
  }
];

const XP_PAGES = [
  {
    pageNumber: 2,
    lines: [
      'PATRIMÔNIO TOTAL BRUTO:',
      'R$ 3.280.680,36',
      'Referências (%) Mês Ano 12M 24M',
      'CDI 0,97% 12,78% 14,15% 30,12%',
      'IPCA 0,34% 4,45% 4,80% 9,47%',
      'A rentabilidade desta página contempla gross up (ajuste que equaliza rentabilidade de ativos isentos e tributados) para ativos de Renda Fixa.',
      'XPerformance - Relatório de Investimentos Data de referência: 30/11/2026'
    ]
  },
  {
    pageNumber: 7,
    lines: [
      'POSIÇÃO DETALHADA DOS ATIVOS',
      'Estratégias Saldo Bruto Qtd. %Aloc. Rent. %CDI Rent. %CDI Rent. %CDI',
      'Pós Fixado R$ 3.280.680,36 - 100,00% 0,87% 89,28% 13,24% 103,61% 30,41% 100,99%',
      'Riza Lotus Prev Xp Seg Fic Fim Cp R$ 1.763.998,40 959649.79 53,77% 0,95% 97,85% 13,15% 102,93% 29,81% 98,98%',
      'Trend Pós-Fixado XP Seg Prev FIC FIRF R$ 327.440,34 171203.64 9,98% 0,93% 96,18% 12,50% 97,82% 14,72% 97,45%',
      'Vrb Advisory Rf Prev Fundo De Investimento R$ 1.189.241,62 781166.97 36,25% 0,71% 72,81% 11,90% 93,14% 26,53% 95,80%',
      'Multimercado Crédito Privado',
      'XPerformance - Relatório de Investimentos Data de referência: 30/11/2026 06'
    ]
  }
];

const SANTANDER_BOOK_PAGES = [
  {
    pageNumber: 1,
    lines: ['BOOK DE INVESTIMENTOS', 'CLIENTE:', 'CLIENTE EXEMPLO PRIVATE', 'Gerado em: 09/12/2026 - 17:06', 'Santander']
  },
  {
    pageNumber: 3,
    lines: [
      'Book de Investimentos | Resumo da Posição',
      'Patrimônio',
      'R$ 4.762.121,60',
      'Data de referência: 11/2026'
    ]
  },
  {
    pageNumber: 4,
    lines: [
      'Book de Investimentos | Rentabilidade por Classe de Ativos',
      'INFRA CDI R$ 567.530,27 -1,13% 5,93% 41,88% 28/09/2023',
      'CDB DI SANTANDER - CDI - 13/08/2029 R$ 63.786,31 0,97% 14,15% 18,12% 02/09/2025',
      'CDB DI SANTANDER - CDI - 10/06/2030 R$ 158.328,54 0,97% - 5,55% 30/06/2026',
      'CDB DI SANTANDER - CDI - 06/10/2031 R$ 50.922,35 0,97% - 1,84% 06/10/2026',
      'CDB DI SANTANDER - CDI - 31/10/2028 R$ 17.374,66 0,97% 14,15% 30,50% 19/11/2024',
      'CDB DI SANTANDER - CDI - 12/03/2029 R$ 100.147,71 0,97% 14,15% 25,18% 31/03/2025',
      'CDB DI SANTANDER - CDI - 22/05/2028 R$ 245.333,77 0,97% 14,15% 22,68% 27/05/2025',
      'CDB DI SANTANDER - CDI - 29/05/2029 R$ 47.904,67 0,97% 14,15% 19,76% 29/07/2025',
      'LCI DI SANTANDER - CDI - 22/01/2029 R$ 121.740,54 1,04% - 12,67% 23/01/2026',
      'LCI DI SANTANDER - CDI - 01/06/2027 R$ 126.128,99 1,03% - 7,08% 01/06/2026',
      'R$ 1.499.197,81 - - -',
      'CRED PRIV VINTAGE CIC R$ 671.067,75 0,91% 14,04% 62,91% 02/01/2023',
      'DEBÊNTURES - NEOE16 - IPCA - 7,32% - 1',
      '5/06/2029 R$ 119.598,80 0,85% - 5,88% 01/06/2026',
      'CRA - CRA02300SPD - PRE - 13,20% - 17/0',
      '6/2030 R$ 100.443,78 1,11% 29,47% 64,72% 14/12/2023',
      'R$ 891.110,33 - - -',
      'ACESSO KAPITALO K10 PREV II MM - CIC DE R$ 0,00 -1,81% - -0,68% 16/01/2026',
      'SANTANDER PREV TÍTULOS PÚBLICOS ADV',
      'ANCED R$ 342.514,54 0,28% - 0,28% 19/11/2026',
      'R$ 342.514,54 - - -'
    ]
  },
  {
    pageNumber: 5,
    lines: [
      'Book de Investimentos | Rentabilidade por Classe de Ativos',
      'BENCHMARKING',
      'Índices 06/26 07/26 08/26 09/26 10/26 11/26 Ano (YTD) 12 Meses',
      'CDI 1,12% 1,21% 1,09% 1,08% 1,07% 0,96% 12,77% 14,15%',
      'IPCA 0,15% 0,07% -0,31% 0,81% 0,13% 0,34% 4,45% 4,79%'
    ]
  },
  {
    pageNumber: 6,
    lines: [
      'Book de Investimentos | Posição Detalhada de Produtos',
      'PREVIDÊNCIA',
      'Produto',
      'SANTANDER PREV AD 23/11/2026 R$ 1.922.321,16 R$ 1.782.346,58 REGRESSIVA -',
      'VANCED DI TÍTULOS P',
      'Produto',
      'SANTANDER PREV AD 17/11/2026 R$ 343.665,94 R$ 337.116,05 PROGRESSIVA -',
      'VANCED DI TÍTULOS P',
      'Produto',
      'SANTANDER PREV AD 17/11/2026 R$ 99.523,56 R$ 99.523,56 PROGRESSIVA -',
      'VANCED DI TÍTULOS P'
    ]
  },
  {
    pageNumber: 9,
    lines: [
      'Book de Investimentos | Evolução Patrimonial',
      'Referência: 11/2026',
      'Saldo Bruto em 11/2026 R$ 2.732.822,68'
    ]
  },
  {
    pageNumber: 10,
    lines: [
      'Para fins de apuração da Rentabilidade, os saldos dos ativos LCI, LCA, CRI, CRA, LIG, FII são simulados como se a alíquota de 15% de Imposto de Renda fosse incidente'
    ]
  }
];

const SANTANDER_CORRETORA_PAGES = [
  {
    pageNumber: 1,
    lines: ['Santander | Corretora', 'Cliente Exemplo Private', 'Período de análise: 17/01/2025 a 08/12/2026']
  },
  {
    pageNumber: 2,
    lines: [
      'Patrimônio total',
      'R$ 202.725,55',
      'Saldo investido',
      'R$ 197.767,20',
      'Disponível para investir',
      'R$ 4.958,35'
    ]
  },
  {
    pageNumber: 8,
    lines: [
      'Rentabilidade vs CDI',
      '2026',
      'Carteira 0,00% 0,00% -0,38% 2,55% -0,74% -2,20% 0,12% -0,25% 3,67% -2,11% 3,89% -0,31% 4,11% 4,11%',
      'CDI 0,00% 0,00% 1,21% 1,09% 1,07% 1,12% 1,22% 1,09% 1,08% 1,07% 1,02% 0,20% 10,66% 10,66%'
    ]
  },
  {
    pageNumber: 9,
    lines: [
      'Composição de produtos da sua carteira',
      'Inflação 100,00%',
      'TESOURO IPCA+ COM JUROS SEMESTRAIS 2040 4,51% - 100,00% R$ 197.767,20',
      'Saldo investido: 100,00% R$ 197.767,20'
    ]
  }
];

const BTG_PAGES = [
  {
    pageNumber: 1,
    lines: ['Extrato da Conta Investimento', 'CLIENTE EXEMPLO PRIVATE', 'Conta investimento 000000001', 'Período de 01/11/26 a 30/11/26']
  },
  {
    pageNumber: 3,
    lines: [
      'Sumário - Distribuição em 30/11/26',
      'Total 4.379.704,10 4.370.181,01 7.385.104,57 7.367.870,13'
    ]
  },
  {
    pageNumber: 4,
    lines: [
      'Fundo de Investimento - Posição - Portfólio de fundos',
      'BTG Apolo II FICFIDC RL - Classe CNPJ: 60.571.986/0001-81 - Cód. Subclasse: P248W1756161156',
      '30/11/26 350.440,59 285,76407727 1.283,04805317 366.649,05 1.783,98 - 364.865,07 3.711,38',
      'Total em fundos 366.649,05 1.783,98 - 364.865,07 3.711,38',
      // Detalhamento must NOT be duplicated
      'Fundo de Investimento - Detalhamento - BTG Apolo II FICFIDC RL',
      '04/09/26 277,39538264 1.240,40727256 344.083,25 355.911,61 1.774,25 - 354.137,36'
    ]
  },
  {
    pageNumber: 5,
    lines: [
      'Fundo de Investimento - Rentabilidade',
      'BTG Apolo II FICFIDC RL CDI 1,24 0,97 14,94 12,78 16,61 14,15',
      'Renda fixa - Posição - CDB',
      'BANCO ORIGINAL S/A CDB-CDB12694ESM 23/01/26 23/01/30 Não - - 14,33% a.a. 145,0 1.118,658767 162.205,52 3.441,10 - 158.764,42',
      'BANCO PINE S/A CDB-CDB12694LG7 23/01/26 23/01/30 Não - - 14,25% a.a. 100,0 1.118,003325 111.800,33 2.360,06 - 109.440,27',
      'PICPAY BANK - BANCO CDB-',
      '23/01/26 23/01/30 Não - - 14,49% a.a. 145,0 1.119,969426 162.395,56 3.479,11 - 158.916,45',
      'MULTIPLO S.A. CDB12694GI6',
      '436.401,41 9.280,27 - 427.121,14'
    ]
  },
  {
    pageNumber: 6,
    lines: [
      'Renda fixa - Posição - CRA',
      'COOXUPÃ‰ CRA-CRA024007KA 15/07/24 15/07/31 Não - - CDI + 1,10% 190,0 1.043,797969 198.321,61 - - 198.321,61',
      'MARFRIG CRA-CRA024009Q4 15/10/24 16/10/34 Não - - IPCA + 7,50% 108,0 777,203976 83.938,02 - - 83.938,02',
      'NEOMILLE CRA-CRA021005W1 17/04/22 17/04/29 Não - - IPCA + 6,05% 316,0 1.165,481891 368.292,27 - - 368.292,27',
      'SLC AGRÍCOLA CRA-CRA0240066J 24/06/24 15/07/31 Não - - IPCA + 6,75% 200,0 1.032,662584 206.532,51 - - 206.532,51',
      'VALE DO TIJUCO AÇÚCAR E ÁLCOOL CRA-CRA0240099E 15/10/24 16/10/34 Não - - CDI + 1,55% 107,0 953,975760 102.075,40 - - 102.075,40',
      'VERA CRUZ AGROPECUÁRIA CRA-CRA024009VN 31/10/24 06/10/32 Não - - IPCA + 7,61% 108,0 1.082,441519 116.903,68 - - 116.903,68',
      'ZAMP CRA-CRA024001QA 15/02/24 15/02/29 Não - - IPCA + 7,30% 126,0 1.100,830287 138.704,61 - - 138.704,61',
      '1.214.768,10 - - 1.214.768,10',
      'Renda fixa - Posição - CRI',
      'CASHME CRI-24I2428437 15/09/24 15/09/31 Não - - IPCA + 7,57% 106,0 772,323376 81.866,27 - - 81.866,27'
    ]
  },
  {
    pageNumber: 7,
    lines: [
      'Renda fixa - Posição - Debênture',
      'COMPANHIA PAULISTA DE FORCA E LUZ DEB-PALFB6 15/02/25 15/02/35 Não - - IPCA + 6,81% 28,0 1.087,459043 30.448,85 - - 30.448,85',
      'ISA ENERGIA BRASIL S.A. DEB-TRPLA7 15/10/24 15/10/36 Não - - IPCA + 6,71% 107,0 1.137,223301 121.682,89 - - 121.682,89',
      'ISA ENERGIA BRASIL S.A. DEB-ISAEB8 15/03/25 15/03/33 Não - - IPCA + 6,94% 29,0 1.067,319782 30.952,27 - - 30.952,27',
      'LOCALIZA RENT A CAR SA DEB-LCAMD3 15/04/22 15/04/29 Não - - IPCA + 7,21% 200,0 1.177,998539 235.599,70 5.339,95 - 230.259,75',
      'MOTIVA INFRAESTRUTURA DE MOBILIDADE S.A. DEB-CCROB6 15/01/22 15/01/36 Não - - IPCA + 6,81% 25,0 1.190,861418 29.771,53 - - 29.771,53',
      'MRS LOGISTICA S/A DEB-MRSAA2 15/09/24 15/09/34 Não - - IPCA + 6,72% 29,0 1.025,657575 29.744,06 - - 29.744,06',
      'PRIO FORTE S.A. DEB-PEJA11 15/08/22 15/08/32 Não - - IPCA + 7,80% 117,0 1.201,937045 140.626,63 - - 140.626,63',
      'TRSP - TERMINAL DE REGASEIFICACAO DE GNL DE SAO PAULO S.A DEB-TRRG12 15/01/25 15/01/33 Não - - IPCA + 6,96% 28,0 1.106,339653 30.977,51 - - 30.977,51',
      'Renda fixa - Posição - NTNB-P',
      'BACEN-BANCO CENTRAL DO BRASIL - RJ NTNB-P 09/03/10 15/05/35 Não - - IPCA + 7,38% 75,0 2.636,532156 197.739,91 190,73 639,51 196.909,67',
      // Detalhamento & Consolidada must be completely ignored!
      'Renda fixa - Detalhamento - CDB | BANCO ORIGINAL S/A',
      'CDB-CDB12694ESM 23/01/26 23/01/30 23/01/26 Não - - 14,33% a.a. 145,0 1.000,0000 145.000,00 1.118,658767 162.205,52 3.441,10 - 158.764,42',
      'Renda fixa - Posição Consolidada Por Emissor',
      'BANCO ORIGINAL S/A 162.205,52'
    ]
  },
  {
    pageNumber: 16,
    lines: [
      'Previdência Individual - Plano - 352101/VGBL',
      '352101 VGBL 15414.900506/2018-63 22/12/25 Renda Mensal Vitalícia PROGRESSIVO',
      'Previdência Individual - Posição - 352101/VGBL',
      'BTG PACT TESOURO SELIC PREV FI RF REF DI 29.078.039/0001-03 30/11/26 160.803,54345402 2,10949551 339.214,35',
      'Previdência Individual - Plano - 356866/VGBL',
      '356866 VGBL 15414.900506/2018-63 06/01/26 Renda Mensal Vitalícia PROGRESSIVO',
      'Previdência Individual - Posição - 356866/VGBL',
      'KINEA ALPES PREV BTG FC FI RF 55.019.754/0001-85 30/11/26 253.144,46989493 1,32084149 334.363,72',
      'Previdência Individual - Plano - 422066/VGBL',
      '422066 VGBL 15414.900506/2018-63 21/09/26 Renda Mensal Vitalícia REGRESSIVO',
      'Previdência Individual - Posição - 422066/VGBL',
      'BTG PACT TESOURO SELIC PREV FI RF REF DI 29.078.039/0001-03 30/11/26 142.672,92540464 2,10949551 300.967,90',
      'Previdência Individual - Plano - 422068/VGBL',
      '422068 VGBL 15414.900506/2018-63 21/09/26 Renda Mensal Vitalícia REGRESSIVO',
      'Previdência Individual - Posição - 422068/VGBL',
      'BTG PACT TESOURO SELIC PREV FI RF REF DI 29.078.039/0001-03 30/11/26 121.174,15900199 2,10949551 255.616,34',
      'Previdência Individual - Plano - 422070/VGBL',
      '422070 VGBL 15414.900506/2018-63 10/09/26 Renda Mensal Vitalícia PROGRESSIVO',
      'Previdência Individual - Posição - 422070/VGBL',
      'BTG PACT TESOURO SELIC PREV FI RF REF DI 29.078.039/0001-03 30/11/26 367.512,89095587 2,10949551 775.266,79',
      'Previdência Individual - Plano - 422071/VGBL',
      '422071 VGBL 15414.609954/2020-40 21/09/26 Renda Mensal Vitalícia REGRESSIVO',
      'Previdência Individual - Posição - 422071/VGBL',
      'BTG CORP PLUS PREV FC RF 41.801.819/0001-35 30/11/26 181.259,44701759 1,86608795 338.246,07',
      'Previdência Individual - Plano - 422324/VGBL',
      '422324 VGBL 15414.900506/2018-63 11/09/26 Renda Mensal Vitalícia PROGRESSIVO',
      'Previdência Individual - Posição - 422324/VGBL',
      'BTG PACT TESOURO SELIC PREV FI RF REF DI 29.078.039/0001-03 30/11/26 169.751,99881513 2,10949551 358.091,08',
      'Previdência Individual - Plano - 422323/VGBL',
      '422323 VGBL 15414.900506/2018-63 23/09/26 Renda Mensal Vitalícia REGRESSIVO',
      'Previdência Individual - Posição - 422323/VGBL',
      'BTG PACT TESOURO SELIC PREV FI RF REF DI 29.078.039/0001-03 30/11/26 236.891,76235386 2,10949551 499.722,11',
      'Previdência Individual - Plano - 422322/VGBL',
      '422322 VGBL 15414.900506/2018-63 21/09/26 Renda Mensal Vitalícia PROGRESSIVO',
      'Previdência Individual - Posição - 422322/VGBL',
      'BTG PACT TESOURO SELIC PREV FI RF REF DI 29.078.039/0001-03 30/11/26 53.000,1558195 2,10949551 111.803,59',
      'Previdência Individual - Plano - 422325/VGBL',
      '422325 VGBL 15414.900506/2018-63 21/09/26 Renda Mensal Vitalícia REGRESSIVO',
      'Previdência Individual - Posição - 422325/VGBL',
      'BTG PACT TESOURO SELIC PREV FI RF REF DI 29.078.039/0001-03 30/11/26 149.383,34194701 2,10949551 315.123,49',
      'Previdência Individual - Plano - 441874/VGBL',
      '441874 VGBL 15414.900506/2018-63 24/11/26 Renda Mensal Vitalícia PROGRESSIVO',
      'Previdência Individual - Posição - 441874/VGBL',
      'BTG PACT TESOURO SELIC PREV FI RF REF DI 29.078.039/0001-03 30/11/26 52.904,39123958 2,10949551 111.601,58',
      'Previdência Individual - Plano - 441875/VGBL',
      '441875 VGBL 15414.609954/2020-40 17/11/26 Renda Mensal Vitalícia PROGRESSIVO',
      'Previdência Individual - Posição - 441875/VGBL',
      'BTG PACTUAL REFERENCE TS SELIC FI RF 55.275.422/0001-61 30/11/26 270.137,93183285 1,26786966 342.499,69'
    ]
  },
  {
    pageNumber: 21,
    lines: [
      'Previdência Individual - Rentabilidade',
      'BTG PACT TESOURO SELIC PREV FI RF REF DI CDI 0,96 0,97 12,82 12,78 14,21 14,15',
      'KINEA ALPES PREV BTG FC FI RF CDI 0,87 0,97 11,69 12,78 13,06 14,15',
      'BTG CORP PLUS PREV FC RF CDI 0,38 0,97 12,64 12,78 13,85 14,15',
      'BTG PACTUAL REFERENCE TS SELIC FI RF CDI 0,93 0,97 12,45 12,78 13,81 14,15'
    ]
  },
  {
    pageNumber: 23,
    lines: [
      'Renda variável - Posição - Fundos Listados',
      'COPN11 FIP COPN CI FIP 500 33,54 - 16.770,00',
      'Total em Fundos Listados R$ 16.770,00'
    ]
  },
  {
    pageNumber: 24,
    lines: [
      'Valores em trânsito - Previdência',
      '02/12/26 Portabilidade de Entrada 338.589,68',
      'Total 338.589,68'
    ]
  }
];

test('Parser dedicado Itaú extrai 15 ativos batendo R$ 5.079.567,81 no centavo, reverte gross-up simulado e captura benchmarks/movimentações', () => {
  assert.equal(detectBankReportType(ITAU_PAGES).type, 'itau');
  const res = parseBankPdfReport(ITAU_PAGES);

  assert.equal(res.bankType, 'itau');
  assert.equal(res.instituicao, 'Itaú');
  assert.equal(res.refMonth, 11);
  assert.equal(res.refYear, 2026);
  assert.equal(res.benchmarks.cdiPct, 0.97);
  assert.equal(res.benchmarks.ipcaPct, 0.18);
  assert.equal(res.entries.length, 15);
  assert.equal(res.subtotal, 5_079_567.81);
  assert.equal(res.checksum.matched, true);

  // Stacked 3-line Flexprev row
  assert.equal(res.entries[0].fundo, 'Flexprev Sinfonia Mm Cp Vgbl');
  assert.equal(res.entries[0].retornoPct, 0.67);
  assert.equal(res.entries[0].tributacao, 'VGBL');

  // LCA exempt gross-up reverted from R$ gain (1860.53 / (203935.13 - 1860.53) = 0.9207%)
  const lca = res.entries.find((e) => e.fundo.includes('LCA CNHCAPITALBM'));
  assert.equal(lca.tributacao, 'Isento');
  assert.ok(lca.retornoPct > 0.9 && lca.retornoPct < 0.94);

  // Movement linked from Extrato page
  const activeFix = res.entries.find((e) => e.fundo.includes('ACTIVE FIX'));
  assert.equal(activeFix.movimentacaoLiquida, -1238.24);

  // COE classified as Alternativos
  const coe = res.entries.find((e) => e.fundo.includes('COE SP 500'));
  assert.equal(coe.classe, 'Alternativos/Hedge');
  assert.equal(coe.tipoAtivo, 'Alternativos (FIIs, Estruturadas, COE, Cripto)');
});

test('Parser dedicado XP / Davos (XPerformance) extrai 3 ativos batendo R$ 3.280.680,36, junta nome quebrado e pega retorno do Mês Atual', () => {
  assert.equal(detectBankReportType(XP_PAGES).type, 'xp');
  const res = parseBankPdfReport(XP_PAGES);

  assert.equal(res.bankType, 'xp');
  assert.equal(res.instituicao, 'XP');
  assert.equal(res.refDate, '30/11/2026');
  assert.equal(res.benchmarks.cdiPct, 0.97);
  assert.equal(res.benchmarks.ipcaPct, 0.34);
  assert.equal(res.entries.length, 3);
  assert.equal(res.subtotal, 3_280_680.36);
  assert.equal(res.checksum.matched, true);
  assert.deepEqual(
    res.entries.map((e) => e.retornoPct),
    [0.95, 0.93, 0.71]
  );
  assert.equal(
    res.entries[2].fundo,
    'Vrb Advisory Rf Prev Fundo De Investimento Multimercado Crédito Privado'
  );
});

test('Parser dedicado Santander Book reconcilia Pág. 4 (11/2026) com Págs. 6-8 (Previdências recém-contratadas) e alerta divergência', () => {
  assert.equal(detectBankReportType(SANTANDER_BOOK_PAGES).type, 'santander_book');
  const res = parseBankPdfReport(SANTANDER_BOOK_PAGES);

  assert.equal(res.bankType, 'santander_book');
  assert.equal(res.instituicao, 'Santander');
  assert.equal(res.clientName, 'CLIENTE EXEMPLO PRIVATE');
  assert.equal(res.refMonth, 11);
  assert.equal(res.refYear, 2026);
  assert.equal(res.benchmarks.cdiPct, 0.96);
  assert.equal(res.benchmarks.ipcaPct, 0.34);

  // 14 active items from Pass A + 2 unmatched newly contracted Previdência plans from Pass B = 16 items
  assert.equal(res.entries.length, 16);

  // Matched previdência got Progressivo from Pass B
  const prevMatched = res.entries.find((e) => e.valor === 342_514.54);
  assert.ok(prevMatched);
  assert.equal(prevMatched.retornoPct, 0.28);
  assert.equal(prevMatched.regimeIrPrevidencia, 'Progressivo');

  // Unmatched 1.922.321,16 Regressivo plan included with retornoInferido=true
  const prevNew = res.entries.find((e) => e.valor === 1_922_321.16);
  assert.ok(prevNew);
  assert.equal(prevNew.regimeIrPrevidencia, 'Regressivo');
  assert.equal(prevNew.retornoInferido, true);
  assert.ok(res.warnings.some((w) => w.includes('2 produto(s)')));
});

test('Parser dedicado Santander Corretora (Toro) extrai ativo + Caixa batendo R$ 202.725,55 e alerta data parcial', () => {
  assert.equal(detectBankReportType(SANTANDER_CORRETORA_PAGES).type, 'santander_corretora');
  const res = parseBankPdfReport(SANTANDER_CORRETORA_PAGES);

  assert.equal(res.bankType, 'santander_corretora');
  assert.equal(res.instituicao, 'Santander Corretora');
  assert.equal(res.refMonth, 11);
  assert.equal(res.refYear, 2026);
  assert.equal(res.entries.length, 2);
  assert.equal(res.subtotal, 202_725.55);
  assert.equal(res.checksum.matched, true);
  assert.equal(res.entries[0].retornoPct, 3.89);
  assert.equal(res.entries[0].classe, 'Inflação');
  assert.equal(res.entries[1].classe, 'Caixa');
  assert.equal(res.entries[1].valor, 4_958.35);
  assert.ok(res.warnings.some((w) => w.includes('08/12/2026')));
});

test('Parser dedicado BTG Pactual (Pace) extrai 35 posições batendo R$ 7.385.104,57 no centavo sem duplicar Detalhamento/Consolidada', () => {
  assert.equal(detectBankReportType(BTG_PAGES).type, 'btg');
  const res = parseBankPdfReport(BTG_PAGES);

  assert.equal(res.bankType, 'btg');
  assert.equal(res.instituicao, 'BTG');
  assert.equal(res.clientName, 'CLIENTE EXEMPLO PRIVATE');
  assert.equal(res.refMonth, 11);
  assert.equal(res.refYear, 2026);
  assert.equal(res.benchmarks.cdiPct, 0.97);
  assert.equal(res.entries.length, 35);
  assert.equal(res.subtotal, 7_385_104.57);
  assert.equal(res.checksum.matched, true);

  // Fundo with monthly return 1,24%
  const apolo = res.entries.find((e) => e.fundo.includes('BTG Apolo II'));
  assert.equal(apolo.valor, 366_649.05);
  assert.equal(apolo.retornoPct, 1.24);
  assert.equal(apolo.retornoInferido, false);

  // CRA mojibake fixed + Isento
  const cooxupe = res.entries.find((e) => e.fundo.includes('COOXUPÉ'));
  assert.ok(cooxupe);
  assert.equal(cooxupe.tributacao, 'Isento');
  assert.equal(cooxupe.classe, 'Pós fixado');

  // Debênture incentivada (IR='-') -> Isento vs Localiza (IR=5.339,95) -> Tributado
  const cpfl = res.entries.find((e) => e.fundo.includes('PALFB6'));
  assert.equal(cpfl.tributacao, 'Isento');
  assert.equal(cpfl.classe, 'Inflação');
  const localiza = res.entries.find((e) => e.fundo.includes('LCAMD3'));
  assert.equal(localiza.tributacao, 'Tributado');

  // Previdência with Regime IR and monthly return
  const kineaPrev = res.entries.find((e) => e.fundo.includes('KINEA ALPES'));
  assert.equal(kineaPrev.tributacao, 'VGBL');
  assert.equal(kineaPrev.regimeIrPrevidencia, 'Progressivo');
  assert.equal(kineaPrev.retornoPct, 0.87);

  // Valores em Trânsito flagged with warning
  const transit = res.entries.find((e) => e.emTransito);
  assert.ok(transit);
  assert.equal(transit.valor, 338_589.68);
  assert.ok(res.warnings.some((w) => w.includes('Valores em Trânsito')));
});

test('@principle:P-003 Consolidação ponta a ponta dos 5 relatórios bancários + leitura real via PDF.js local', async () => {
  // 1) Verify PDF.js local reader extracts real PDF binary and feeds directly into parseBankPdfReport
  const xpBinaryPdf = buildMinimalValidPdf([
    'PATRIMONIO TOTAL BRUTO:',
    'R$ 1.763.998,40',
    'POSICAO DETALHADA DOS ATIVOS',
    'Pós Fixado R$ 1.763.998,40 - 100,00% 0,95% 97,85%',
    'Riza Lotus Prev Xp Seg Fic Fim Cp R$ 1.763.998,40 959649.79 100,00% 0,95% 97,85% 13,15% 102,93%',
    'XPerformance - Relatorio de Investimentos Data de referencia: 30/11/2026'
  ]);
  const doc = await readPdfDocument(xpBinaryPdf);
  assert.equal(doc.engine, 'pdfjs');
  const parsedFromBin = parseBankPdfReport(doc.pages);
  assert.equal(parsedFromBin.bankType, 'xp');
  assert.equal(parsedFromBin.entries.length, 1);
  assert.equal(parsedFromBin.subtotal, 1_763_998.4);
  assert.equal(parsedFromBin.entries[0].retornoPct, 0.95);

  // 2) Consolidate all 5 parsed reports together
  const allEntries = [
    ...parseBankPdfReport(ITAU_PAGES).entries,
    ...parseBankPdfReport(XP_PAGES).entries,
    ...parseBankPdfReport(SANTANDER_BOOK_PAGES).entries,
    ...parseBankPdfReport(SANTANDER_CORRETORA_PAGES).entries,
    ...parseBankPdfReport(BTG_PAGES).entries
  ];

  const consolidado = consolidarMes(allEntries, { cdiPct: 0.97, ipcaPct: 0.34, aliquotaIrPct: 15 });
  assert.equal(consolidado.instituicoes.length, 5);
  assert.equal(consolidado.itens.length, 71);
  // 5.079.567,81 + 3.280.680,36 + (2.732.822,68 + 1.922.321,16 + 99.523,56) + 202.725,55 + 7.385.104,57 = 20.702.745,69
  assert.equal(consolidado.patrimonioTotal, 20_702_745.69);
  assert.equal(
    consolidado.tributacaoResumo.patrimonioIsentoCents +
      consolidado.tributacaoResumo.patrimonioTributavelCents,
    consolidado.patrimonioTotalCents
  );
});
