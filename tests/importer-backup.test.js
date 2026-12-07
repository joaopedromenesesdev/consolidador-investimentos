import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createPortfolioStore, DEFAULT_STORAGE_KEY } from '../src/domain/storage.js';
import { consolidarMes, consolidarAno } from '../src/domain/calculator.js';
import {
  parseTabularPortfolio,
  exportMonthToCsv,
  exportYearToCsv
} from '../src/domain/importer.js';

function createMemoryStorage(initial = null) {
  const map = new Map();
  if (initial !== null) {
    map.set(DEFAULT_STORAGE_KEY, JSON.stringify(initial));
  }
  return {
    getItem(key) {
      return map.has(key) ? map.get(key) : null;
    },
    setItem(key, value) {
      map.set(key, String(value));
    }
  };
}

test('@spec:AC-009 Retrocompatibilidade total do schema de ativos e persistência de campos enriquecidos', () => {
  const oldState = {
    activeClientId: 'cli_1',
    clients: [
      {
        id: 'cli_1',
        name: 'Cliente Antigo',
        years: {
          '2026': {
            '1': [
              { id: 'e1', instituicao: 'XP', fundo: 'XP Macro', valor: 500_000, retornoPct: 1.1 }
            ]
          }
        }
      }
    ]
  };

  const store = createPortfolioStore(createMemoryStorage(oldState));
  const migrated = store.getEntries('cli_1', 2026, 1)[0];

  assert.equal(migrated.classe, 'Fundos');
  assert.equal(migrated.tributacao, 'Tributado');
  assert.equal(migrated.regimeIrPrevidencia, null);
  assert.equal(migrated.taxaAdminPct, null);
  assert.equal(migrated.liquidez, '');
  assert.equal(migrated.movimentacaoLiquida, 0);

  const created = store.addEntry(2026, 1, {
    instituicao: 'Safra',
    fundo: 'Safra Prev Soberano',
    classe: 'Previdência',
    tributacao: 'VGBL',
    regimeIrPrevidencia: 'Regressivo',
    taxaAdminPct: 0.5,
    liquidez: 'D+5',
    movimentacaoLiquida: 25_000,
    valor: 300_000,
    retornoPct: 1.15
  });

  assert.equal(created.classe, 'Previdência');
  assert.equal(created.tributacao, 'VGBL');
  assert.equal(created.regimeIrPrevidencia, 'Regressivo');
  assert.equal(created.taxaAdminPct, 0.5);
  assert.equal(created.liquidez, 'D+5');
  assert.equal(created.movimentacaoLiquida, 25_000);
});

test('@spec:AC-011 Armazenamento de benchmarks mensais (CDI e IPCA) padrão e editáveis por Ano/Mês', () => {
  const adapter = createMemoryStorage();
  const store1 = createPortfolioStore(adapter);

  const defaultBench = store1.getBenchmark(2026, 1);
  assert.ok(Number.isFinite(defaultBench.cdiPct) && defaultBench.cdiPct > 0);
  assert.ok(Number.isFinite(defaultBench.ipcaPct));

  store1.setBenchmark(2026, 1, { cdiPct: 1.12, ipcaPct: 0.45 });
  assert.deepEqual(store1.getBenchmark(2026, 1), { cdiPct: 1.12, ipcaPct: 0.45 });

  const store2 = createPortfolioStore(adapter);
  assert.deepEqual(store2.getBenchmark(2026, 1), { cdiPct: 1.12, ipcaPct: 0.45 });
});

test('@spec:AC-015 Clonar lançamentos do último mês preenchido em 1 clique sem sobrescrever sem confirmação', () => {
  const store = createPortfolioStore(createMemoryStorage());
  const client = store.getActiveClient();

  store.addEntry(2026, 1, {
    instituicao: 'Safra',
    fundo: 'Safra Prev Soberano',
    classe: 'Previdência',
    tributacao: 'VGBL',
    taxaAdminPct: 0.5,
    valor: 1_000_000,
    retornoPct: 1.1
  });

  const cloned = store.clonePreviousMonth(2026, 2);
  assert.equal(cloned.cloned, true);
  assert.equal(cloned.sourceMonth, 1);
  assert.equal(cloned.count, 1);

  const fevEntries = store.getEntries(client.id, 2026, 2);
  const janEntries = store.getEntries(client.id, 2026, 1);
  assert.equal(fevEntries.length, 1);
  assert.notEqual(fevEntries[0].id, janEntries[0].id);
  assert.equal(fevEntries[0].classe, 'Previdência');
  assert.equal(fevEntries[0].taxaAdminPct, 0.5);

  // Sem overwrite=true, não sobrescreve mês já preenchido
  const blocked = store.clonePreviousMonth(2026, 2, { overwrite: false });
  assert.equal(blocked.cloned, false);
  assert.equal(blocked.reason, 'TARGET_NOT_EMPTY');
});

