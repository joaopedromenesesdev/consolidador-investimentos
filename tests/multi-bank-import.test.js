import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import {
  parseCsvBufferOrText,
  parseXlsxBuffer,
  parsePdfBuffer,
  parseUploadedFile
} from '../src/domain/file-parsers.js';
import {
  extractEntriesFromRows,
  extractEntriesFromPdfLines,
  inferirClassificacaoAtivo,
  summarizeConsolidatedBatch
} from '../src/domain/bank-profiles.js';
import { consolidarMes } from '../src/domain/calculator.js';
import { createPortfolioStore, DEFAULT_STORAGE_KEY } from '../src/domain/storage.js';

const NODE_DECOMPRESSORS = {
  inflateRaw: (bytes) => new Uint8Array(zlib.inflateRawSync(Buffer.from(bytes))),
  inflateZlib: (bytes) => new Uint8Array(zlib.inflateSync(Buffer.from(bytes)))
};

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

// Helper to build a real compressed ZIP/XLSX binary in memory for testing
function buildZipBuffer(fileMap) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const [name, content] of Object.entries(fileMap)) {
    const nameBuf = Buffer.from(name, 'utf8');
    const rawBuf = Buffer.isBuffer(content) ? content : Buffer.from(String(content), 'utf8');
    const compressed = zlib.deflateRawSync(rawBuf);

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4); // version
    localHeader.writeUInt16LE(0, 6); // flags
    localHeader.writeUInt16LE(8, 8); // method: deflate
    localHeader.writeUInt16LE(0, 10);
    localHeader.writeUInt16LE(0, 12);
    localHeader.writeUInt32LE(0, 14); // crc (ignored by reader)
    localHeader.writeUInt32LE(compressed.length, 18);
    localHeader.writeUInt32LE(rawBuf.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);

    localParts.push(localHeader, nameBuf, compressed);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(0, 8);
    centralHeader.writeUInt16LE(8, 10); // deflate
    centralHeader.writeUInt16LE(0, 12);
    centralHeader.writeUInt16LE(0, 14);
    centralHeader.writeUInt32LE(0, 16);
    centralHeader.writeUInt32LE(compressed.length, 20);
    centralHeader.writeUInt32LE(rawBuf.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE(0, 38);
    centralHeader.writeUInt32LE(offset, 42);

    centralParts.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + compressed.length;
  }

  const centralDir = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(Object.keys(fileMap).length, 8);
  eocd.writeUInt16LE(Object.keys(fileMap).length, 10);
  eocd.writeUInt32LE(centralDir.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return new Uint8Array(Buffer.concat([...localParts, centralDir, eocd]));
}

// Helper to build a real compressed PDF in memory with FlateDecode text stream
function buildSimplePdfBuffer(contentStreamText) {
  const compressed = zlib.deflateSync(Buffer.from(contentStreamText, 'latin1'));
  const header = Buffer.from('%PDF-1.4\n1 0 obj\n<< /Length ' + compressed.length + ' /Filter /FlateDecode >>\nstream\n', 'latin1');
  const footer = Buffer.from('\nendstream\nendobj\n%%EOF\n', 'latin1');
  return new Uint8Array(Buffer.concat([header, compressed, footer]));
}

