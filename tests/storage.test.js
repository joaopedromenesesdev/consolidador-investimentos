import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createPortfolioStore, DEFAULT_STORAGE_KEY } from '../src/domain/storage.js';
import {
  formatBRL,
  formatPercentPair,
  maskNumericInput,
  finalizeNumericMask,
  formatNumberForInput,
  parseLocaleNumber
} from '../src/app.js';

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

test('@spec:AC-001 Criar, renomear e excluir clientes mantendo isolamento estrito entre carteiras', () => {
  const adapter = createMemoryStorage();
  const store = createPortfolioStore(adapter);

  const clienteA = store.createClient('Cliente Alpha');
  const clienteB = store.createClient('Cliente Beta');

  store.selectClient(clienteA.id);
  store.addEntry(2026, 1, {
    instituicao: 'XP',
    fundo: 'XP Macro',
    valor: 500_000,
    retornoPct: 1.1
  });

  store.selectClient(clienteB.id);
  store.addEntry(2026, 1, {
    instituicao: 'BTG',
    fundo: 'BTG Selic',
    valor: 200_000,
    retornoPct: 0.9
  });

  assert.equal(store.getEntries(clienteA.id, 2026, 1).length, 1);
  assert.equal(store.getEntries(clienteA.id, 2026, 1)[0].fundo, 'XP Macro');
  assert.equal(store.getEntries(clienteB.id, 2026, 1).length, 1);
  assert.equal(store.getEntries(clienteB.id, 2026, 1)[0].fundo, 'BTG Selic');

  store.renameClient(clienteB.id, 'Cliente Beta Prime');
  assert.equal(store.getClient(clienteB.id).name, 'Cliente Beta Prime');

  store.deleteClient(clienteA.id);
  assert.equal(store.getClient(clienteA.id), undefined);
  assert.equal(store.getState().activeClientId, clienteB.id);
});

test('@spec:AC-002 Persistência, migração de registros legados sem fundo e carteira demo multi-fundo', () => {
  const legacyState = {
    activeClientId: 'cli_legacy',
    clients: [
      {
        id: 'cli_legacy',
        name: 'Legado',
        years: {
          '2026': {
            '1': [
              { id: 'ent_1', instituicao: 'XP', saldoInicial: 3_000_000, rendimentoPct: 1.15 }
            ]
          }
        }
      }
    ]
  };
  const legacyAdapter = createMemoryStorage(legacyState);
  const migratedStore = createPortfolioStore(legacyAdapter);
  const migratedEntries = migratedStore.getEntries('cli_legacy', 2026, 1);

  assert.equal(migratedEntries.length, 1);
  assert.equal(migratedEntries[0].instituicao, 'XP');
  assert.equal(migratedEntries[0].valor, 3_000_000);
  assert.equal(migratedEntries[0].retornoPct, 1.15);
  assert.ok(typeof migratedEntries[0].fundo === 'string' && migratedEntries[0].fundo.length > 0);

  const adapter = createMemoryStorage();
  const store1 = createPortfolioStore(adapter);
  const sampleClient = store1.loadSamplePortfolio(2026, 1);
  const entries = store1.getEntries(sampleClient.id, 2026, 1);

  assert.equal(entries.length, 8);
  const bancos = new Set(entries.map((e) => e.instituicao));
  assert.deepEqual([...bancos].sort(), ['BTG', 'Bradesco', 'Itaú', 'Safra', 'XP']);
  assert.ok(entries.every((e) => typeof e.fundo === 'string' && e.fundo.length > 0));

  const store2 = createPortfolioStore(adapter);
  assert.equal(store2.getState().activeClientId, sampleClient.id);
  assert.equal(store2.getEntries(sampleClient.id, 2026, 1).length, 8);
});

test('@spec:AC-003 Adicionar, editar e remover múltiplos fundos no mesmo banco e listar sugestões de instituições', () => {
  const adapter = createMemoryStorage();
  const store = createPortfolioStore(adapter);
  const client = store.getActiveClient();

  const f1 = store.addEntry(2026, 3, {
    instituicao: 'Safra',
    fundo: 'Safra Prev Soberano',
    valor: 349_019.12,
    retornoPct: 1.55
  });
  store.addEntry(2026, 3, {
    instituicao: 'Safra',
    fundo: 'Kinea Alpes Prev',
    valor: 489_028.09,
    retornoPct: 0.96
  });
  store.addEntry(2026, 7, {
    instituicao: 'BTG',
    fundo: 'BTG Pactual',
    valor: 500_000,
    retornoPct: -0.4
  });

  assert.equal(store.getEntries(client.id, 2026, 3).length, 2);
  assert.deepEqual(store.getUniqueInstitutions(client.id), ['BTG', 'Safra']);

  store.updateEntry(2026, 3, f1.id, {
    instituicao: 'Safra',
    fundo: 'Safra Prev Soberano II',
    valor: 350_000,
    retornoPct: 1.6
  });

  const updated = store.getEntries(client.id, 2026, 3)[0];
  assert.equal(updated.fundo, 'Safra Prev Soberano II');
  assert.equal(updated.valor, 350_000);
  assert.equal(updated.retornoPct, 1.6);

  store.removeEntry(2026, 3, f1.id);
  assert.equal(store.getEntries(client.id, 2026, 3).length, 1);
});

test('@spec:AC-008 Interface minimalista com dropdown de mês, datalist de bancos, campo fundo e ausência de ganho em R$', () => {
  assert.equal(formatBRL(10_000_000).replace(/\u00a0/g, ' '), 'R$ 10.000.000,00');
  const pair = formatPercentPair(1.0415);
  assert.equal(pair.short, '1,04%');
  assert.equal(pair.exact, '1,0415%');

  const html = fs.readFileSync(path.resolve('index.html'), 'utf8');
  const css = fs.readFileSync(path.resolve('src/styles.css'), 'utf8');

  assert.match(html, /<select\s+id="month-select"\s+name="month"/);
  assert.equal(html.includes('id="month-nav"'), false);
  assert.equal(html.includes('id="kpi-ganho"'), false);
  assert.equal(html.includes('id="kpi-final"'), false);
  assert.equal(html.includes('id="annual-ganho"'), false);

  assert.match(html, /id="instituicoes-datalist"/);
  assert.match(html, /id="entry-fundo"/);
  assert.match(html, /id="entry-valor"/);
  assert.match(html, /id="entry-retorno"/);
  assert.match(html, /id="institutions-tbody"/);

  assert.match(css, /#000000/);
  assert.match(css, /#222222/);
  assert.match(css, /tabular-nums/);

  assert.equal(maskNumericInput('3000000', { maxDecimals: 2 }), '3.000.000');
  assert.equal(finalizeNumericMask('3.000.000', { minDecimals: 2, maxDecimals: 2 }), '3.000.000,00');
  assert.equal(formatNumberForInput(-0.8, { allowNegative: true, minDecimals: 2, maxDecimals: 4 }), '-0,80');
  assert.equal(parseLocaleNumber('3.000.000,00'), 3_000_000);
  assert.equal(parseLocaleNumber('-0,80'), -0.8);
});
