// Browser & Node PDF reader adapter backed by local vendored PDF.js (../vendor/pdfjs/pdf.min.mjs).
// Falls back to pure-JS parsePdfBuffer if PDF.js cannot run in the current environment.

import { parsePdfBuffer } from './domain/file-parsers.js';

let cachedPdfJsPromise = null;

async function loadPdfJs() {
  if (!cachedPdfJsPromise) {
    cachedPdfJsPromise = (async () => {
      const mod = await import('../vendor/pdfjs/pdf.min.mjs');
      if (mod?.GlobalWorkerOptions) {
        mod.GlobalWorkerOptions.workerSrc = new URL(
          '../vendor/pdfjs/pdf.worker.min.mjs',
          import.meta.url
        ).href;
      }
      return mod;
    })().catch((err) => {
      cachedPdfJsPromise = null;
      throw err;
    });
  }
  return cachedPdfJsPromise;
}

/**
 * Groups PDF.js textContent items into visual lines ordered top-to-bottom and left-to-right.
 * Preserves column separation with '\t' when horizontal gaps exceed threshold.
 */
export function buildPageLinesFromTextItems(items = [], { yTolerance = 2.6 } = {}) {
  const fragments = [];

  for (let idx = 0; idx < items.length; idx += 1) {
    const it = items[idx];
    if (!it || typeof it.str !== 'string') continue;
    const text = it.str.replace(/\u00A0/g, ' ').replace(/\s+/g, ' ').trim();
    if (!text) continue;

    const tx = Array.isArray(it.transform) ? it.transform : [1, 0, 0, 1, 0, 0];
    const x = Number(tx[4]) || 0;
    const y = Number(tx[5]) || 0;
    const fontSize = Math.max(Math.hypot(Number(tx[0]) || 0, Number(tx[1]) || 0), Number(it.height) || 8);
    const width = Number(it.width) > 0 ? Number(it.width) : text.length * fontSize * 0.45;

    fragments.push({
      text,
      x,
      y,
      width,
      right: x + width,
      fontSize,
      seq: idx
    });
  }

  if (fragments.length === 0) {
    return { lines: [], rows: [] };
  }

  // Sort top-to-bottom (higher Y first in PDF coordinate space), then left-to-right
  fragments.sort((a, b) => {
    if (Math.abs(b.y - a.y) > yTolerance) return b.y - a.y;
    if (Math.abs(a.x - b.x) > 0.8) return a.x - b.x;
    return a.seq - b.seq;
  });

  const rows = [];
  for (const frag of fragments) {
    let targetRow = null;
    for (let r = rows.length - 1; r >= 0; r -= 1) {
      if (Math.abs(rows[r].y - frag.y) <= yTolerance) {
        targetRow = rows[r];
        break;
      }
      if (rows[r].y - frag.y > yTolerance * 3) {
        break;
      }
    }
    if (!targetRow) {
      rows.push({ y: frag.y, parts: [frag] });
    } else {
      targetRow.parts.push(frag);
    }
  }

  // Sort rows top-to-bottom and parts within each row left-to-right
  rows.sort((a, b) => b.y - a.y);

  const structuredRows = [];
  const lines = [];

  for (const row of rows) {
    row.parts.sort((a, b) => (Math.abs(a.x - b.x) > 0.8 ? a.x - b.x : a.seq - b.seq));

    const cells = [];
    let currentCell = null;
    let lineText = '';

    for (let i = 0; i < row.parts.length; i += 1) {
      const part = row.parts[i];
      if (i === 0) {
        lineText = part.text;
        currentCell = { x: part.x, right: part.right, text: part.text };
        cells.push(currentCell);
        continue;
      }

      const prev = row.parts[i - 1];
      const gap = part.x - prev.right;
      const charSpace = Math.max(part.fontSize, prev.fontSize) * 0.3;
      const tabThreshold = Math.max(12, Math.max(part.fontSize, prev.fontSize) * 1.45);

      if (gap >= tabThreshold) {
        lineText += `\t${part.text}`;
        currentCell = { x: part.x, right: part.right, text: part.text };
        cells.push(currentCell);
      } else if (gap > charSpace) {
        lineText += ` ${part.text}`;
        currentCell.text += ` ${part.text}`;
        currentCell.right = Math.max(currentCell.right, part.right);
      } else if (gap >= -1.5) {
        // Adjacent glyphs/words within the same cell
        const needsSpace =
          !/[\s(/\-+]$/.test(currentCell.text) &&
          !/^[,.;:)\/%]/.test(part.text) &&
          gap > 0.8;
        const sep = needsSpace ? ' ' : '';
        lineText += `${sep}${part.text}`;
        currentCell.text += `${sep}${part.text}`;
        currentCell.right = Math.max(currentCell.right, part.right);
      } else {
        lineText += ` ${part.text}`;
        currentCell.text += ` ${part.text}`;
        currentCell.right = Math.max(currentCell.right, part.right);
      }
    }

    const trimmedLine = lineText.trim();
    if (trimmedLine) {
      lines.push(trimmedLine);
      structuredRows.push({
        y: row.y,
        line: trimmedLine,
        cells: cells.map((c) => ({ x: c.x, text: c.text.trim() })).filter((c) => c.text)
      });
    }
  }

  return { lines, rows: structuredRows };
}

