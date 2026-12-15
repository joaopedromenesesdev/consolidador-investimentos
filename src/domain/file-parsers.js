// Pure file parsers (CSV/TSV, XLSX, PDF) with zero external runtime dependencies.
// Decompression helpers (inflateRaw / inflateZlib) are injected by the caller.

const XML_ENTITY_MAP = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'"
};

const WIN1252_EXTRA = {
  0x80: '\u20AC', 0x82: '\u201A', 0x83: '\u0192', 0x84: '\u201E',
  0x85: '\u2026', 0x86: '\u2020', 0x87: '\u2021', 0x88: '\u02C6',
  0x89: '\u2030', 0x8A: '\u0160', 0x8B: '\u2039', 0x8C: '\u0152',
  0x8E: '\u017D', 0x91: '\u2018', 0x92: '\u2019', 0x93: '\u201C',
  0x94: '\u201D', 0x95: '\u2022', 0x96: '\u2013', 0x97: '\u2014',
  0x98: '\u02DC', 0x99: '\u2122', 0x9A: '\u0161', 0x9B: '\u203A',
  0x9C: '\u0153', 0x9E: '\u017E', 0x9F: '\u0178'
};

function toUint8Array(input) {
  if (input instanceof Uint8Array) return input;
  if (input instanceof ArrayBuffer) return new Uint8Array(input);
  if (ArrayBuffer.isView(input)) {
    return new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
  }
  return new Uint8Array(0);
}

export function decodeWin1252Byte(code) {
  if (code >= 0x80 && code <= 0x9F && WIN1252_EXTRA[code]) {
    return WIN1252_EXTRA[code];
  }
  return String.fromCharCode(code & 0xFF);
}

export function decodeBytesToText(bytes) {
  const arr = toUint8Array(bytes);
  if (arr.length === 0) return '';
  if (typeof TextDecoder !== 'undefined') {
    try {
      const utf8 = new TextDecoder('utf-8', { fatal: true }).decode(arr);
      return utf8.replace(/^\uFEFF/, '');
    } catch {
      try {
        return new TextDecoder('windows-1252').decode(arr).replace(/^\uFEFF/, '');
      } catch {
        // Fallback below
      }
    }
  }
  let out = '';
  for (let i = 0; i < arr.length; i += 1) {
    out += decodeWin1252Byte(arr[i]);
  }
  return out.replace(/^\uFEFF/, '');
}

function bytesToBinaryString(bytes) {
  const arr = toUint8Array(bytes);
  const chunks = [];
  const chunkSize = 0x8000;
  for (let i = 0; i < arr.length; i += chunkSize) {
    const slice = arr.subarray(i, i + chunkSize);
    let str = '';
    for (let j = 0; j < slice.length; j += 1) {
      str += String.fromCharCode(slice[j]);
    }
    chunks.push(str);
  }
  return chunks.join('');
}

function detectDelimiterFromLines(lines) {
  const sample = lines.slice(0, 10);
  let tabs = 0;
  let semis = 0;
  let commas = 0;
  for (const line of sample) {
    tabs += (line.match(/\t/g) || []).length;
    semis += (line.match(/;/g) || []).length;
    commas += (line.match(/,/g) || []).length;
  }
  if (tabs >= semis && tabs >= commas && tabs > 0) return '\t';
  if (semis >= commas && semis > 0) return ';';
  if (commas > 0) return ',';
  return ';';
}

function splitDelimitedRow(line, delimiter) {
  const cells = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      cells.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  cells.push(current.trim());
  return cells;
}

export function parseCsvBufferOrText(input, sheetName = 'Planilha') {
  const text = typeof input === 'string' ? input.replace(/^\uFEFF/, '') : decodeBytesToText(input);
  const rawLines = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  const nonEmpty = rawLines.filter((l) => l.trim().length > 0);
  if (nonEmpty.length === 0) {
    return {
      kind: 'csv',
      delimiter: ';',
      sheets: [{ name: sheetName, rows: [] }],
      warnings: ['Arquivo CSV/TSV vazio.']
    };
  }
  const delimiter = detectDelimiterFromLines(nonEmpty);
  const rows = nonEmpty.map((line) => splitDelimitedRow(line, delimiter));
  return {
    kind: 'csv',
    delimiter,
    sheets: [{ name: sheetName, rows }],
    warnings: []
  };
}

