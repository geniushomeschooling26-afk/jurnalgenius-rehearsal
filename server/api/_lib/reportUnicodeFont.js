import { deflateSync } from 'node:zlib';
import { REPORT_FONT_REGULAR_BASE64, REPORT_FONT_BOLD_BASE64 } from './reportUnicodeFontData.js';

// PDF 1.4 Type 0 / Identity-H, backed by embedded OFL TrueType programs.
// Each distinct Unicode scalar gets a document-local CID. CIDToGIDMap renders
// it while ToUnicode maps it back for reliable search, copy and text extraction.
// Deliberately fail closed for unsupported glyphs rather than changing them to '?'.
export function normalizeReportText(input) {
  return String(input ?? '').normalize('NFC')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, ' ');
}

function parseTrueType(binary) {
  const read16 = (at) => {
    if (at < 0 || at + 2 > binary.length) throw new Error('REPORT_PDF_FONT_INVALID');
    return binary.readUInt16BE(at);
  };
  const read32 = (at) => {
    if (at < 0 || at + 4 > binary.length) throw new Error('REPORT_PDF_FONT_INVALID');
    return binary.readUInt32BE(at);
  };
  const signed16 = (at) => {
    if (at < 0 || at + 2 > binary.length) throw new Error('REPORT_PDF_FONT_INVALID');
    return binary.readInt16BE(at);
  };
  const table = new Map();
  for (let i = 0; i < read16(4); i++) {
    const at = 12 + i * 16;
    table.set(binary.toString('ascii', at, at + 4), {
      at: read32(at + 8), size: read32(at + 12),
    });
  }
  const getTable = (tag) => {
    const found = table.get(tag);
    if (!found || found.at + found.size > binary.length) throw new Error('REPORT_PDF_FONT_TABLE_' + tag);
    return found.at;
  };
  const head = getTable('head');
  const hhea = getTable('hhea');
  const hmtx = getTable('hmtx');
  const maxp = getTable('maxp');
  const cmap = getTable('cmap');
  const unitsPerEm = read16(head + 18);
  const glyphCount = read16(maxp + 4);
  const metricsCount = read16(hhea + 34);
  if (!unitsPerEm || !glyphCount || !metricsCount) throw new Error('REPORT_PDF_FONT_METRICS');
  const metrics = [];
  for (let i = 0; i < metricsCount; i++) metrics.push(read16(hmtx + i * 4));
  const scale = 1000 / unitsPerEm;
  const bbox = [
    signed16(head + 36), signed16(head + 38),
    signed16(head + 40), signed16(head + 42),
  ].map(x => Math.round(x * scale));
  const ascent = Math.round(signed16(hhea + 4) * scale);
  const descent = Math.round(signed16(hhea + 6) * scale);
  const records = [];
  for (let i = 0; i < read16(cmap + 2); i++) {
    const record = cmap + 4 + i * 8;
    const platform = read16(record), encoding = read16(record + 2);
    const at = cmap + read32(record + 4);
    if ((platform === 3 && (encoding === 1 || encoding === 10)) || platform === 0) {
      const format = read16(at);
      if (format === 4 || format === 12) records.push({ at, format, priority: format === 12 ? 1 : 2 });
    }
  }
  records.sort((a, b) => a.priority - b.priority);
  if (!records.length) throw new Error('REPORT_PDF_FONT_CMAP_MISSING');

  function lookup(codepoint) {
    for (const record of records) {
      const p = record.at;
      if (record.format === 12) {
        const count = read32(p + 12);
        let lo = 0, hi = count - 1;
        while (lo <= hi) {
          const i = (lo + hi) >> 1;
          const at = p + 16 + i * 12;
          const first = read32(at), last = read32(at + 4);
          if (codepoint < first) hi = i - 1;
          else if (codepoint > last) lo = i + 1;
          else return read32(at + 8) + codepoint - first;
        }
      } else if (codepoint <= 0xffff) {
        const segments = read16(p + 6) / 2;
        const end = p + 14;
        const start = end + segments * 2 + 2;
        const delta = start + segments * 2;
        const offset = delta + segments * 2;
        for (let i = 0; i < segments; i++) {
          if (codepoint > read16(end + i * 2)) continue;
          if (codepoint < read16(start + i * 2)) break;
          const d = signed16(delta + i * 2);
          const range = read16(offset + i * 2);
          if (range === 0) return (codepoint + d) & 0xffff;
          const glyph = read16(offset + i * 2 + range +
            2 * (codepoint - read16(start + i * 2)));
          return glyph ? (glyph + d) & 0xffff : 0;
        }
      }
    }
    return 0;
  }
  return {
    binary, unitsPerEm, bbox, ascent, descent,
    gid(codepoint) {
      const value = lookup(codepoint);
      if (!value || value >= glyphCount) {
        throw new Error('REPORT_PDF_UNSUPPORTED_UNICODE_U+' +
          codepoint.toString(16).toUpperCase().padStart(4, '0'));
      }
      return value;
    },
    advance(gid) {
      return metrics[Math.min(gid, metricsCount - 1)];
    },
  };
}