test('@spec:AC-023 Parser nativo de XLSX lê múltiplas abas, sharedStrings, células inline e colunas puladas', async () => {
  const xlsxBytes = buildZipBuffer({
    'xl/workbook.xml': `<?xml version="1.0" encoding="UTF-8"?>
      <workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
        <sheets>
          <sheet name="Posicao XP" sheetId="1" r:id="rId1"/>
          <sheet name="Resumo" sheetId="2" r:id="rId2"/>
        </sheets>
      </workbook>`,
    'xl/_rels/workbook.xml.rels': `<?xml version="1.0" encoding="UTF-8"?>
      <Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
        <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
        <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/>
      </Relationships>`,
    'xl/sharedStrings.xml': `<?xml version="1.0" encoding="UTF-8"?>
      <sst count="6" uniqueCount="6">
        <si><t>Ativo</t></si>
        <si><t>Taxa</t></si>
        <si><t>R$ Bruto</t></si>
        <si><t>INFLAÇÃO</t></si>
        <si><t>NTN-B 2035 IPCA+</t></si>
        <si><t>PREV</t></si>
      </sst>`,
    'xl/worksheets/sheet1.xml': `<?xml version="1.0" encoding="UTF-8"?>
      <worksheet>
        <sheetData>
          <row r="1"><c r="A1" t="inlineStr"><is><t>Relatório XP Investimentos</t></is></c></row>
          <row r="3">
            <c r="A3" t="s"><v>0</v></c>
            <c r="C3" t="s"><v>1</v></c>
            <c r="E3" t="s"><v>2</v></c>
          </row>
          <row r="4"><c r="A4" t="s"><v>3</v></c><c r="E4"><v>1500000</v></c></row>
          <row r="5">
            <c r="A5" t="s"><v>4</v></c>
            <c r="C5" t="s"><v>5</v></c>
            <c r="E5"><v>1500000.50</v></c>
          </row>
          <row r="6">
            <c r="A6" t="inlineStr"><is><t>LCI Banco XP 95% CDI</t></is></c>
            <c r="E6"><v>500000</v></c>
          </row>
          <row r="7">
            <c r="A7" t="inlineStr"><is><t>Total</t></is></c>
            <c r="E7"><v>2000000.50</v></c>
          </row>
        </sheetData>
      </worksheet>`,
    'xl/worksheets/sheet2.xml': `<?xml version="1.0" encoding="UTF-8"?>
      <worksheet><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>OK</t></is></c></row></sheetData></worksheet>`
  });

  const parsed = await parseXlsxBuffer(xlsxBytes, NODE_DECOMPRESSORS);
  assert.equal(parsed.kind, 'xlsx');
  assert.equal(parsed.sheets.length, 2);
  assert.equal(parsed.sheets[0].name, 'Posicao XP');
  assert.equal(parsed.sheets[1].name, 'Resumo');

  const extracted = extractEntriesFromRows(parsed.sheets[0].rows, { instituicao: 'XP' });
  assert.equal(extracted.entries.length, 2);
  assert.equal(extracted.subtotal, 2_000_000.5);

  // Linha 5: bloco INFLAÇÃO + Taxa = PREV => classe Inflação, tipoAtivo Previdência, retornoInferido true (0%)
  assert.equal(extracted.entries[0].fundo, 'NTN-B 2035 IPCA+');
  assert.equal(extracted.entries[0].classe, 'Inflação');
  assert.equal(extracted.entries[0].tipoAtivo, 'Previdência');
  assert.equal(extracted.entries[0].retornoPct, 0);
  assert.equal(extracted.entries[0].retornoInferido, true);

  // Linha 6: LCI detectado automaticamente como Isento e Renda Fixa
  assert.equal(extracted.entries[1].fundo, 'LCI Banco XP 95% CDI');
  assert.equal(extracted.entries[1].tributacao, 'Isento');
  assert.equal(extracted.entries[1].tipoAtivo, 'Renda Fixa (Emissão Bancária, Crédito Privado, TPF)');
});