// ============================================================================
// Minimal ZIP Reader (for .xlsx OOXML packages)
// ============================================================================

function readUint16LE(bytes, offset) {
  return bytes[offset] | (bytes[offset + 1] << 8);
}

function readUint32LE(bytes, offset) {
  return (
    (bytes[offset] |
      (bytes[offset + 1] << 8) |
      (bytes[offset + 2] << 16) |
      (bytes[offset + 3] << 24)) >>> 0
  );
}

export async function readZipEntries(bufferOrBytes, { inflateRaw } = {}) {
  const bytes = toUint8Array(bufferOrBytes);
  if (bytes.length < 22) {
    throw new Error('Arquivo XLSX inválido ou corrompido (tamanho insuficiente).');
  }

  // Locate End of Central Directory (EOCD signature 0x06054b50)
  const minOffset = Math.max(0, bytes.length - 65557);
  let eocdOffset = -1;
  for (let i = bytes.length - 22; i >= minOffset; i -= 1) {
    if (
      bytes[i] === 0x50 &&
      bytes[i + 1] === 0x4B &&
      bytes[i + 2] === 0x05 &&
      bytes[i + 3] === 0x06
    ) {
      eocdOffset = i;
      break;
    }
  }

  if (eocdOffset === -1) {
    throw new Error('Arquivo XLSX inválido (assinatura ZIP não encontrada).');
  }

  const totalEntries = readUint16LE(bytes, eocdOffset + 10);
  const cdOffset = readUint32LE(bytes, eocdOffset + 16);

  const entries = new Map();
  let ptr = cdOffset;

  for (let idx = 0; idx < totalEntries; idx += 1) {
    if (ptr + 46 > bytes.length) break;
    const sig = readUint32LE(bytes, ptr);
    if (sig !== 0x02014b50) break;

    const method = readUint16LE(bytes, ptr + 10);
    const compressedSize = readUint32LE(bytes, ptr + 20);
    const nameLen = readUint16LE(bytes, ptr + 28);
    const extraLen = readUint16LE(bytes, ptr + 30);
    const commentLen = readUint16LE(bytes, ptr + 32);
    const localHeaderOffset = readUint32LE(bytes, ptr + 42);

    const nameBytes = bytes.subarray(ptr + 46, ptr + 46 + nameLen);
    const fileName = decodeBytesToText(nameBytes).replace(/^\/+/, '');

    ptr += 46 + nameLen + extraLen + commentLen;

    if (fileName.endsWith('/')) continue;
    if (localHeaderOffset + 30 > bytes.length) continue;

    const localSig = readUint32LE(bytes, localHeaderOffset);
    if (localSig !== 0x04034b50) continue;

    const localNameLen = readUint16LE(bytes, localHeaderOffset + 26);
    const localExtraLen = readUint16LE(bytes, localHeaderOffset + 28);
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
    const dataEnd = dataStart + compressedSize;
    if (dataEnd > bytes.length) continue;

    const compressedSlice = bytes.subarray(dataStart, dataEnd);
    let contentBytes;
    if (method === 0) {
      contentBytes = compressedSlice;
    } else if (method === 8) {
      if (typeof inflateRaw !== 'function') {
        throw new Error('Descompressor deflate-raw indisponível neste ambiente para ler XLSX.');
      }
      contentBytes = toUint8Array(await inflateRaw(compressedSlice));
    } else {
      continue;
    }

    entries.set(fileName, contentBytes);
  }

  return entries;
}

// ============================================================================
// Lightweight Pure-JS XML Helpers for XLSX
// ============================================================================

function decodeXmlEntities(text) {
  return String(text ?? '').replace(/&(#x[0-9a-fA-F]+|#[0-9]+|[a-zA-Z]+);/g, (match, code) => {
    if (code.startsWith('#x') || code.startsWith('#X')) {
      const cp = Number.parseInt(code.slice(2), 16);
      return Number.isFinite(cp) ? String.fromCodePoint(cp) : match;
    }
    if (code.startsWith('#')) {
      const cp = Number.parseInt(code.slice(1), 10);
      return Number.isFinite(cp) ? String.fromCodePoint(cp) : match;
    }
    return XML_ENTITY_MAP[code] || match;
  });
}

