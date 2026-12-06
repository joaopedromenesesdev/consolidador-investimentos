export const DEFAULT_STORAGE_KEY = 'consolidador_investimento_state_v1';

export const SAMPLE_CLIENT_NAME = 'Carteira Teste (XP/Bradesco/Itaú/BTG)';

export const SAMPLE_PORTFOLIO_ENTRIES = Object.freeze([
  { instituicao: 'XP', saldoInicial: 3_000_000, rendimentoPct: 1.15 },
  { instituicao: 'Bradesco', saldoInicial: 300_000, rendimentoPct: 0.95 },
  { instituicao: 'Itaú', saldoInicial: 5_000_000, rendimentoPct: 1.02 },
  { instituicao: 'BTG', saldoInicial: 10_000_000, rendimentoPct: 1.01 }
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
    clients: [defaultClient]
  };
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
      years: c.years && typeof c.years === 'object' ? c.years : {}
    }));

  if (clients.length === 0) {
    return createInitialState();
  }

  const activeExists = clients.some((c) => c.id === raw.activeClientId);
  return {
    activeClientId: activeExists ? raw.activeClientId : clients[0].id,
    clients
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
      return normalizeState(JSON.parse(serialized));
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
      const saldoInicial = Number(payload?.saldoInicial);
      const rendimentoPct = Number(payload?.rendimentoPct);

      if (!instituicao) {
        throw new Error('Instituição é obrigatória.');
      }
      if (!Number.isFinite(saldoInicial) || saldoInicial < 0) {
        throw new Error('Saldo inicial inválido.');
      }
      if (!Number.isFinite(rendimentoPct)) {
        throw new Error('Rendimento inválido.');
      }

      const bucket = ensureMonthBucket(client, year, month);
      const entry = {
        id: generateId('ent'),
        instituicao,
        saldoInicial,
        rendimentoPct
      };
      bucket.push(entry);
      persist();
      return clone(entry);
    },

    updateEntry(year, month, entryId, payload) {
      const client = findClient(state.activeClientId);
      if (!client) {
        return null;
      }
      const bucket = ensureMonthBucket(client, year, month);
      const target = bucket.find((item) => item.id === entryId);
      if (!target) {
        return null;
      }

      const instituicao = String(payload?.instituicao ?? '').trim();
      const saldoInicial = Number(payload?.saldoInicial);
      const rendimentoPct = Number(payload?.rendimentoPct);

      if (!instituicao || !Number.isFinite(saldoInicial) || saldoInicial < 0 || !Number.isFinite(rendimentoPct)) {
        throw new Error('Dados de lançamento inválidos.');
      }

      target.instituicao = instituicao;
      target.saldoInicial = saldoInicial;
      target.rendimentoPct = rendimentoPct;
      persist();
      return clone(target);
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
      sampleClient.years[yKey][mKey] = SAMPLE_PORTFOLIO_ENTRIES.map((item) => ({
        id: generateId('ent'),
        instituicao: item.instituicao,
        saldoInicial: item.saldoInicial,
        rendimentoPct: item.rendimentoPct
      }));

      state.activeClientId = sampleClient.id;
      persist();
      return clone(sampleClient);
    }
  };
}