/**
 * Extracts structured page-by-page text from a PDF Uint8Array using local PDF.js.
 * Falls back to pure-JS parsePdfBuffer if PDF.js fails.
 */
export async function readPdfDocument(bytesInput, { decompressors = null, disableWorker = false } = {}) {
  const bytes =
    bytesInput instanceof Uint8Array
      ? bytesInput
      : bytesInput instanceof ArrayBuffer
        ? new Uint8Array(bytesInput)
        : new Uint8Array(0);

  if (bytes.length < 5) {
    throw new Error('Arquivo PDF vazio ou inválido.');
  }

  try {
    const pdfjsLib = await loadPdfJs();
    const loadingTask = pdfjsLib.getDocument({
      data: bytes.slice(),
      useWorkerFetch: false,
      isEvalSupported: false,
      disableFontFace: true,
      verbosity: 0,
      ...(disableWorker ? { disableWorker: true } : {})
    });

    const pdfDoc = await loadingTask.promise;
    const pages = [];
    const allLines = [];

    for (let pageNumber = 1; pageNumber <= pdfDoc.numPages; pageNumber += 1) {
      const page = await pdfDoc.getPage(pageNumber);
      const textContent = await page.getTextContent({
        includeMarkedContent: false
      });
      const { lines, rows } = buildPageLinesFromTextItems(textContent.items || []);
      pages.push({
        pageNumber,
        lines,
        rows,
        text: lines.join('\n')
      });
      for (const line of lines) {
        allLines.push(line);
      }
    }

    await pdfDoc.destroy();

    const joined = allLines.join(' ');
    const readableChars = joined.replace(/[^a-zA-Z0-9À-ÿ.,/%$R\-\s]/g, '').length;
    const isLowConfidence =
      allLines.length === 0 || (joined.length > 0 && readableChars / joined.length < 0.65);

    const warnings = [];
    if (allLines.length === 0) {
      warnings.push(
        'Não foi possível extrair texto deste PDF (pode ser um documento escaneado/imagem). Copie o texto manualmente ou use CSV/Excel.'
      );
    }

    return {
      kind: 'pdf',
      engine: 'pdfjs',
      numPages: pages.length,
      pages,
      lines: allLines,
      rawText: allLines.join('\n'),
      isLowConfidence,
      warnings
    };
  } catch (pdfJsErr) {
    // Graceful fallback to built-in pure-JS extractor
    const fallback = await parsePdfBuffer(bytes, decompressors || {});
    return {
      ...fallback,
      engine: 'fallback-pure-js',
      numPages: fallback.lines.length > 0 ? 1 : 0,
      pages:
        fallback.lines.length > 0
          ? [{ pageNumber: 1, lines: fallback.lines, rows: [], text: fallback.rawText }]
          : [],
      warnings: [
        ...fallback.warnings,
        `Aviso técnico: leitor PDF.js local indisponível (${pdfJsErr?.message || 'erro'}), usado extrator simplificado.`
      ]
    };
  }
}