test('@spec:AC-024 Parser nativo de PDF extrai ativos com FlateDecode e sinaliza PDF sem texto como baixa confiança', async () => {
  const pdfStream = [
    'BT',
    '/F1 10 Tf',
    '1 0 0 1 40 760 Tm',
    '(Relatorio Posicao Safra) Tj',
    '1 0 0 1 40 730 Tm',
    '(LCI Safra 2028) Tj',
    '1 0 0 1 260 730 Tm',
    '(R$ 800.000,00) Tj',
    '1 0 0 1 380 730 Tm',
    '(0,95%) Tj',
    '1 0 0 1 40 710 Tm',
    '[(Safra Prev VGBL) -250 (1.200.000,00) -250 (1,12%)] TJ',
    '1 0 0 1 40 690 Tm',
    '(Total Geral 2.000.000,00) Tj',
    'ET'
  ].join('\n');

  const pdfBytes = buildSimplePdfBuffer(pdfStream);
  const parsedPdf = await parseUploadedFile(
    { name: 'extrato-safra.pdf', bytes: pdfBytes },
    NODE_DECOMPRESSORS
  );
  assert.equal(parsedPdf.kind, 'pdf');
  assert.equal(parsedPdf.isLowConfidence, false);

  const extracted = extractEntriesFromPdfLines(parsedPdf.lines, { instituicao: 'Safra' });
  assert.equal(extracted.entries.length, 2);
  assert.equal(extracted.subtotal, 2_000_000);
  assert.equal(extracted.entries[0].tributacao, 'Isento');
  assert.equal(extracted.entries[0].retornoPct, 0.95);
  assert.equal(extracted.entries[0].retornoInferido, false);
  assert.equal(extracted.entries[1].tributacao, 'VGBL');
  assert.equal(extracted.entries[1].tipoAtivo, 'Previdência');
  assert.equal(extracted.entries[1].retornoPct, 1.12);

  // PDF com ToUnicode CMap + células da tabela em blocos BT/ET fora de ordem (coordenadas X/Y) + 2 colunas de valor (Aplicado | Bruto)
  const cmapStream = [
    '/CIDInit /ProcSet findresource begin',
    '1 beginbfchar',
    '<0001> <0043>', // C
    'endbfchar',
    '1 beginbfrange',
    '<0002> <0004> [<0044> <0042> <0020>]', // D, B, ' '
    'endbfrange',
    'end'
  ].join('\n');
  const coordPageStream = [
    'BT 1 0 0 1 260 720 Tm (R$ 490.000,00) Tj ET',
    'BT 1 0 0 1 40 720 Tm <0001000200030004> Tj (BTG 110% CDI) Tj ET',
    'BT 1 0 0 1 380 720 Tm (R$ 500.000,00) Tj ET',
    'BT 1 0 0 1 480 720 Tm (1,08%) Tj ET',
    'BT 1 0 0 1 40 700 Tm (NTN-B 2035 IPCA+) Tj ET',
    'BT 1 0 0 1 380 688 Tm (R$ 300.000,00) Tj ET'
  ].join('\n');
  const cmapCompressed = zlib.deflateSync(Buffer.from(cmapStream, 'latin1'));
  const pageCompressed = zlib.deflateSync(Buffer.from(coordPageStream, 'latin1'));
  const multiStreamPdf = new Uint8Array(
    Buffer.concat([
      Buffer.from(`%PDF-1.4\n1 0 obj\n<< /Length ${cmapCompressed.length} /Filter /FlateDecode >>\nstream\n`, 'latin1'),
      cmapCompressed,
      Buffer.from(`\nendstream\nendobj\n2 0 obj\n<< /Length ${pageCompressed.length} /Filter /FlateDecode >>\nstream\n`, 'latin1'),
      pageCompressed,
      Buffer.from('\nendstream\nendobj\n%%EOF\n', 'latin1')
    ])
  );
  const parsedCmapPdf = await parsePdfBuffer(multiStreamPdf, NODE_DECOMPRESSORS);
  assert.equal(parsedCmapPdf.isLowConfidence, false);
  const cmapExtracted = extractEntriesFromPdfLines(parsedCmapPdf.lines, { instituicao: 'BTG' });
  assert.equal(cmapExtracted.entries.length, 2);
  assert.equal(cmapExtracted.entries[0].fundo, 'CDB BTG 110% CDI');
  assert.equal(cmapExtracted.entries[0].valor, 500_000); // preferiu Saldo Bruto (2º valor)
  assert.equal(cmapExtracted.entries[0].retornoPct, 1.08);
  assert.equal(cmapExtracted.entries[1].fundo, 'NTN-B 2035 IPCA+'); // reconstruiu ativo quebrado em 2 linhas
  assert.equal(cmapExtracted.entries[1].valor, 300_000);
  assert.equal(cmapExtracted.entries[1].classe, 'Inflação');

  // PDF sem blocos de texto (ex.: escaneado/imagem)
  const imageOnlyPdf = new Uint8Array(Buffer.from('%PDF-1.4\n1 0 obj\n<< /Subtype /Image >>\nstream\nFAKEIMAGE\nendstream\n%%EOF', 'latin1'));
  const emptyParsed = await parsePdfBuffer(imageOnlyPdf, NODE_DECOMPRESSORS);
  assert.equal(emptyParsed.isLowConfidence, true);
  assert.equal(emptyParsed.lines.length, 0);
  assert.ok(emptyParsed.warnings.length > 0);
});

