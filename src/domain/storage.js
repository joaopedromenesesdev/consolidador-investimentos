import {
  VALID_TRIBUTACOES,
  normalizeAssetClass,
  normalizeAssetType
} from './calculator.js';

function normalizeInstitutionKey(value) {
  return String(value ?? '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ');
}

export const DEFAULT_STORAGE_KEY = 'consolidador_investimento_state_v1';

export const SAMPLE_CLIENT_NAME = 'Carteira Demo (Multi-Fundos / Bancos)';

export const DEFAULT_BENCHMARK_MONTHLY = Object.freeze({
  cdiPct: 1.05,
  ipcaPct: 0.42
});

export const DEFAULT_CONFIG = Object.freeze({
  aliquotaIrPct: 15,
  limiteConcentracaoPct: 35
});

export const SAMPLE_PORTFOLIO_ENTRIES = Object.freeze([
  {
    instituicao: 'Safra',
    fundo: 'Safra Prev Soberano',
    classe: 'Previdência',
    tipoAtivo: 'Previdência',
    tributacao: 'VGBL',
    regimeIrPrevidencia: 'Regressivo',
    taxaAdminPct: 0.5,
    liquidez: 'D+5',
    movimentacaoLiquida: 0,
    valor: 1_500_000,
    retornoPct: 1.15
  },
  {
    instituicao: 'Safra',
    fundo: 'Kinea Alpes Prev',
    classe: 'Previdência',
    tipoAtivo: 'Previdência',
    tributacao: 'PGBL',
    regimeIrPrevidencia: 'Regressivo',
    taxaAdminPct: 1.5,
    liquidez: 'D+15',
    movimentacaoLiquida: 0,
    valor: 500_000,
    retornoPct: -0.4
  },
  {
    instituicao: 'BTG',
    fundo: 'BTG Pactual Tesouro Selic',
    classe: 'Renda Fixa',
    tipoAtivo: 'Renda Fixa (Emissão Bancária, Crédito Privado, TPF)',
    tributacao: 'Tributado',
    regimeIrPrevidencia: null,
    taxaAdminPct: 0.2,
    liquidez: 'D+0',
    dataVencimento: '2029-03-01',
    movimentacaoLiquida: 50_000,
    valor: 2_500_000,
    retornoPct: 1.05
  },
  {
    instituicao: 'BTG',
    fundo: 'BTG Macro FIC FIM',
    classe: 'Fundos',
    tipoAtivo: 'Fundos',
    tributacao: 'Tributado',
    regimeIrPrevidencia: null,
    taxaAdminPct: 2.0,
    liquidez: 'D+30',
    movimentacaoLiquida: 0,
    valor: 1_500_000,
    retornoPct: 1.45
  },
  {
    instituicao: 'Itaú',
    fundo: 'Itaú Private Renda Fixa',
    classe: 'Renda Fixa',
    tipoAtivo: 'Renda Fixa (Emissão Bancária, Crédito Privado, TPF)',
    tributacao: 'Isento',
    regimeIrPrevidencia: null,
    taxaAdminPct: 0.35,
    liquidez: 'Venc. 2028',
    dataVencimento: '2028-08-15',
    movimentacaoLiquida: 0,
    valor: 1_500_000,
    retornoPct: 1.02
  },
  {
    instituicao: 'Itaú',
    fundo: 'Itaú Ações Dividendos',
    classe: 'Renda Variável',
    tipoAtivo: 'Renda Variável',
    tributacao: 'Tributado',
    regimeIrPrevidencia: null,
    taxaAdminPct: 1.8,
    liquidez: 'D+2',
    movimentacaoLiquida: -20_000,
    valor: 500_000,
    retornoPct: 0.6
  },
  {
    instituicao: 'XP',
    fundo: 'XP Macro Plus FIC FIM',
    classe: 'Fundos',
    tipoAtivo: 'Fundos',
    tributacao: 'Tributado',
    regimeIrPrevidencia: null,
    taxaAdminPct: 1.9,
    liquidez: 'D+30',
    movimentacaoLiquida: 0,
    valor: 1_200_000,
    retornoPct: 1.25
  },
  {
    instituicao: 'Bradesco',
    fundo: 'Bradesco Prime DI',
    classe: 'Renda Fixa',
    tipoAtivo: 'Renda Fixa (Emissão Bancária, Crédito Privado, TPF)',
    tributacao: 'Isento',
    regimeIrPrevidencia: null,
    taxaAdminPct: 0.45,
    liquidez: 'D+1',
    dataVencimento: '2027-11-20',
    movimentacaoLiquida: 0,
    valor: 800_000,
    retornoPct: 0.95
  }
]);