function parseXmlAttributes(attrText) {
  const attrs = {};
  const re = /([a-zA-Z0-9_:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  let m;
  while ((m = re.exec(attrText)) !== null) {
    attrs[m[1]] = decodeXmlEntities(m[2] !== undefined ? m[2] : m[3]);
  }
  return attrs;
}

function colLettersToIndex(letters) {
  let idx = 0;
  const upper = String(letters || '').toUpperCase();
  for (let i = 0; i < upper.length; i += 1) {
    const code = upper.charCodeAt(i) - 64;
    if (code < 1 || code > 26) return -1;
    idx = idx * 26 + code;
  }
  return idx - 1;
}

function parseSharedStringsXml(xml) {
  if (!xml) return [];
  const strings = [];
  const siRegex = /<si(?:\s[^>]*)?>([\s\S]*?)<\/si>/g;
  let m;
  while ((m = siRegex.exec(xml)) !== null) {
    const body = m[1];
    const tRegex = /<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g;
    let tMatch;
    let combined = '';
    while ((tMatch = tRegex.exec(body)) !== null) {
      combined += decodeXmlEntities(tMatch[1]);
    }
    strings.push(combined);
  }
  return strings;
}

function parseWorkbookSheetsXml(workbookXml, relsXml) {
  const relMap = new Map();
  if (relsXml) {
    const relRegex = /<Relationship\s+([^>]*?)\/>/g;
    let m;
    while ((m = relRegex.exec(relsXml)) !== null) {
      const attrs = parseXmlAttributes(m[1]);
      if (attrs.Id && attrs.Target) {
        let target = attrs.Target.replace(/\\/g, '/').replace(/^\/+/, '');
        if (!target.startsWith('xl/')) {
          target = `xl/${target.replace(/^\.\.\//, '')}`;
        }
        relMap.set(attrs.Id, target);
      }
    }
  }

  const sheets = [];
  if (workbookXml) {
    const sheetRegex = /<sheet\s+([^>]*?)\/>/g;
    let m;
    while ((m = sheetRegex.exec(workbookXml)) !== null) {
      const attrs = parseXmlAttributes(m[1]);
      const name = attrs.name || `Aba ${sheets.length + 1}`;
      const rId = attrs['r:id'] || attrs.id;
      const target = (rId && relMap.get(rId)) || `xl/worksheets/sheet${sheets.length + 1}.xml`;
      sheets.push({ name, target });
    }
  }
  return sheets;
}

function parseWorksheetXml(sheetXml, sharedStrings) {
  const rows = [];
  const rowRegex = /<row(?:\s[^>]*)?>([\s\S]*?)<\/row>/g;
  let rowMatch;

  while ((rowMatch = rowRegex.exec(sheetXml)) !== null) {
    const rowContent = rowMatch[1];
    const cellRegex = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;
    let cellMatch;
    const rowCells = [];
    let nextSequentialCol = 0;

    while ((cellMatch = cellRegex.exec(rowContent)) !== null) {
      const attrs = parseXmlAttributes(cellMatch[1]);
      const body = cellMatch[2] || '';

      let colIdx = nextSequentialCol;
      if (attrs.r) {
        const colLetters = attrs.r.replace(/[0-9]+/g, '');
        const parsedCol = colLettersToIndex(colLetters);
        if (parsedCol >= 0) colIdx = parsedCol;
      }
      nextSequentialCol = colIdx + 1;

      const type = attrs.t || '';
      let value = '';

      if (type === 'inlineStr') {
        const tRegex = /<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g;
        let tm;
        while ((tm = tRegex.exec(body)) !== null) {
          value += decodeXmlEntities(tm[1]);
        }
      } else {
        const vMatch = /<v(?:\s[^>]*)?>([\s\S]*?)<\/v>/.exec(body);
        const rawV = vMatch ? decodeXmlEntities(vMatch[1]) : '';
        if (type === 's') {
          const sIdx = Number.parseInt(rawV, 10);
          value = Number.isInteger(sIdx) && sharedStrings[sIdx] !== undefined ? sharedStrings[sIdx] : '';
        } else if (type === 'b') {
          value = rawV === '1' ? 'TRUE' : 'FALSE';
        } else {
          value = rawV;
        }
      }

      while (rowCells.length < colIdx) {
        rowCells.push('');
      }
      rowCells[colIdx] = String(value ?? '').trim();
    }

    if (rowCells.some((cell) => cell !== '')) {
      rows.push(rowCells);
    }
  }

  return rows;
}

export async function parseXlsxBuffer(bufferOrBytes, { inflateRaw } = {}) {
  const zipEntries = await readZipEntries(bufferOrBytes, { inflateRaw });
  const sharedStringsBytes = zipEntries.get('xl/sharedStrings.xml');
  const sharedStrings = sharedStringsBytes
    ? parseSharedStringsXml(decodeBytesToText(sharedStringsBytes))
    : [];

  const workbookBytes = zipEntries.get('xl/workbook.xml');
  const relsBytes = zipEntries.get('xl/_rels/workbook.xml.rels');

  let sheetDefs = parseWorkbookSheetsXml(
    workbookBytes ? decodeBytesToText(workbookBytes) : '',
    relsBytes ? decodeBytesToText(relsBytes) : ''
  );

  if (sheetDefs.length === 0) {
    sheetDefs = Array.from(zipEntries.keys())
      .filter((k) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(k))
      .sort()
      .map((target, idx) => ({ name: `Aba ${idx + 1}`, target }));
  }

  const sheets = [];
  for (const def of sheetDefs) {
    const wsBytes = zipEntries.get(def.target);
    if (!wsBytes) continue;
    const rows = parseWorksheetXml(decodeBytesToText(wsBytes), sharedStrings);
    sheets.push({ name: def.name, rows });
  }

  const warnings = [];
  if (sheets.length === 0) {
    warnings.push('Nenhuma aba com dados foi encontrada no arquivo XLSX.');
  }

  return {
    kind: 'xlsx',
    sheets,
    warnings
  };
}

// ============================================================================
// Pure-JS PDF Text Extractor (FlateDecode + Text Operators)
// ============================================================================

function decodePdfLiteralString(raw) {
  let out = '';
  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i];
    if (ch !== '\\') {
      out += decodeWin1252Byte(raw.charCodeAt(i));
      continue;
    }
    i += 1;
    if (i >= raw.length) break;
    const next = raw[i];
    if (next === 'n') out += '\n';
    else if (next === 'r') out += '\r';
    else if (next === 't') out += '\t';
    else if (next === 'b') out += '\b';
    else if (next === 'f') out += '\f';
    else if (next === '(' || next === ')' || next === '\\') out += next;
    else if (next === '\r') {
      if (raw[i + 1] === '\n') i += 1;
    } else if (next === '\n') {
      // Escaped line break
    } else if (next >= '0' && next <= '7') {
      let oct = next;
      if (raw[i + 1] >= '0' && raw[i + 1] <= '7') {
        oct += raw[i + 1];
        i += 1;
        if (raw[i + 1] >= '0' && raw[i + 1] <= '7') {
          oct += raw[i + 1];
          i += 1;
        }
      }
      out += decodeWin1252Byte(Number.parseInt(oct, 8));
    } else {
      out += next;
    }
  }
  return out;
}

