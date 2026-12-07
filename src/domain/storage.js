export const DEFAULT_STORAGE_KEY = 'consolidador_investimento_state_v1';

export const SAMPLE_CLIENT_NAME = 'Carteira Demo (Multi-Fundos / Bancos)';

export const SAMPLE_PORTFOLIO_ENTRIES = Object.freeze([
  { instituicao: 'Safra', fundo: 'Safra Prev Soberano', valor: 1_500_000, retornoPct: 1.15 },
  { instituicao: 'Safra', fundo: 'Kinea Alpes Prev', valor: 500_000, retornoPct: -0.4 },
  { instituicao: 'BTG', fundo: 'BTG Pactual Tesouro Selic', valor: 2_500_000, retornoPct: 1.05 },
  { instituicao: 'BTG', fundo: 'BTG Macro FIC FIM', valor: 1_500_000, retornoPct: 1.45 },
  { instituicao: 'Itaú', fundo: 'Itaú Private Renda Fixa', valor: 1_500_000, retornoPct: 1.02 },
  { instituicao: 'Itaú', fundo: 'Itaú Ações Dividendos', valor: 500_000, retornoPct: 0.6 },
  { instituicao: 'XP', fundo: 'XP Macro Plus FIC FIM', valor: 1_200_000, retornoPct: 1.25 },
  { instituicao: 'Bradesco', fundo: 'Bradesco Prime DI', valor: 800_000, retornoPct: 0.95 }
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

  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id : generateId('ent'),
    instituicao,
    fundo,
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
      const entry = {
        id: generateId('ent'),
        instituicao,
        fundo,
        valor,
        retornoPct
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
      const fundo = String(payload?.fundo ?? '').trim();
      const valor = Number(payload?.valor);
      const retornoPct = Number(payload?.retornoPct);

      if (!instituicao || !fundo || !Number.isFinite(valor) || valor < 0 || !Number.isFinite(retornoPct)) {
        throw new Error('Dados de lançamento inválidos.');
      }

      target.instituicao = instituicao;
      target.fundo = fundo;
      target.valor = valor;
      target.retornoPct = retornoPct;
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
        fundo: item.fundo,
        valor: item.valor,
        retornoPct: item.retornoPct
      }));

      state.activeClientId = sampleClient.id;
      persist();
      return clone(sampleClient);
    }
  };
}