function generateId(prefix) {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function createInitialState() {
  const defaultClient = {
    id: generateId('cli'),
    name: 'Carteira Principal',
    years: {}
  };
  return {
    activeClientId: defaultClient.id,
    clients: [defaultClient],
    benchmarks: {},
    config: { ...DEFAULT_CONFIG }
  };
}

function normalizeEntry(raw) {
  if (!raw || typeof raw !== 'object') {
    return null;
  }
  const instituicao = String(raw.instituicao ?? '').trim();
  if (!instituicao) {
    return null;
  }
  const fundo = String(raw.fundo ?? '').trim() || 'Fundo Geral';
  const rawValor = raw.valor !== undefined ? raw.valor : raw.saldoInicial;
  const rawRetorno = raw.retornoPct !== undefined ? raw.retornoPct : raw.rendimentoPct;
  const valor = Number.isFinite(Number(rawValor)) && Number(rawValor) >= 0 ? Number(rawValor) : 0;
  const retornoPct = Number.isFinite(Number(rawRetorno)) ? Number(rawRetorno) : 0;

  const classe = normalizeAssetClass(raw.classe, 'Fundos');
  const tipoAtivo = normalizeAssetType(raw.tipoAtivo);

  const tribRaw = String(raw.tributacao ?? '').trim();
  const tributacao = VALID_TRIBUTACOES.includes(tribRaw) ? tribRaw : 'Tributado';

  const regimeIrPrevidencia =
    raw.regimeIrPrevidencia === 'Regressivo' || raw.regimeIrPrevidencia === 'Progressivo'
      ? raw.regimeIrPrevidencia
      : null;

  const taxaAdminPct =
    raw.taxaAdminPct !== null &&
    raw.taxaAdminPct !== undefined &&
    raw.taxaAdminPct !== '' &&
    Number.isFinite(Number(raw.taxaAdminPct)) &&
    Number(raw.taxaAdminPct) >= 0
      ? Number(raw.taxaAdminPct)
      : null;

  const liquidez = String(raw.liquidez ?? '').trim();
  const dataVencimento = String(raw.dataVencimento ?? '').trim();
  const movimentacaoLiquida =
    raw.movimentacaoLiquida !== null &&
    raw.movimentacaoLiquida !== undefined &&
    raw.movimentacaoLiquida !== '' &&
    Number.isFinite(Number(raw.movimentacaoLiquida))
      ? Number(raw.movimentacaoLiquida)
      : 0;

  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id : generateId('ent'),
    instituicao,
    fundo,
    classe,
    tipoAtivo,
    tributacao,
    regimeIrPrevidencia,
    taxaAdminPct,
    liquidez,
    dataVencimento,
    movimentacaoLiquida,
    valor,
    retornoPct
  };
}

function normalizeYears(rawYears) {
  if (!rawYears || typeof rawYears !== 'object') {
    return {};
  }
  const years = {};
  for (const [yKey, monthsObj] of Object.entries(rawYears)) {
    if (!monthsObj || typeof monthsObj !== 'object') continue;
    years[yKey] = {};
    for (const [mKey, list] of Object.entries(monthsObj)) {
      if (!Array.isArray(list)) continue;
      years[yKey][mKey] = list.map(normalizeEntry).filter(Boolean);
    }
  }
  return years;
}