function hexToUnicodeString(hex) {
  const clean = String(hex ?? '').replace(/\s+/g, '');
  if (!clean) return '';
  const padded = clean.length % 2 === 1 ? `0${clean}` : clean;
  if (padded.length >= 4 && padded.length % 4 === 0) {
    let out = '';
    for (let i = 0; i < padded.length; i += 4) {
      const cp = Number.parseInt(padded.slice(i, i + 4), 16);
      if (Number.isFinite(cp) && cp > 0) out += String.fromCharCode(cp);
    }
    return out;
  }
  const cp = Number.parseInt(padded, 16);
  return Number.isFinite(cp) ? decodeWin1252Byte(cp) : '';
}

function parseToUnicodeCMap(streamText, cmapMap) {
  // beginbfchar ... endbfchar: <src> <dst>
  const bfCharRe = /beginbfchar([\s\S]*?)endbfchar/g;
  let m;
  while ((m = bfCharRe.exec(streamText)) !== null) {
    const pairRe = /<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>/g;
    let pm;
    while ((pm = pairRe.exec(m[1])) !== null) {
      const key = pm[1].toUpperCase();
      const val = hexToUnicodeString(pm[2]);
      if (val) cmapMap.set(key, val);
    }
  }

  // beginbfrange ... endbfrange: <start> <end> <dst> or <start> <end> [<d1> <d2> ...]
  const bfRangeRe = /beginbfrange([\s\S]*?)endbfrange/g;
  while ((m = bfRangeRe.exec(streamText)) !== null) {
    const body = m[1];
    const rangeRe = /<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>\s*(?:<([0-9a-fA-F]+)>|\[([\s\S]*?)\])/g;
    let rm;
    while ((rm = rangeRe.exec(body)) !== null) {
      const startHex = rm[1];
      const startCode = Number.parseInt(startHex, 16);
      const endCode = Number.parseInt(rm[2], 16);
      const hexLen = startHex.length;
      if (!Number.isFinite(startCode) || !Number.isFinite(endCode) || endCode < startCode || endCode - startCode > 512) {
        continue;
      }
      if (rm[3]) {
        let dstCode = Number.parseInt(rm[3], 16);
        for (let code = startCode; code <= endCode; code += 1) {
          const key = code.toString(16).toUpperCase().padStart(hexLen, '0');
          cmapMap.set(key, String.fromCodePoint(dstCode));
          dstCode += 1;
        }
      } else if (rm[4]) {
        const arrHexes = [...rm[4].matchAll(/<([0-9a-fA-F]+)>/g)].map((x) => x[1]);
        for (let offset = 0; offset < arrHexes.length && startCode + offset <= endCode; offset += 1) {
          const key = (startCode + offset).toString(16).toUpperCase().padStart(hexLen, '0');
          const val = hexToUnicodeString(arrHexes[offset]);
          if (val) cmapMap.set(key, val);
        }
      }
    }
  }
}

