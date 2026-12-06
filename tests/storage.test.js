import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createPortfolioStore } from '../src/domain/storage.js';
import {
  formatBRL,
  formatPercentPair,
  maskNumericInput,
  finalizeNumericMask,
  formatNumberForInput,
  parseLocaleNumber
} from '../src/app.js';

function createMemoryStorage() {
  const map = new Map();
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
  store.addEntry(2026, 1, { instituicao: 'XP', saldoInicial: 500_000, rendimentoPct: 1.1 });

  store.selectClient(clienteB.id);
  store.addEntry(2026, 1, { instituicao: 'BTG', saldoInicial: 200_000, rendimentoPct: 0.9 });

  assert.equal(store.getEntries(clienteA.id, 2026, 1).length, 1);
  assert.equal(store.getEntries(clienteA.id, 2026, 1)[0].instituicao, 'XP');
  assert.equal(store.getEntries(clienteB.id, 2026, 1).length, 1);
  assert.equal(store.getEntries(clienteB.id, 2026, 1)[0].instituicao, 'BTG');

  store.renameClient(clienteB.id, 'Cliente Beta Prime');
  assert.equal(store.getClient(clienteB.id).name, 'Cliente Beta Prime');

  store.deleteClient(clienteA.id);
  assert.equal(store.getClient(clienteA.id), undefined);
  assert.equal(store.getState().activeClientId, clienteB.id);
});

test('@spec:AC-002 Persistência automática no adaptador de armazenamento e carteira de teste canônica', () => {
  const adapter = createMemoryStorage();
  const store1 = createPortfolioStore(adapter);

  const sampleClient = store1.loadSamplePortfolio(2026, 1);
  const entries = store1.getEntries(sampleClient.id, 2026, 1);

  assert.equal(entries.length, 4);
  assert.deepEqual(
    entries.map((e) => [e.instituicao, e.saldoInicial, e.rendimentoPct]),
    [
      ['XP', 3_000_000, 1.15],
      ['Bradesco', 300_000, 0.95],
      ['Itaú', 5_000_000, 1.02],
      ['BTG', 10_000_000, 1.01]
    ]
  );

  const store2 = createPortfolioStore(adapter);
  assert.equal(store2.getState().activeClientId, sampleClient.id);
  assert.equal(store2.getEntries(sampleClient.id, 2026, 1).length, 4);
});

test('@spec:AC-003 Adicionar, editar e remover lançamentos por ano e mês com sinalização de meses preenchidos', () => {
  const adapter = createMemoryStorage();
  const store = createPortfolioStore(adapter);
  const client = store.getActiveClient();

  const added = store.addEntry(2026, 3, {
    instituicao: 'Itaú',
    saldoInicial: 1_000_000,
    rendimentoPct: 1.05
  });
  store.addEntry(2026, 7, {
    instituicao: 'BTG',
    saldoInicial: 500_000,
    rendimentoPct: -0.4
  });

  assert.deepEqual(store.getMonthsWithEntries(client.id, 2026), [3, 7]);

  store.updateEntry(2026, 3, added.id, {
    instituicao: 'Itaú Personnalité',
    saldoInicial: 1_200_000,
    rendimentoPct: 1.12
  });

  const updated = store.getEntries(client.id, 2026, 3)[0];
  assert.equal(updated.instituicao, 'Itaú Personnalité');
  assert.equal(updated.saldoInicial, 1_200_000);
  assert.equal(updated.rendimentoPct, 1.12);

  store.removeEntry(2026, 3, added.id);
  assert.deepEqual(store.getMonthsWithEntries(client.id, 2026), [7]);
});

test('@spec:AC-008 Formatação pt-BR em 2 e 4 casas decimais e estrutura minimalista dark em HTML/CSS', () => {
  assert.equal(formatBRL(18_300_000).replace(/\u00a0/g, ' '), 'R$ 18.300.000,00');
  const pair = formatPercentPair(1.03469945);
  assert.equal(pair.short, '1,03%');
  assert.equal(pair.exact, '1,0347%');

  const html = fs.readFileSync(path.resolve('index.html'), 'utf8');
  const css = fs.readFileSync(path.resolve('src/styles.css'), 'utf8');

  assert.match(html, /Ex\.: 3\.000\.000,00/);
  assert.match(html, /client-select/);
  assert.match(html, /load-sample-btn/);
  assert.match(html, /month-nav/);
  assert.match(html, /month-kpis/);
  assert.match(html, /entry-form/);
  assert.match(html, /annual-history/);

  assert.equal(maskNumericInput('3000000', { maxDecimals: 2 }), '3.000.000');
  assert.equal(maskNumericInput('3000000,567', { maxDecimals: 2 }), '3.000.000,56');
  assert.equal(finalizeNumericMask('3.000.000', { minDecimals: 2, maxDecimals: 2 }), '3.000.000,00');
  assert.equal(maskNumericInput('-0,80', { allowNegative: true, maxDecimals: 4 }), '-0,80');
  assert.equal(finalizeNumericMask('-0,8', { allowNegative: true, minDecimals: 2, maxDecimals: 4 }), '-0,80');
  assert.equal(formatNumberForInput(3_000_000, { minDecimals: 2, maxDecimals: 2 }), '3.000.000,00');
  assert.equal(formatNumberForInput(-0.8, { allowNegative: true, minDecimals: 2, maxDecimals: 4 }), '-0,80');
  assert.equal(parseLocaleNumber('3.000.000,00'), 3_000_000);
  assert.equal(parseLocaleNumber('-0,80'), -0.8);

  assert.match(css, /#000000/);
  assert.match(css, /#222222/);
  assert.match(css, /tabular-nums/);
});