function normalizeBenchmarks(rawBenchmarks) {
  if (!rawBenchmarks || typeof rawBenchmarks !== 'object') {
    return {};
  }
  const result = {};
  for (const [yKey, monthsObj] of Object.entries(rawBenchmarks)) {
    if (!monthsObj || typeof monthsObj !== 'object') continue;
    result[yKey] = {};
    for (const [mKey, pair] of Object.entries(monthsObj)) {
      if (!pair || typeof pair !== 'object') continue;
      const cdiPct = Number.isFinite(Number(pair.cdiPct))
        ? Number(pair.cdiPct)
        : DEFAULT_BENCHMARK_MONTHLY.cdiPct;
      const ipcaPct = Number.isFinite(Number(pair.ipcaPct))
        ? Number(pair.ipcaPct)
        : DEFAULT_BENCHMARK_MONTHLY.ipcaPct;
      result[yKey][mKey] = { cdiPct, ipcaPct };
    }
  }
  return result;
}

function normalizeConfig(rawConfig) {
  const aliquotaIrPct =
    rawConfig && Number.isFinite(Number(rawConfig.aliquotaIrPct))
      ? Number(rawConfig.aliquotaIrPct)
      : DEFAULT_CONFIG.aliquotaIrPct;
  const limiteConcentracaoPct =
    rawConfig &&
    Number.isFinite(Number(rawConfig.limiteConcentracaoPct)) &&
    Number(rawConfig.limiteConcentracaoPct) > 0
      ? Number(rawConfig.limiteConcentracaoPct)
      : DEFAULT_CONFIG.limiteConcentracaoPct;
  return { aliquotaIrPct, limiteConcentracaoPct };
}

function normalizeState(raw) {
  if (!raw || !Array.isArray(raw.clients) || raw.clients.length === 0) {
    return createInitialState();
  }
  const clients = raw.clients
    .filter((c) => c && typeof c.id === 'string' && typeof c.name === 'string')
    .map((c) => ({
      id: c.id,
      name: c.name.trim() || 'Carteira',
      years: normalizeYears(c.years)
    }));

  if (clients.length === 0) {
    return createInitialState();
  }

  const activeExists = clients.some((c) => c.id === raw.activeClientId);
  return {
    activeClientId: activeExists ? raw.activeClientId : clients[0].id,
    clients,
    benchmarks: normalizeBenchmarks(raw.benchmarks),
    config: normalizeConfig(raw.config)
  };
}