function decodePdfHexString(hex, cmapMap = null) {
  const clean = String(hex ?? '').replace(/\s+/g, '').toUpperCase();
  if (!clean) return '';
  const padded = clean.length % 2 === 1 ? `${clean}0` : clean;

  // Try ToUnicode CMap decoding first when available
  if (cmapMap && cmapMap.size > 0) {
    if (padded.length % 4 === 0) {
      let matched = 0;
      let total = 0;
      let out = '';
      for (let i = 0; i < padded.length; i += 4) {
        const k4 = padded.slice(i, i + 4);
        total += 1;
        if (cmapMap.has(k4)) {
          out += cmapMap.get(k4);
          matched += 1;
        } else {
          const code = Number.parseInt(k4, 16);
          out += code >= 32 && code <= 126 ? String.fromCharCode(code) : '';
        }
      }
      if (total > 0 && matched / total >= 0.5) {
        return out;
      }
    }
    let matched2 = 0;
    let total2 = 0;
    let out2 = '';
    for (let i = 0; i < padded.length; i += 2) {
      const k2 = padded.slice(i, i + 2);
      total2 += 1;
      if (cmapMap.has(k2)) {
        out2 += cmapMap.get(k2);
        matched2 += 1;
      } else {
        out2 += decodeWin1252Byte(Number.parseInt(k2, 16));
      }
    }
    if (total2 > 0 && matched2 / total2 >= 0.5) {
      return out2;
    }
  }

  const bytes = [];
  for (let i = 0; i < padded.length; i += 2) {
    const val = Number.parseInt(padded.slice(i, i + 2), 16);
    if (Number.isFinite(val)) bytes.push(val);
  }
  // UTF-16BE BOM
  if (bytes.length >= 2 && bytes[0] === 0xFE && bytes[1] === 0xFF) {
    let out = '';
    for (let i = 2; i + 1 < bytes.length; i += 2) {
      out += String.fromCharCode((bytes[i] << 8) | bytes[i + 1]);
    }
    return out;
  }
  let out = '';
  for (const b of bytes) {
    out += decodeWin1252Byte(b);
  }
  return out;
}