test('@spec:AC-016 Importador puro CSV/TSV, validação de linhas, backup JSON portátil e exportação CSV pt-BR', () => {
  const tsvFromExcel = [
    'Instituição\tFundo\tClasse\tValor\tRetorno%',
    'Safra\tKinea Alpes\tPrevidência\t1.500.000,00\t1,15%',
    'Itaú\tLCI 2028\tRenda Fixa\t500.000,00\t-0,40%',
    'LinhaInvalida\tSemValor\tFundos\tabc\t1,00%'
  ].join('\n');

  const parsed = parseTabularPortfolio(tsvFromExcel);
  assert.equal(parsed.delimiter, '\t');
  assert.equal(parsed.validEntries.length, 2);
  assert.equal(parsed.errors.length, 1);
  assert.equal(parsed.errors[0].line, 4);
  assert.equal(parsed.validEntries[0].instituicao, 'Safra');
  assert.equal(parsed.validEntries[0].classe, 'Previdência');
  assert.equal(parsed.validEntries[0].valor, 1_500_000);
  assert.equal(parsed.validEntries[0].retornoPct, 1.15);
  assert.equal(parsed.validEntries[1].retornoPct, -0.4);

  const csvSemicolon = 'BTG;BTG Selic;Renda Fixa;200.000,50;1,05';
  const parsedCsv = parseTabularPortfolio(csvSemicolon);
  assert.equal(parsedCsv.delimiter, ';');
  assert.equal(parsedCsv.validEntries.length, 1);
  assert.equal(parsedCsv.validEntries[0].valor, 200_000.5);

  // Backup JSON completo
  const store1 = createPortfolioStore(createMemoryStorage());
  store1.loadSamplePortfolio(2026, 1);
  store1.setBenchmark(2026, 1, { cdiPct: 1.08, ipcaPct: 0.39 });
  const backupJson = store1.exportBackupJson();

  const store2 = createPortfolioStore(createMemoryStorage());
  const importRes = store2.importBackupJson(backupJson);
  assert.equal(importRes.ok, true);
  assert.deepEqual(store2.getBenchmark(2026, 1), { cdiPct: 1.08, ipcaPct: 0.39 });
  assert.equal(store2.getEntries(store2.getActiveClient().id, 2026, 1).length, 8);

  assert.throws(() => store2.importBackupJson('{"invalid":true}'));

  // Exportação CSV pt-BR
  const consolidado = consolidarMes(store2.getEntries(store2.getActiveClient().id, 2026, 1), {
    cdiPct: 1.08,
    ipcaPct: 0.39,
    aliquotaIrPct: 15
  });
  const csvMonth = exportMonthToCsv(consolidado, { clientName: 'Demo', year: 2026, monthLabel: 'Janeiro' });
  assert.match(csvMonth, /Instituição;Fundo;Classe;/);
  assert.match(csvMonth, /Safra;Safra Prev Soberano;Previdência;/);

  const anual = consolidarAno(store2.getYearEntries(store2.getActiveClient().id, 2026), store2.getYearBenchmarks(2026));
  const csvYear = exportYearToCsv(anual, { clientName: 'Demo', year: 2026 });
  assert.match(csvYear, /Mês;Patrimônio Total/);
});

test('@spec:AC-018 Interface contém consolidado por classe, benchmarks, Raio-X inline, produtividade, alertas, simulador e @media print', () => {
  const html = fs.readFileSync(path.resolve('index.html'), 'utf8');
  const css = fs.readFileSync(path.resolve('src/styles.css'), 'utf8');

  assert.match(html, /id="classes-tbody"/);
  assert.match(html, /id="benchmark-cdi"/);
  assert.match(html, /id="benchmark-ipca"/);
  assert.match(html, /id="grossup-ir-select"/);
  assert.match(html, /id="xray-month-panel"/);
  assert.match(html, /id="xray-annual-panel"/);
  assert.match(html, /id="clone-prev-btn"/);
  assert.match(html, /id="importer-panel"/);
  assert.match(html, /id="backup-export-btn"/);
  assert.match(html, /id="backup-import-input"/);
  assert.match(html, /id="export-csv-month-btn"/);
  assert.match(html, /id="print-report-btn"/);
  assert.match(html, /id="previdencia-panel"/);
  assert.match(html, /id="concentration-limit-input"/);

  assert.match(css, /@media print/);
  assert.match(css, /#000000/);
  assert.match(css, /#222222/);
  assert.match(css, /tabular-nums/);
});