export function createPortfolioStore(storageAdapter, storageKey = DEFAULT_STORAGE_KEY) {
  if (!storageAdapter || typeof storageAdapter.getItem !== 'function' || typeof storageAdapter.setItem !== 'function') {
    throw new TypeError('Adaptador de armazenamento inválido.');
  }

  function load() {
    try {
      const serialized = storageAdapter.getItem(storageKey);
      if (!serialized) {
        const fresh = createInitialState();
        storageAdapter.setItem(storageKey, JSON.stringify(fresh));
        return fresh;
      }
      const normalized = normalizeState(JSON.parse(serialized));
      storageAdapter.setItem(storageKey, JSON.stringify(normalized));
      return normalized;
    } catch {
      const fresh = createInitialState();
      storageAdapter.setItem(storageKey, JSON.stringify(fresh));
      return fresh;
    }
  }

  let state = load();

  function persist() {
    storageAdapter.setItem(storageKey, JSON.stringify(state));
  }

  function findClient(clientId) {
    return state.clients.find((c) => c.id === clientId);
  }

  function ensureMonthBucket(client, year, month) {
    const yKey = String(year);
    const mKey = String(month);
    if (!client.years[yKey] || typeof client.years[yKey] !== 'object') {
      client.years[yKey] = {};
    }
    if (!Array.isArray(client.years[yKey][mKey])) {
      client.years[yKey][mKey] = [];
    }
    return client.years[yKey][mKey];
  }

  return {
    getState() {
      return clone(state);
    },

    getConfig() {
      return clone(state.config);
    },

    updateConfig(partial) {
      state.config = normalizeConfig({ ...state.config, ...partial });
      persist();
      return clone(state.config);
    },

    hasStoredBenchmark(year, month) {
      return Boolean(state.benchmarks?.[String(year)]?.[String(month)]);
    },

    getBenchmark(year, month) {
      const stored = state.benchmarks?.[String(year)]?.[String(month)];
      if (stored) {
        return { cdiPct: stored.cdiPct, ipcaPct: stored.ipcaPct };
      }
      return { ...DEFAULT_BENCHMARK_MONTHLY };
    },

    getYearBenchmarks(year) {
      const result = {};
      for (let m = 1; m <= 12; m += 1) {
        result[m] = this.getBenchmark(year, m);
      }
      return result;
    },

    setBenchmark(year, month, payload) {
      const cdiPct = Number(payload?.cdiPct);
      const ipcaPct = Number(payload?.ipcaPct);
      if (!Number.isFinite(cdiPct) || !Number.isFinite(ipcaPct)) {
        throw new Error('Benchmarks CDI e IPCA devem ser numéricos.');
      }
      const yKey = String(year);
      const mKey = String(month);
      if (!state.benchmarks[yKey] || typeof state.benchmarks[yKey] !== 'object') {
        state.benchmarks[yKey] = {};
      }
      state.benchmarks[yKey][mKey] = { cdiPct, ipcaPct };
      persist();
      return clone(state.benchmarks[yKey][mKey]);
    },

    getClients() {
      return state.clients.map((c) => ({ id: c.id, name: c.name }));
    },

    getClient(clientId) {
      const found = findClient(clientId);
      return found ? clone(found) : undefined;
    },

    getActiveClient() {
      const active = findClient(state.activeClientId) || state.clients[0];
      return clone(active);
    },

    selectClient(clientId) {
      const found = findClient(clientId);
      if (!found) {
        return null;
      }
      state.activeClientId = found.id;
      persist();
      return clone(found);
    },

    createClient(name) {
      const cleanName = String(name ?? '').trim();
      if (!cleanName) {
        throw new Error('Nome do cliente é obrigatório.');
      }
      const client = {
        id: generateId('cli'),
        name: cleanName,
        years: {}
      };
      state.clients.push(client);
      state.activeClientId = client.id;
      persist();
      return clone(client);
    },

    renameClient(clientId, newName) {
      const cleanName = String(newName ?? '').trim();
      if (!cleanName) {
        throw new Error('Nome do cliente é obrigatório.');
      }
      const client = findClient(clientId);
      if (!client) {
        return null;
      }
      client.name = cleanName;
      persist();
      return clone(client);
    },

    deleteClient(clientId) {
      const idx = state.clients.findIndex((c) => c.id === clientId);
      if (idx === -1) {
        return false;
      }
      state.clients.splice(idx, 1);
      if (state.clients.length === 0) {
        state = createInitialState();
      } else if (state.activeClientId === clientId) {
        state.activeClientId = state.clients[0].id;
      }
      persist();
      return true;
    },

    getEntries(clientId, year, month) {
      const client = findClient(clientId);
      if (!client) {
        return [];
      }
      const list = client.years?.[String(year)]?.[String(month)];
      return Array.isArray(list) ? clone(list) : [];
    },

    getYearEntries(clientId, year) {
      const client = findClient(clientId);
      const yearObj = client?.years?.[String(year)] ?? {};
      const result = {};
      for (let m = 1; m <= 12; m += 1) {
        const list = yearObj[String(m)];
        result[m] = Array.isArray(list) ? clone(list) : [];
      }
      return result;
    },

    getMonthsWithEntries(clientId, year) {
      const client = findClient(clientId);
      const yearObj = client?.years?.[String(year)] ?? {};
      const months = [];
      for (let m = 1; m <= 12; m += 1) {
        const list = yearObj[String(m)];
        if (Array.isArray(list) && list.length > 0) {
          months.push(m);
        }
      }
      return months;
    },

    getUniqueInstitutions(clientId = state.activeClientId) {
      const client = findClient(clientId);
      if (!client || !client.years) {
        return [];
      }
      const byLower = new Map();
      for (const yearObj of Object.values(client.years)) {
        if (!yearObj || typeof yearObj !== 'object') continue;
        for (const list of Object.values(yearObj)) {
          if (!Array.isArray(list)) continue;
          for (const entry of list) {
            const inst = String(entry?.instituicao ?? '').trim();
            if (inst && !byLower.has(inst.toLowerCase())) {
              byLower.set(inst.toLowerCase(), inst);
            }
          }
        }
      }
      return Array.from(byLower.values()).sort((a, b) => a.localeCompare(b, 'pt-BR'));
    },

    getUniqueClasses(clientId = state.activeClientId) {
      const client = findClient(clientId);
      if (!client || !client.years) {
        return [];
      }
      const byLower = new Map();
      for (const yearObj of Object.values(client.years)) {
        if (!yearObj || typeof yearObj !== 'object') continue;
        for (const list of Object.values(yearObj)) {
          if (!Array.isArray(list)) continue;
          for (const entry of list) {
            const cls = String(entry?.classe ?? '').trim();
            if (cls && !byLower.has(cls.toLowerCase())) {
              byLower.set(cls.toLowerCase(), cls);
            }
          }
        }
      }
      return Array.from(byLower.values()).sort((a, b) => a.localeCompare(b, 'pt-BR'));
    },

    getUniqueTiposAtivo(clientId = state.activeClientId) {
      const client = findClient(clientId);
      if (!client || !client.years) {
        return [];
      }
      const byLower = new Map();
      for (const yearObj of Object.values(client.years)) {
        if (!yearObj || typeof yearObj !== 'object') continue;
        for (const list of Object.values(yearObj)) {
          if (!Array.isArray(list)) continue;
          for (const entry of list) {
            const tipo = String(entry?.tipoAtivo ?? '').trim();
            if (tipo && !byLower.has(tipo.toLowerCase())) {
              byLower.set(tipo.toLowerCase(), tipo);
            }
          }
        }
      }
      return Array.from(byLower.values()).sort((a, b) => a.localeCompare(b, 'pt-BR'));
    },

    getAvailableYears(baseYears = [2025, 2026, 2027]) {
      const client = findClient(state.activeClientId);
      const set = new Set(baseYears.map(Number));
      if (client && client.years) {
        for (const y of Object.keys(client.years)) {
          const parsed = Number(y);
          if (Number.isInteger(parsed)) {
            set.add(parsed);
          }
        }
      }
      return Array.from(set).sort((a, b) => a - b);
    },

    addEntry(year, month, payload) {
      const client = findClient(state.activeClientId);
      if (!client) {
        throw new Error('Nenhum cliente ativo.');
      }
      const instituicao = String(payload?.instituicao ?? '').trim();
      const fundo = String(payload?.fundo ?? '').trim();
      const valor = Number(payload?.valor);
      const retornoPct = Number(payload?.retornoPct);

      if (!instituicao) {
        throw new Error('Instituição (Banco) é obrigatória.');
      }
      if (!fundo) {
        throw new Error('Fundo é obrigatório.');
      }
      if (!Number.isFinite(valor) || valor < 0) {
        throw new Error('Valor inválido.');
      }
      if (!Number.isFinite(retornoPct)) {
        throw new Error('Retorno inválido.');
      }

      const bucket = ensureMonthBucket(client, year, month);
      const entry = normalizeEntry({
        ...payload,
        id: generateId('ent'),
        instituicao,
        fundo,
        valor,
        retornoPct
      });
      bucket.push(entry);
      persist();
      return clone(entry);
    },

    addEntriesBatch(year, month, entries = []) {
      const added = [];
      for (const payload of entries) {
        added.push(this.addEntry(year, month, payload));
      }
      return added;
    },

    replaceMonthEntries(year, month, entries = []) {
      const client = findClient(state.activeClientId);
      if (!client) {
        throw new Error('Nenhum cliente ativo.');
      }
      const nextBucket = [];
      for (const payload of entries) {
        const instituicao = String(payload?.instituicao ?? '').trim();
        const fundo = String(payload?.fundo ?? '').trim();
        const valor = Number(payload?.valor);
        const retornoPct = Number(payload?.retornoPct);
        if (!instituicao || !fundo || !Number.isFinite(valor) || valor < 0 || !Number.isFinite(retornoPct)) {
          throw new Error('Dados de lançamento inválidos no lote.');
        }
        nextBucket.push(
          normalizeEntry({
            ...payload,
            id: generateId('ent'),
            instituicao,
            fundo,
            valor,
            retornoPct
          })
        );
      }
      const yKey = String(year);
      const mKey = String(month);
      if (!client.years) client.years = {};
      if (!client.years[yKey]) client.years[yKey] = {};
      client.years[yKey][mKey] = nextBucket;
      persist();
      return clone(nextBucket);
    },

    replaceEntriesForInstitutions(year, month, entries = []) {
      const client = findClient(state.activeClientId);
      if (!client) {
        throw new Error('Nenhum cliente ativo.');
      }
      const incomingKeys = new Set(
        entries
          .map((e) => normalizeInstitutionKey(e?.instituicao))
          .filter(Boolean)
      );
      const bucket = ensureMonthBucket(client, year, month);
      const preserved = bucket.filter(
        (existing) => !incomingKeys.has(normalizeInstitutionKey(existing?.instituicao))
      );

      const added = [];
      for (const payload of entries) {
        const instituicao = String(payload?.instituicao ?? '').trim();
        const fundo = String(payload?.fundo ?? '').trim();
        const valor = Number(payload?.valor);
        const retornoPct = Number(payload?.retornoPct);
        if (!instituicao || !fundo || !Number.isFinite(valor) || valor < 0 || !Number.isFinite(retornoPct)) {
          throw new Error('Dados de lançamento inválidos no lote.');
        }
        added.push(
          normalizeEntry({
            ...payload,
            id: generateId('ent'),
            instituicao,
            fundo,
            valor,
            retornoPct
          })
        );
      }

      const yKey = String(year);
      const mKey = String(month);
      client.years[yKey][mKey] = [...preserved, ...added];
      persist();
      return clone(client.years[yKey][mKey]);
    },

    updateEntry(year, month, entryId, payload) {
      const client = findClient(state.activeClientId);
      if (!client) {
        return null;
      }
      const bucket = ensureMonthBucket(client, year, month);
      const idx = bucket.findIndex((item) => item.id === entryId);
      if (idx === -1) {
        return null;
      }

      const instituicao = String(payload?.instituicao ?? '').trim();
      const fundo = String(payload?.fundo ?? '').trim();
      const valor = Number(payload?.valor);
      const retornoPct = Number(payload?.retornoPct);

      if (!instituicao || !fundo || !Number.isFinite(valor) || valor < 0 || !Number.isFinite(retornoPct)) {
        throw new Error('Dados de lançamento inválidos.');
      }

      const updated = normalizeEntry({
        ...bucket[idx],
        ...payload,
        id: bucket[idx].id,
        instituicao,
        fundo,
        valor,
        retornoPct
      });
      bucket[idx] = updated;
      persist();
      return clone(updated);
    },

    removeEntry(year, month, entryId) {
      const client = findClient(state.activeClientId);
      if (!client) {
        return false;
      }
      const bucket = ensureMonthBucket(client, year, month);
      const idx = bucket.findIndex((item) => item.id === entryId);
      if (idx === -1) {
        return false;
      }
      bucket.splice(idx, 1);
      persist();
      return true;
    },

    findPreviousFilledMonth(targetYear, targetMonth) {
      const client = findClient(state.activeClientId);
      if (!client) return null;

      const candidates = [];
      for (const [yKey, monthsObj] of Object.entries(client.years || {})) {
        const yNum = Number(yKey);
        if (!Number.isInteger(yNum) || !monthsObj) continue;
        for (const [mKey, list] of Object.entries(monthsObj)) {
          const mNum = Number(mKey);
          if (!Number.isInteger(mNum) || !Array.isArray(list) || list.length === 0) continue;
          const isBefore = yNum < targetYear || (yNum === targetYear && mNum < targetMonth);
          if (isBefore) {
            candidates.push({ year: yNum, month: mNum, count: list.length });
          }
        }
      }
      if (candidates.length === 0) return null;
      candidates.sort((a, b) => (a.year !== b.year ? b.year - a.year : b.month - a.month));
      return candidates[0];
    },

    clonePreviousMonth(targetYear, targetMonth, { overwrite = false } = {}) {
      const client = findClient(state.activeClientId);
      if (!client) {
        return { cloned: false, reason: 'NO_ACTIVE_CLIENT' };
      }
      const targetEntries = this.getEntries(client.id, targetYear, targetMonth);
      if (targetEntries.length > 0 && !overwrite) {
        return { cloned: false, reason: 'TARGET_NOT_EMPTY' };
      }

      const prevInfo = this.findPreviousFilledMonth(targetYear, targetMonth);
      if (!prevInfo) {
        return { cloned: false, reason: 'NO_PREVIOUS_MONTH' };
      }
      const sourceList = ensureMonthBucket(client, prevInfo.year, prevInfo.month);
      const latest = { year: prevInfo.year, month: prevInfo.month, list: sourceList };

      const yKey = String(targetYear);
      const mKey = String(targetMonth);
      if (!client.years[yKey] || typeof client.years[yKey] !== 'object') {
        client.years[yKey] = {};
      }
      client.years[yKey][mKey] = latest.list.map((item) =>
        normalizeEntry({
          ...item,
          id: generateId('ent'),
          movimentacaoLiquida: 0
        })
      );

      persist();
      return {
        cloned: true,
        sourceYear: latest.year,
        sourceMonth: latest.month,
        count: client.years[yKey][mKey].length
      };
    },

    exportBackupJson() {
      return JSON.stringify(
        {
          version: 2,
          exportedAt: new Date().toISOString(),
          state: clone(state)
        },
        null,
        2
      );
    },

    importBackupJson(jsonText) {
      let parsed;
      try {
        parsed = JSON.parse(String(jsonText ?? ''));
      } catch {
        throw new Error('Arquivo JSON inválido.');
      }
      const candidateState = parsed && parsed.state ? parsed.state : parsed;
      if (
        !candidateState ||
        !Array.isArray(candidateState.clients) ||
        candidateState.clients.length === 0
      ) {
        throw new Error('Estrutura de backup inválida: clientes ausentes.');
      }
      state = normalizeState(candidateState);
      persist();
      return { ok: true, clientsCount: state.clients.length };
    },

    loadSamplePortfolio(year = 2026, month = 1) {
      let sampleClient = state.clients.find((c) => c.name === SAMPLE_CLIENT_NAME);
      if (!sampleClient) {
        sampleClient = {
          id: generateId('cli'),
          name: SAMPLE_CLIENT_NAME,
          years: {}
        };
        state.clients.push(sampleClient);
      }

      const yKey = String(year);
      const mKey = String(month);
      if (!sampleClient.years[yKey] || typeof sampleClient.years[yKey] !== 'object') {
        sampleClient.years[yKey] = {};
      }
      sampleClient.years[yKey][mKey] = SAMPLE_PORTFOLIO_ENTRIES.map((item) =>
        normalizeEntry({
          ...item,
          id: generateId('ent')
        })
      );

      state.activeClientId = sampleClient.id;
      persist();
      return clone(sampleClient);
    }
  };
}

