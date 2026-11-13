// Independent PDF text extraction preflight for Jurnal Genius's draft writer.
// Per-page extraction catches lost activities and misplaced appendices.
export function extractPdfUnicodePages(bytes) {
  const binary=bytes.toString('latin1');
  const maps={};
  for(const [font,objectId] of [['1',8],['2',14]]) {
    const pattern=new RegExp('(?:^|\\n)'+objectId+' 0 obj\\n[\\s\\S]*?stream\\n([\\s\\S]*?)\\nendstream');
    const found=binary.match(pattern);
    if(!found)throw new Error('PDF_TEST_TOUNICODE_MISSING_'+font);
    const map=new Map();
    for(const item of found[1].matchAll(/<([0-9A-F]{4})> <([0-9A-F]{4,8})>/g)) {
      const unicode=Buffer.from(item[2],'hex').swap16().toString('utf16le');
      map.set(item[1],unicode);
    }
    maps[font]=map;
  }
  const pages=[];
  for(const page of binary.matchAll(/(?:^|\n)(\d+) 0 obj\n<< \/Type \/Page [^\r\n]*?\/Contents (\d+) 0 R/g)){
    const contentId=page[2];
    const pattern=new RegExp('(?:^|\\n)'+contentId+' 0 obj\\n[\\s\\S]*?stream\\n([\\s\\S]*?)\\nendstream');
    const stream=binary.match(pattern);
    if(!stream)throw new Error('PDF_TEST_PAGE_STREAM_MISSING_'+contentId);
    const lines=[];
    for(const entry of stream[1].matchAll(/BT \/F([12]) [^\r\n]*? <([0-9A-F]*)> Tj ET/g)){
      const mapping=maps[entry[1]];
      let phrase='';
      for(const cid of entry[2].match(/.{4}/g)||[]){
        if(!mapping.has(cid))throw new Error('PDF_TEST_CID_NOT_MAPPED_'+cid);
        phrase+=mapping.get(cid);
      }
      lines.push(phrase);
    }
    if(!lines.length)throw new Error('PDF_TEST_PAGE_TEXT_MISSING_'+contentId);
    pages.push(lines.join('\n'));
  }
  if(!pages.length)throw new Error('PDF_TEST_NO_PAGES');
  return pages;
}
export function extractPdfUnicodeText(bytes) {
  return extractPdfUnicodePages(bytes).join('\n');
}
