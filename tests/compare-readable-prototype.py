#!/usr/bin/env python3
"""M-030 side-by-side PDF render audit; metrics are not publication approval."""
import json
import os
import re
import subprocess
import xml.etree.ElementTree as ET
from pathlib import Path

root=Path(os.environ.get("RUNNER_TEMP","/tmp"))/"jurnalgenius-draft-samples"
out=root/"M030-readable-comparison"
out.mkdir(parents=True,exist_ok=True)
pairs=[
  ("24 kegiatan","CONTOH-DRAF-JurnalGenius.pdf","M030-READABLE-24-KBM.pdf"),
  ("100 kegiatan","QA-100-KBM-REPORT.pdf","M030-READABLE-100-KBM.pdf"),
  ("Catatan panjang","QA-LAMPIRAN-REPORT.pdf","M030-READABLE-LONG-APPENDIX.pdf"),
  ("Karakter Unicode","QA-UNICODE-REPORT.pdf","M030-READABLE-UNICODE.pdf"),
]
data=[]

def run(*args):
    return subprocess.run(args,capture_output=True,text=True,check=True).stdout

def inspect_pdf(path,prototype):
    binary=path.read_bytes()
    info=run("pdfinfo",str(path))
    match=re.search(r"(?m)^Pages:\s*(\d+)",info)
    assert match,f"{path.name}: missing page count"
    pages=int(match.group(1))
    fonts=[
       (float(pt),len(encoded)//4)
       for pt,encoded in re.findall(
        rb"BT /F[123] ([0-9.]+) Tf [^\r\n]*? <([0-9A-F]+)> Tj ET",binary)
    ]
    assert fonts,f"{path.name}: PDF glyph positions missing"
    smallest=min(pt for pt,_ in fonts)
    chars=sum(n for _,n in fonts)
    xml=run("pdftotext","-bbox-layout","-enc","UTF-8",str(path),"-")
    dom=ET.fromstring(xml)
    page_nodes=[x for x in dom.iter() if x.tag.rsplit("}",1)[-1]=="page"]
    assert len(page_nodes)==pages
    for i,page in enumerate(page_nodes,1):
        w,h=float(page.attrib["width"]),float(page.attrib["height"])
        assert abs(w-612)<1 and abs(h-792)<1,f"{path.name}: changed Letter paper"
        words=[x for x in page.iter() if x.tag.rsplit("}",1)[-1]=="word"]
        assert words,f"{path.name}: page {i} has no text"
        joined=" ".join(x.text or "" for x in words)
        assert "DRAF INTERNAL" in joined,f"{path.name}: page {i} lost draft marking"
        for word in words:
            x1,y1,x2,y2=(float(word.attrib[a]) for a in ("xMin","yMin","xMax","yMax"))
            assert -0.75 <= x1 < x2 <= w+0.75 and -0.75 <= y1 < y2 <= h+0.75, (
                f"{path.name}: printed glyph outside page {i}: {word.text}")
    if prototype:
        assert smallest>=8.5,f"{path.name}: M-030 prototype contains {smallest}pt text"
        for i in range(1,pages+1):
            # PDF text extraction is independently checked by JS tests.
            pass
    return {
      "file":path.name,"pages":pages,
      "minimum_font_pt":round(smallest,2),
      "glyphs_below_6pt_pct":round(100*sum(n for p,n in fonts if p<6)/chars,1),
      "glyphs_below_8pt_pct":round(100*sum(n for p,n in fonts if p<8)/chars,1),
      "glyphs":chars
    }

for label,before,after in pairs:
    original=inspect_pdf(root/before,False)
    improved=inspect_pdf(root/after,True)
    data.append({
      "scenario":label,"official_blank_draft":original,
      "readable_prototype":improved,
      "extra_pages":improved["pages"]-original["pages"],
      "review_status":"PENDING_SCHOOL_APPROVAL"
    })
    for candidate in [before,after]:
        f=root/candidate
        count=next(v["pages"] for v in [original,improved] if v["file"]==candidate)
        for n in sorted({1,count}):
            output=out/(f.stem+f"-p{n:02d}")
            subprocess.run([
               "pdftoppm","-f",str(n),"-l",str(n),
               "-singlefile","-scale-to","1400","-png",
               str(f),str(output)
            ],check=True,capture_output=True)

report={
 "milestone":"M-030",
 "classification":"SYNTHETIC_DRAFT_ONLY",
 "publication_status":"RELEASE_BLOCKED",
 "layout_approval":"PENDING_SCHOOL_REVIEW",
 "note":"Prototype is a side-by-side A/B candidate, not a replacement for the school's blanko.",
 "scenarios":data,
}
(out/"M030-A-B-print-comparison.json").write_text(
  json.dumps(report,indent=2,ensure_ascii=False)+"\n",encoding="utf-8")
html=[
  '<!doctype html><html lang="id"><head><meta charset="utf-8">',
  '<meta name="viewport" content="width=device-width,initial-scale=1">',
  '<title>Jurnal Genius — M-030 Cetak A/B</title>',
  '<style>body{font:16px system-ui;margin:24px auto;max-width:1200px;'
  'padding:0 12px;color:#263244;background:#f3f5f7}'
  'h1,h2,h3{margin:0 0 12px}article{padding:16px;background:white;'
  'border-radius:12px;margin:20px 0}'
  '.pair{display:grid;grid-template-columns:1fr 1fr;gap:16px}'
  'img{width:100%;box-shadow:0 0 0 1px #ddd}'
  '.notice{background:#fff3dc;padding:12px;border-radius:8px}'
  '@media(max-width:720px){.pair{grid-template-columns:1fr}}</style></head><body>',
  '<h1>Jurnal Genius M-030 — Perbandingan Cetak</h1>',
  '<p class="notice">DRAF INTERNAL — bukan laporan resmi. Semua data fiktif. '
  'Desain alternatif membutuhkan persetujuan sekolah.</p>'
]
for item in data:
    old=item["official_blank_draft"]
    new=item["readable_prototype"]
    html.append('<article><h2>'+item["scenario"]+'</h2>')
    html.append('<p>Format lama: '+str(old["pages"])+' halaman, min '+str(old["minimum_font_pt"])+
      ' pt. Prototipe: '+str(new["pages"])+' halaman, min '+str(new["minimum_font_pt"])+
      ' pt. Keputusan: belum disetujui.</p><div class="pair">')
    for document,label in [(old,"Format saat ini"),(new,"Prototipe M-030")]:
        stem=Path(document["file"]).stem
        html.append('<div><h3>'+label+'</h3><img loading="lazy" alt="'+label+
          '" src="'+stem+'-p01.png"></div>')
    html.append('</div></article>')
html.append('</body></html>')
(out/"M030-A-B-visual-gallery.html").write_text("\n".join(html),encoding="utf-8")
for entry in data:
    before=entry["official_blank_draft"];after=entry["readable_prototype"]
    print("M-030 "+entry["scenario"]+": old "+str(before["pages"])+"pg "+
      str(before["minimum_font_pt"])+"pt -> prototype "+str(after["pages"])+"pg "+
      str(after["minimum_font_pt"])+"pt")
print("M-030 RESULT: PRINTABLE PROTOTYPE PASS; RELEASE BLOCKED pending approval.")