export const BCB_SGS_SERIES = Object.freeze({
  CDI_MENSAL: 4391,
  IPCA_MENSAL: 433
});

export const BCB_SGS_BASE_URL = 'https://api.bcb.gov.br/dados/serie';

export function buildBcbYearUrl(seriesCode, year) {
  const code = Number(seriesCode);
  const y = Number(year);
  if (!Number.isInteger(code) || code <= 0) {
    throw new Error('Código de série BCB inválido.');
  }
  if (!Number.isInteger(y) || y < 1994 || y > 2100) {
    throw new Error('Ano inválido para consulta ao Banco Central.');
  }
  return `${BCB_SGS_BASE_URL}/bcdata.sgs.${code}/dados?formato=json&dataInicial=01/01/${y}&dataFinal=31/12/${y}`;
}

export function parseBcbSeriesByMonth(records, expectedYear = null) {
  const byMonth = {};
  if (!Array.isArray(records)) {
    return byMonth;
  }

  for (const row of records) {
    if (!row || typeof row !== 'object') continue;
    const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(String(row.data ?? '').trim());
    if (!match) continue;

    const month = Number(match[2]);
    const year = Number(match[3]);
    if (month < 1 || month > 12) continue;
    if (expectedYear !== null && year !== Number(expectedYear)) continue;

    const rawVal = String(row.valor ?? '').trim().replace(',', '.');
    const val = Number(rawVal);
    if (!Number.isFinite(val)) continue;

    byMonth[month] = val;
  }

  return byMonth;
}