function tokenizePdfContent(content, cmapMap = null) {
  const tokens = [];
  const len = content.length;
  let i = 0;

  while (i < len) {
    const ch = content[i];

    // Whitespace
    if (ch <= ' ') {
      i += 1;
      continue;
    }

    // Comment
    if (ch === '%') {
      while (i < len && content[i] !== '\n' && content[i] !== '\r') i += 1;
      continue;
    }

    // Literal string (...)
    if (ch === '(') {
      let depth = 1;
      let start = i + 1;
      i += 1;
      while (i < len && depth > 0) {
        if (content[i] === '\\') {
          i += 2;
          continue;
        }
        if (content[i] === '(') depth += 1;
        else if (content[i] === ')') depth -= 1;
        i += 1;
      }
      const raw = content.slice(start, Math.max(start, i - 1));
      tokens.push({ type: 'str', value: decodePdfLiteralString(raw) });
      continue;
    }

    // Hex string <...> (not dict <<...>>)
    if (ch === '<') {
      if (content[i + 1] === '<') {
        tokens.push({ type: 'op', value: '<<' });
        i += 2;
        continue;
      }
      const end = content.indexOf('>', i + 1);
      if (end === -1) break;
      const hex = content.slice(i + 1, end);
      tokens.push({ type: 'str', value: decodePdfHexString(hex, cmapMap) });
      i = end + 1;
      continue;
    }

    if (ch === '>' && content[i + 1] === '>') {
      tokens.push({ type: 'op', value: '>>' });
      i += 2;
      continue;
    }

    if (ch === '[' || ch === ']') {
      tokens.push({ type: 'bracket', value: ch });
      i += 1;
      continue;
    }

    // Read word/number/name
    const start = i;
    while (
      i < len &&
      content[i] > ' ' &&
      !'()<>[]/%'.includes(content[i])
    ) {
      i += 1;
    }
    if (i === start) {
      // Name /Foo
      if (ch === '/') {
        i += 1;
        while (i < len && content[i] > ' ' && !'()<>[]/%'.includes(content[i])) i += 1;
        tokens.push({ type: 'name', value: content.slice(start, i) });
      } else {
        i += 1;
      }
      continue;
    }

    const word = content.slice(start, i);
    const num = Number(word);
    if (Number.isFinite(num) && /^[-+]?(\d+\.?\d*|\.\d+)$/.test(word)) {
      tokens.push({ type: 'num', value: num });
    } else {
      tokens.push({ type: 'op', value: word });
    }
  }

  return tokens;
}