function pdfStream(dictionary, bytes) {
  return Buffer.concat([
    Buffer.from('<< ' + dictionary + ' /Length ' + bytes.length + ' >>\nstream\n', 'ascii'),
    bytes, Buffer.from('\nendstream', 'ascii'),
  ]);
}
function utf16hex(char) {
  const bytes = Buffer.from(char, 'utf16le');
  return bytes.swap16().toString('hex').toUpperCase();
}

function pdfFace(base64, name) {
  const ttf = parseTrueType(Buffer.from(base64, 'base64'));
  const allocated = new Map();
  const codes = [];
  function getGlyph(char) {
    const cp = char.codePointAt(0);
    const gid = ttf.gid(cp);
    return { gid, width: Math.round(ttf.advance(gid) * 1000 / ttf.unitsPerEm) };
  }
  function encode(value) {
    let encoded = '';
    for (const char of normalizeReportText(value)) {
      let cid = allocated.get(char);
      if (!cid) {
        cid = codes.length + 1;
        if (cid > 65535) throw new Error('REPORT_PDF_TOO_MANY_GLYPHS');
        allocated.set(char, cid);
        codes.push({ char, ...getGlyph(char) });
      }
      encoded += cid.toString(16).toUpperCase().padStart(4, '0');
    }
    return encoded;
  }
  function measure(value, pt) {
    let width = 0;
    for (const char of normalizeReportText(value)) {
      const { gid } = getGlyph(char);
      width += ttf.advance(gid) * pt / ttf.unitsPerEm;
    }
    return width;
  }
  // baseId, baseId+1, ... baseId+5 are: Type0, CIDFont, descriptor,
  // embedded TrueType, CIDToGIDMap and ToUnicode.
  function pdfObjects(baseId) {
    const type0 = Buffer.from('<< /Type /Font /Subtype /Type0 /BaseFont /' + name +
      ' /Encoding /Identity-H /DescendantFonts [' + (baseId + 1) +
      ' 0 R] /ToUnicode ' + (baseId + 5) + ' 0 R >>');
    const widths = codes.map(({ width }) => width);
    const cidFont = Buffer.from('<< /Type /Font /Subtype /CIDFontType2 /BaseFont /' + name +
      ' /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >>' +
      ' /FontDescriptor ' + (baseId + 2) +
      ' 0 R /CIDToGIDMap ' + (baseId + 4) +
      ' 0 R /DW 1000 /W [1 [' + widths.join(' ') + ']] >>');
    const descriptor = Buffer.from('<< /Type /FontDescriptor /FontName /' + name +
      ' /Flags 32 /FontBBox [' + ttf.bbox.join(' ') +
      '] /ItalicAngle 0 /Ascent ' + ttf.ascent + ' /Descent ' + ttf.descent +
      ' /CapHeight ' + ttf.ascent + ' /StemV 80 /FontFile2 ' +
      (baseId + 3) + ' 0 R >>');
    const zipped = deflateSync(ttf.binary);
    const fontFile = pdfStream('/Filter /FlateDecode /Length1 ' + ttf.binary.length, zipped);
    const mapping = Buffer.alloc((codes.length + 1) * 2);
    codes.forEach(({ gid }, index) => mapping.writeUInt16BE(gid, (index + 1) * 2));
    const cidMap = pdfStream('', mapping);
    const lines = [
      '/CIDInit /ProcSet findresource begin', '12 dict begin',
      'begincmap',
      '/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def',
      '/CMapName /JGUnicodeToUnicode def', '/CMapType 2 def',
      '1 begincodespacerange', '<0000> <FFFF>', 'endcodespacerange',
    ];
    for (let i = 0; i < codes.length; i += 100) {
      const chunk = codes.slice(i, i + 100);
      lines.push(chunk.length + ' beginbfchar');
      chunk.forEach((entry, j) => lines.push('<' + (i + j + 1).toString(16).toUpperCase().padStart(4, '0') +
        '> <' + utf16hex(entry.char) + '>'));
      lines.push('endbfchar');
    }
    lines.push('endcmap', 'CMapName currentdict /CMap defineresource pop', 'end', 'end');
    const unicodeMap = pdfStream('', Buffer.from(lines.join('\n'), 'ascii'));
    return [type0, cidFont, descriptor, fontFile, cidMap, unicodeMap];
  }
  return { encode, measure, pdfObjects };
}

// Per-PDF state: separate CIDs for regular and bold (do not cache this across
// students, which could otherwise carry another document's ToUnicode mapping).
export function createReportPdfFonts() {
  return {
    regular: pdfFace(REPORT_FONT_REGULAR_BASE64, 'JGCantarellRegular'),
    bold: pdfFace(REPORT_FONT_BOLD_BASE64, 'JGCantarellBold'),
  };
}