async function fetchBcbSeriesYear(seriesCode, year, fetchImpl) {
  const candidates = [
    buildBcbYearUrl(seriesCode, year),
    buildBcbYearUrl(seriesCode, year).replace(`dataFinal=31/12/${year}`, `dataFinal=30/12/${year}`)
  ];

  let lastStatus = 'NETWORK';
  for (const url of candidates) {
    const response = await fetchImpl(url, {
      headers: { Accept: 'application/json' }
    });
    if (!response || !response.ok) {
      lastStatus = response ? response.status : 'NETWORK';
      continue;
    }
    const text = typeof response.text === 'function' ? await response.text() : null;
    if (text !== null) {
      if (!text.trim()) {
        lastStatus = 'EMPTY';
        continue;
      }
      return parseBcbSeriesByMonth(JSON.parse(text), year);
    }
    const json = await response.json();
    return parseBcbSeriesByMonth(json, year);
  }

  throw new Error(`Falha HTTP ${lastStatus} ao consultar série BCB ${seriesCode}.`);
}

export async function fetchBcbYearBenchmarks(year, fetchImpl) {
  const y = Number(year);
  if (typeof fetchImpl !== 'function') {
    throw new Error('Adaptador fetch não fornecido para consulta ao Banco Central.');
  }

  const [cdiRes, ipcaRes] = await Promise.allSettled([
    fetchBcbSeriesYear(BCB_SGS_SERIES.CDI_MENSAL, y, fetchImpl),
    fetchBcbSeriesYear(BCB_SGS_SERIES.IPCA_MENSAL, y, fetchImpl)
  ]);

  const errors = [];
  const cdiByMonth = cdiRes.status === 'fulfilled' ? cdiRes.value : {};
  const ipcaByMonth = ipcaRes.status === 'fulfilled' ? ipcaRes.value : {};

  if (cdiRes.status === 'rejected') {
    errors.push(cdiRes.reason?.message || 'Erro ao buscar CDI no BCB.');
  }
  if (ipcaRes.status === 'rejected') {
    errors.push(ipcaRes.reason?.message || 'Erro ao buscar IPCA no BCB.');
  }

  return {
    year: y,
    cdiByMonth,
    ipcaByMonth,
    ok: errors.length < 2,
    partial: errors.length === 1,
    errors
  };
}