function extractLinesFromPdfContentStream(content, cmapMap = null) {
  const tokens = tokenizePdfContent(content, cmapMap);
  const fragments = [];
  let inTextBlock = false;
  let currentX = 0;
  let currentY = 0;
  let hasExplicitCoords = false;
  let leading = 12;
  let seq = 0;
  const operands = [];

  const pushFragment = (text) => {
    const cleaned = String(text ?? '').replace(/\s+/g, ' ').trim();
    if (!cleaned) return;
    fragments.push({
      text: cleaned,
      x: currentX,
      y: currentY,
      hasCoords: hasExplicitCoords,
      seq
    });
    seq += 1;
  };

  for (let i = 0; i < tokens.length; i += 1) {
    const tok = tokens[i];

    if (tok.type === 'bracket' && tok.value === '[') {
      const arr = [];
      i += 1;
      while (i < tokens.length && !(tokens[i].type === 'bracket' && tokens[i].value === ']')) {
        arr.push(tokens[i]);
        i += 1;
      }
      operands.push({ type: 'array', value: arr });
      continue;
    }

    if (tok.type !== 'op') {
      operands.push(tok);
      continue;
    }

    const op = tok.value;

    if (op === 'BT') {
      inTextBlock = true;
      currentX = 0;
      currentY = 0;
      operands.length = 0;
      continue;
    }

    if (op === 'ET') {
      inTextBlock = false;
      operands.length = 0;
      continue;
    }

    if (!inTextBlock) {
      operands.length = 0;
      continue;
    }

    if (op === 'TL') {
      const val = operands[operands.length - 1];
      if (val && val.type === 'num' && val.value !== 0) {
        leading = Math.abs(val.value);
      }
    } else if (op === 'T*') {
      currentY -= leading;
      hasExplicitCoords = true;
    } else if (op === 'Td' || op === 'TD') {
      const ty = operands.length >= 1 && operands[operands.length - 1].type === 'num'
        ? operands[operands.length - 1].value
        : 0;
      const tx = operands.length >= 2 && operands[operands.length - 2].type === 'num'
        ? operands[operands.length - 2].value
        : 0;
      if (op === 'TD' && ty !== 0) leading = Math.abs(ty);
      currentX += tx;
      currentY += ty;
      hasExplicitCoords = true;
    } else if (op === 'Tm') {
      const f = operands.length >= 1 && operands[operands.length - 1].type === 'num'
        ? operands[operands.length - 1].value
        : null;
      const e = operands.length >= 2 && operands[operands.length - 2].type === 'num'
        ? operands[operands.length - 2].value
        : null;
      if (e !== null) currentX = e;
      if (f !== null) currentY = f;
      hasExplicitCoords = true;
    } else if (op === 'Tj' || op === "'" || op === '"') {
      if (op === "'" || op === '"') {
        currentY -= leading;
      }
      const last = operands[operands.length - 1];
      if (last && last.type === 'str') {
        pushFragment(last.value);
      }
    } else if (op === 'TJ') {
      const last = operands[operands.length - 1];
      if (last && last.type === 'array') {
        let combined = '';
        for (const item of last.value) {
          if (item.type === 'str') {
            combined += item.value;
          } else if (item.type === 'num' && item.value < -180) {
            if (combined && !combined.endsWith(' ') && !combined.endsWith('\t')) {
              combined += ' ';
            }
          }
        }
        pushFragment(combined);
      }
    }

    operands.length = 0;
  }

  if (fragments.length === 0) return [];

  // If coordinates were tracked, group visual rows by Y (top-to-bottom) and sort columns by X (left-to-right)
  if (hasExplicitCoords) {
    const sorted = [...fragments].sort((a, b) => {
      if (Math.abs(b.y - a.y) > 2.5) return b.y - a.y;
      if (Math.abs(a.x - b.x) > 1) return a.x - b.x;
      return a.seq - b.seq;
    });

    const rows = [];
    let currentRow = null;

    for (const frag of sorted) {
      if (!currentRow || Math.abs(frag.y - currentRow.y) > 2.5) {
        currentRow = { y: frag.y, parts: [frag] };
        rows.push(currentRow);
      } else {
        currentRow.parts.push(frag);
      }
    }

    return rows
      .map((row) => {
        row.parts.sort((a, b) => (Math.abs(a.x - b.x) > 1 ? a.x - b.x : a.seq - b.seq));
        let line = '';
        for (let i = 0; i < row.parts.length; i += 1) {
          const part = row.parts[i];
          if (i > 0) {
            const dx = part.x - row.parts[i - 1].x;
            line += dx > 25 ? '\t' : ' ';
          }
          line += part.text;
        }
        return line.trim();
      })
      .filter(Boolean);
  }

  return fragments.map((f) => f.text);
}

