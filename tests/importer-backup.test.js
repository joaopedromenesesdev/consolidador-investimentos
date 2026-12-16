import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createPortfolioStore, DEFAULT_STORAGE_KEY } from '../src/domain/storage.js';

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
  assert.equal(migrated.tipoAtivo, '');
  assert.equal(migrated.tributacao, 'Tributado');
  assert.equal(migrated.regimeIrPrevidencia, null);
  assert.equal(migrated.taxaAdminPct, null);
  assert.equal(migrated.liquidez, '');
  assert.equal(migrated.movimentacaoLiquida, 0);

  const created = store.addEntry(2026, 1, {
    instituicao: 'Safra',
    fundo: 'Safra Prev Soberano',
    classe: 'Pós fixado',
    tipoAtivo: 'Previdência',
    tributacao: 'VGBL',
    regimeIrPrevidencia: 'Regressivo',
    taxaAdminPct: 0.5,
    liquidez: 'D+5',
    movimentacaoLiquida: 25_000,
    valor: 300_000,
    retornoPct: 1.15
  });

  assert.equal(created.classe, 'Pós fixado');
  assert.equal(created.tipoAtivo, 'Previdência');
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

test('@spec:AC-015 Copiar lançamentos do último mês preenchido em 1 clique sem sobrescrever sem confirmação', () => {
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

  const prevInfo = store.findPreviousFilledMonth(2026, 2);
  assert.deepEqual(prevInfo, { year: 2026, month: 1, count: 1 });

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

  const blocked = store.clonePreviousMonth(2026, 2, { overwrite: false });
  assert.equal(blocked.cloned, false);
  assert.equal(blocked.reason, 'TARGET_NOT_EMPTY');
});

test('@spec:AC-016 Backup JSON portátil com preservação integral de clientes, ativos e benchmarks', () => {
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
});

test('@spec:AC-018 Interface 100% manual com abas, drawer sob demanda, popover de índices, guia inicial e ausência de importação', () => {
  const html = fs.readFileSync(path.resolve('index.html'), 'utf8');
  const css = fs.readFileSync(path.resolve('src/styles.css'), 'utf8');
  const appJs = fs.readFileSync(path.resolve('src/app.js'), 'utf8');

  // Consolidado, benchmarks popover, auditoria, copiar mês e tributação
  assert.match(html, /id="classes-tbody"/);
  assert.match(html, /id="benchmarks-popover-btn"/);
  assert.match(html, /id="benchmarks-popover"/);
  assert.match(html, /id="benchmark-cdi"/);
  assert.match(html, /id="benchmark-ipca"/);
  assert.match(html, /id="grossup-ir-select"/);
  assert.match(html, /id="xray-month-panel"/);
  assert.match(html, /id="xray-annual-panel"/);
  assert.match(html, /id="clone-prev-btn"/);
  assert.match(html, /id="empty-month-guide"/);
  assert.match(html, /id="entry-drawer"/);
  assert.match(html, /id="entry-optional-details"/);
  assert.match(html, /id="backup-export-btn"/);
  assert.match(html, /id="print-report-btn"/);
  assert.match(html, /id="tax-composition-panel"/);
  assert.match(html, /id="tax-pie-wrap"/);
  assert.match(html, /id="tax-isento-pct"/);
  assert.match(html, /id="tax-tributavel-pct"/);

  // Datalists mantidos
  assert.match(html, /id="instituicoes-datalist"[\s\S]*Caixa[\s\S]*Santander[\s\S]*Banco do Brasil[\s\S]*C6[\s\S]*Inter[\s\S]*NU/);
  assert.match(html, /id="entry-classe"[\s\S]*list="classes-datalist"/);
  assert.match(html, /id="classes-datalist"[\s\S]*Pós fixado[\s\S]*Pré-Fixado[\s\S]*Inflação[\s\S]*Multimercado[\s\S]*RV Local[\s\S]*Alternativos\/Hedge[\s\S]*Caixa/);
  assert.match(html, /id="entry-tipo-ativo"[\s\S]*list="tipos-ativo-datalist"/);
  assert.match(html, /id="tipos-ativo-datalist"[\s\S]*Fundos[\s\S]*Renda Fixa \(Emissão Bancária, Crédito Privado, TPF\)[\s\S]*Renda Variável[\s\S]*Alternativos \(FIIs, Estruturadas, COE, Cripto\)[\s\S]*Previdência[\s\S]*Offshore/);

  // Remoção total da interface de importação e do simulador de previdência
  assert.equal(html.includes('id="importer-panel"'), false);
  assert.equal(html.includes('id="toggle-importer-btn"'), false);
  assert.equal(html.includes('id="sidebar-import-nav"'), false);
  assert.equal(html.includes('id="import-bank-count"'), false);
  assert.equal(html.includes('id="csv-file-input"'), false);
  assert.equal(html.includes('id="previdencia-panel"'), false);
  assert.equal(html.includes('id="nav-previdencia"'), false);

  // Edição inline na tabela e auto-detecção presentes no app.js
  assert.match(appJs, /createInlineCellEditor/);
  assert.match(appJs, /inferManualEntryHints/);

  assert.match(css, /@media print/);
  assert.match(css, /#000000/);
  assert.match(css, /#222222/);
  assert.match(css, /tabular-nums/);
});