test('@spec:AC-025 @principle:P-003 Consolidação multi-instituição com layouts diferentes, mapeamento manual e modos de gravação', () => {
  // Banco 1 (BTG): CSV com cabeçalho próprio
  const btgCsv = [
    'Relatório BTG Pactual — Posição',
    'Produto;Saldo Bruto;Rentab. Mês',
    'BTG Tesouro Selic;2.500.000,10;1,05%',
    'BTG Macro FIC FIM;1.499.999,90;1,40%',
    'Patrimônio Total;4.000.000,00;'
  ].join('\n');
  const btgParsed = parseCsvBufferOrText(btgCsv, 'btg.csv');
  const btgRes = extractEntriesFromRows(btgParsed.sheets[0].rows, { instituicao: 'BTG' });
  assert.equal(btgRes.entries.length, 2);
  assert.equal(btgRes.subtotal, 4_000_000);
  assert.equal(btgRes.entries[0].classe, 'Pós fixado');
  assert.equal(btgRes.entries[1].classe, 'Multimercado');

  // Banco 2 (Itaú): colunas sem cabeçalho padrão usando columnOverride manual
  const itauCsv = [
    'COD1;Itaú LCA 2028;ignorar;1.000.000,20;0,90%',
    'COD2;Itaú Ações Dividendos;ignorar;499.999,80;-0,50%'
  ].join('\n');
  const itauParsed = parseCsvBufferOrText(itauCsv, 'itau.csv');
  const itauRes = extractEntriesFromRows(itauParsed.sheets[0].rows, {
    instituicao: 'Itaú',
    columnOverride: { fundoCol: 1, valorCol: 3, retornoCol: 4 }
  });
  assert.equal(itauRes.entries.length, 2);
  assert.equal(itauRes.subtotal, 1_500_000);
  assert.equal(itauRes.entries[0].tributacao, 'Isento');
  assert.equal(itauRes.entries[1].classe, 'RV Local');

  // Resumo consolidado do lote (aritmética exata em centavos)
  const combined = [...btgRes.entries, ...itauRes.entries];
  const batchSummary = summarizeConsolidatedBatch(combined);
  assert.equal(batchSummary.total, 5_500_000);
  assert.equal(batchSummary.totalCents, 550_000_000);
  assert.equal(batchSummary.totalInstituicoes, 2);
  assert.equal(batchSummary.totalAtivos, 4);

  // Gravação no storage: primeiro cadastra Safra manualmente, depois importa BTG + Itaú em modo replace-institutions
  const store = createPortfolioStore(createMemoryStorage());
  store.addEntry(2026, 3, {
    instituicao: 'Safra',
    fundo: 'Safra Soberano',
    classe: 'Pós fixado',
    tipoAtivo: 'Fundos',
    tributacao: 'Tributado',
    valor: 500_000,
    retornoPct: 1.0
  });
  store.addEntry(2026, 3, {
    instituicao: 'ITAU', // variação sem acento deve ser substituída ao reenviar "Itaú"
    fundo: 'Itaú Antigo',
    classe: 'Pós fixado',
    valor: 100_000,
    retornoPct: 0.5
  });

  store.replaceEntriesForInstitutions(2026, 3, combined);
  const afterReplaceInst = store.getEntries(store.getActiveClient().id, 2026, 3);
  assert.equal(afterReplaceInst.length, 5); // 1 Safra preservado + 2 BTG + 2 Itaú novos (Itaú Antigo substituído)

  const consolidado = consolidarMes(afterReplaceInst, { cdiPct: 1.0, ipcaPct: 0.4 });
  assert.equal(consolidado.patrimonioTotal, 6_000_000);
  assert.equal(consolidado.instituicoes.length, 3);
  // 1.000.000,20 isento sobre 6.000.000
  assert.equal(consolidado.tributacaoResumo.patrimonioIsentoCents, 100_000_020);
  assert.equal(
    consolidado.tributacaoResumo.patrimonioIsentoCents +
      consolidado.tributacaoResumo.patrimonioTributavelCents,
    consolidado.patrimonioTotalCents
  );

  // Modo replaceMonthEntries substitui o mês inteiro
  store.replaceMonthEntries(2026, 3, btgRes.entries);
  const afterReplaceMonth = store.getEntries(store.getActiveClient().id, 2026, 3);
  assert.equal(afterReplaceMonth.length, 2);
  assert.equal(consolidarMes(afterReplaceMonth).patrimonioTotal, 4_000_000);

  // Heurísticas diretas adicionais
  assert.equal(inferirClassificacaoAtivo({ fundo: 'FII HGLG11' }).tipoAtivo, 'Alternativos (FIIs, Estruturadas, COE, Cripto)');
  assert.equal(inferirClassificacaoAtivo({ fundo: 'ETF S&P 500 Offshore USD' }).tipoAtivo, 'Offshore');
});

test('@spec:AC-026 Interface "Importar Relatórios PDF" expõe quantidade de bancos, slots dinâmicos, prévia editável e modos de gravação', () => {
  const html = fs.readFileSync(path.resolve('index.html'), 'utf8');
  assert.match(html, /id="toggle-importer-btn"[^>]*>\s*Importar Relatórios PDF\s*<\/button>/);
  assert.match(html, /id="import-bank-count"/);
  assert.match(html, /id="import-slots-grid"/);
  assert.match(html, /id="multi-import-review"/);
  assert.match(html, /id="multi-import-mode"/);
  assert.match(html, /id="multi-import-confirm-btn"/);
  assert.match(html, /Substituir apenas as instituições enviadas/);
});
