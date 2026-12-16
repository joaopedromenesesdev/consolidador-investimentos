import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BCB_SGS_SERIES,
  buildBcbYearUrl,
  parseBcbSeriesByMonth,
  fetchBcbYearBenchmarks,
  createPortfolioStore
} from '../src/domain/storage.js';

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem(k) {
      return map.has(k) ? map.get(k) : null;
    },
    setItem(k, v) {
      map.set(k, String(v));
    }
  };
}

test('BCB SGS: monta URLs anuais oficiais (4391 CDI e 433 IPCA) e parseia meses com precisão', () => {
  const cdiUrl = buildBcbYearUrl(BCB_SGS_SERIES.CDI_MENSAL, 2026);
  const ipcaUrl = buildBcbYearUrl(BCB_SGS_SERIES.IPCA_MENSAL, 2026);

  assert.equal(
    cdiUrl,
    'https://api.bcb.gov.br/dados/serie/bcdata.sgs.4391/dados?formato=json&dataInicial=01/01/2026&dataFinal=31/12/2026'
  );
  assert.equal(
    ipcaUrl,
    'https://api.bcb.gov.br/dados/serie/bcdata.sgs.433/dados?formato=json&dataInicial=01/01/2026&dataFinal=31/12/2026'
  );

  const parsed = parseBcbSeriesByMonth(
    [
      { data: '01/01/2026', valor: '1.01' },
      { data: '01/02/2026', valor: '0.99' },
      { data: '01/12/2025', valor: '1.05' }, // outro ano deve ser ignorado
      { data: 'invalido', valor: '9.99' },
      { data: '01/03/2026', valor: 'NaN' }
    ],
    2026
  );

  assert.deepEqual(parsed, { 1: 1.01, 2: 0.99 });
});

test('BCB SGS: fetchBcbYearBenchmarks busca CDI e IPCA em paralelo e lida com falha parcial sem quebrar', async () => {
  const mockFetchOk = async (url) => {
    if (url.includes('sgs.4391')) {
      return {
        ok: true,
        status: 200,
        json: async () => [
          { data: '01/01/2026', valor: '1.01' },
          { data: '01/12/2026', valor: '0.46' }
        ]
      };
    }
    return {
      ok: true,
      status: 200,
      json: async () => [{ data: '01/01/2026', valor: '0.16' }]
    };
  };

  const okRes = await fetchBcbYearBenchmarks(2026, mockFetchOk);
  assert.equal(okRes.ok, true);
  assert.equal(okRes.partial, false);
  assert.equal(okRes.cdiByMonth[1], 1.01);
  assert.equal(okRes.cdiByMonth[12], 0.46);
  assert.equal(okRes.ipcaByMonth[1], 0.16);
  assert.equal(okRes.ipcaByMonth[12], undefined);

  const mockFetchPartial = async (url) => {
    if (url.includes('sgs.4391')) {
      return {
        ok: true,
        status: 200,
        json: async () => [{ data: '01/05/2026', valor: '1.14' }]
      };
    }
    return { ok: false, status: 503, json: async () => ({}) };
  };

  const partialRes = await fetchBcbYearBenchmarks(2026, mockFetchPartial);
  assert.equal(partialRes.ok, true);
  assert.equal(partialRes.partial, true);
  assert.equal(partialRes.cdiByMonth[5], 1.14);
  assert.equal(partialRes.errors.length, 1);

  // Fallback automático quando o CDN do BCB retorna 304 em dataFinal=31/12/YYYY
  const mockFetch304Fallback = async (url) => {
    if (url.includes('sgs.433') && url.includes('31/12/2026')) {
      return { ok: false, status: 304, text: async () => '' };
    }
    if (url.includes('sgs.433') && url.includes('30/12/2026')) {
      return {
        ok: true,
        status: 200,
        text: async () => JSON.stringify([{ data: '01/11/2026', valor: '0.36' }])
      };
    }
    return {
      ok: true,
      status: 200,
      text: async () => JSON.stringify([{ data: '01/11/2026', valor: '0.97' }])
    };
  };

  const fallbackRes = await fetchBcbYearBenchmarks(2026, mockFetch304Fallback);
  assert.equal(fallbackRes.ok, true);
  assert.equal(fallbackRes.partial, false);
  assert.equal(fallbackRes.cdiByMonth[11], 0.97);
  assert.equal(fallbackRes.ipcaByMonth[11], 0.36);

  // Storage preserva distinção entre benchmark padrão e benchmark salvo
  const store = createPortfolioStore(createMemoryStorage());
  assert.equal(store.hasStoredBenchmark(2026, 1), false);
  store.setBenchmark(2026, 1, { cdiPct: 1.01, ipcaPct: 0.16 });
  assert.equal(store.hasStoredBenchmark(2026, 1), true);
  assert.deepEqual(store.getBenchmark(2026, 1), { cdiPct: 1.01, ipcaPct: 0.16 });
});