export async function parsePdfBuffer(bufferOrBytes, { inflateZlib } = {}) {
  const bytes = toUint8Array(bufferOrBytes);
  const bin = bytesToBinaryString(bytes);

  if (!bin.includes('%PDF')) {
    throw new Error('Arquivo PDF inválido (cabeçalho %PDF não encontrado).');
  }

  const decodedStreams = [];
  const cmapMap = new Map();
  let cursor = 0;

  while (cursor < bin.length) {
    const streamIdx = bin.indexOf('stream', cursor);
    if (streamIdx === -1) break;

    // Ensure "stream" is a standalone PDF keyword (not part of "endstream" or another token)
    const prevChar = streamIdx > 0 ? bin[streamIdx - 1] : '\n';
    const nextChar = bin[streamIdx + 6] || '';
    if (!/[\s>\]]/.test(prevChar) || (nextChar !== '\r' && nextChar !== '\n')) {
      cursor = streamIdx + 6;
      continue;
    }

    const endStreamIdx = bin.indexOf('endstream', streamIdx + 6);
    if (endStreamIdx === -1) break;

    // Inspect preceding dictionary (up to 600 chars back)
    const dictStart = Math.max(0, streamIdx - 600);
    const preceding = bin.slice(dictStart, streamIdx);
    const isImage = /\/Subtype\s*\/Image\b/i.test(preceding);
    const isFlate = /\/FlateDecode\b/i.test(preceding);

    let dataStart = streamIdx + 6;
    if (bin[dataStart] === '\r' && bin[dataStart + 1] === '\n') {
      dataStart += 2;
    } else if (bin[dataStart] === '\n' || bin[dataStart] === '\r') {
      dataStart += 1;
    }

    // Per PDF spec, at most one EOL precedes "endstream"
    let dataEnd = endStreamIdx;
    if (dataEnd - 2 >= dataStart && bin[dataEnd - 2] === '\r' && bin[dataEnd - 1] === '\n') {
      dataEnd -= 2;
    } else if (dataEnd - 1 >= dataStart && (bin[dataEnd - 1] === '\n' || bin[dataEnd - 1] === '\r')) {
      dataEnd -= 1;
    }

    cursor = endStreamIdx + 9;
    if (isImage || dataEnd <= dataStart) continue;

    let streamText = '';
    if (isFlate) {
      if (typeof inflateZlib === 'function') {
        try {
          const slice = bytes.subarray(dataStart, dataEnd);
          const inflated = toUint8Array(await inflateZlib(slice));
          streamText = bytesToBinaryString(inflated);
        } catch {
          try {
            const fullSlice = bytes.subarray(dataStart, endStreamIdx);
            const inflated = toUint8Array(await inflateZlib(fullSlice));
            streamText = bytesToBinaryString(inflated);
          } catch {
            // Ignore non-standard/predictor compressed streams
            continue;
          }
        }
      }
    } else {
      streamText = bin.slice(dataStart, dataEnd);
    }

    if (!streamText) continue;

    if (streamText.includes('beginbfchar') || streamText.includes('beginbfrange')) {
      parseToUnicodeCMap(streamText, cmapMap);
    }
    if (streamText.includes('BT') && (streamText.includes('Tj') || streamText.includes('TJ'))) {
      decodedStreams.push(streamText);
    }
  }

  const allLines = [];
  for (const streamText of decodedStreams) {
    const extracted = extractLinesFromPdfContentStream(streamText, cmapMap);
    for (const line of extracted) {
      allLines.push(line);
    }
  }

  const readableChars = allLines.join(' ').replace(/[^a-zA-Z0-9À-ÿ.,/%$R\-\s]/g, '').length;
  const totalChars = allLines.join(' ').length;
  const isLowConfidence =
    allLines.length === 0 ||
    (totalChars > 0 && readableChars / totalChars < 0.65);

  const warnings = [];
  if (allLines.length === 0) {
    warnings.push(
      'Não foi possível extrair texto legível deste PDF (pode ser imagem/escaneado ou fonte codificada). Copie o texto do PDF e cole na caixa abaixo.'
    );
  } else if (isLowConfidence) {
    warnings.push(
      'O PDF usa codificação personalizada com baixa legibilidade. Revise os ativos extraídos ou cole o texto copiado do PDF abaixo.'
    );
  }

  return {
    kind: 'pdf',
    lines: allLines,
    rawText: allLines.join('\n'),
    isLowConfidence,
    warnings
  };
}

export async function parseUploadedFile(
  { name = '', bytes = null, text = null } = {},
  { inflateRaw, inflateZlib } = {}
) {
  const lowerName = String(name || '').toLowerCase();
  const arr = bytes ? toUint8Array(bytes) : null;

  const isZipSig =
    arr && arr.length >= 4 && arr[0] === 0x50 && arr[1] === 0x4B && arr[2] === 0x03 && arr[3] === 0x04;
  const isPdfSig =
    arr && arr.length >= 4 && arr[0] === 0x25 && arr[1] === 0x50 && arr[2] === 0x44 && arr[3] === 0x46;

  if (lowerName.endsWith('.xlsx') || isZipSig) {
    return parseXlsxBuffer(arr, { inflateRaw });
  }
  if (lowerName.endsWith('.pdf') || isPdfSig) {
    return parsePdfBuffer(arr, { inflateZlib });
  }
  return parseCsvBufferOrText(text !== null ? text : arr, name || 'Planilha');
}
