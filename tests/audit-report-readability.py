#!/usr/bin/env python3
"""M-029 synthetic PDF readability review. CI validity != permission to publish.

Font thresholds below are advisory QA triggers, NOT official school standards.
The report is always RELEASE_BLOCKED until authorized human approval.
"""
import json
import os
import re
from pathlib import Path

root = Path(os.environ.get("RUNNER_TEMP", "/tmp")) / "jurnalgenius-draft-samples"
out = root / "M029-visual-readiness"
out.mkdir(parents=True, exist_ok=True)
samples = (
    "CONTOH-DRAF-JurnalGenius.pdf",
    "QA-100-KBM-REPORT.pdf",
    "QA-LAMPIRAN-REPORT.pdf",
    "QA-UNICODE-REPORT.pdf",
)
reports = []
for name in samples:
    pdf = (root / name).read_bytes()
    # Report writer encodes each Unicode scalar as a 2-byte glyph CID.
    # Read actual PDF font size from each uncompressed page content operation.
    found = re.findall(
        rb"BT /F[123] ([0-9.]+) Tf [^\r\n]*? <([0-9A-F]+)> Tj ET", pdf)
    assert found, f"{name}: printable font metrics missing"
    points = [(float(size), len(hex_text) // 4) for size, hex_text in found]
    assert all(n > 0 for _, n in points)
    total = sum(n for _, n in points)
    n6 = sum(n for size, n in points if size < 6)
    n7 = sum(n for size, n in points if size < 7)
    pages = pdf.count(b"/Type /Page ")
    assert pages >= 1
    reports.append({
        "file": name,
        "pages": pages,
        "glyphs": total,
        "minimum_font_pt": round(min(size for size, _ in points), 2),
        "glyphs_below_6pt_pct": round(100 * n6 / total, 1),
        "glyphs_below_7pt_pct": round(100 * n7 / total, 1),
        "readability_signoff": "PENDING_HUMAN_REVIEW",
    })
result = {
    "milestone": "M-029",
    "source": "SYNTHETIC_FIXTURES_ONLY",
    "release_readiness": "BLOCKED",
    "notes": "Technical tests passing does not approve legibility or school policy.",
    "thresholds": "6 and 7 pt are QA review triggers only, not school standards.",
    "pending": [
        "manual_PDF_print_readability",
        "Microsoft_Excel_desktop_Print_Preview_for_100_KBM_and_appendices",
        "academic_policy_semester_attendance_attitudes_session",
        "report_length_and_appendix_distribution_decision",
        "authorized_signatures_roles_and_parent_release_policy",
    ],
    "pdf": reports,
}
(out / "M029-readability-metrics.json").write_text(
    json.dumps(result, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
lines = [
    "# M-029 — Audit keterbacaan PDF & persetujuan rilis",
    "",
    "**BLOCKED: laporan hanya DRAF INTERNAL, bukan untuk orang tua.**",
    "",
    "Ukuran font 6/7 pt hanya pemicu review QA; bukan kebijakan sekolah.",
    "",
    "| Data sintetis | Halaman PDF | Font terkecil | Teks <6 pt |",
    "|---|---:|---:|---:|",
]
for x in reports:
    lines.append(
        f"| {x['file']} | {x['pages']} | {x['minimum_font_pt']} pt | "
        f"{x['glyphs_below_6pt_pct']}% |")
lines.extend([
    "",
    "## Persetujuan manusia yang belum ada",
    "- [ ] Kepala akademik: kehadiran, sesi, nilai sikap A–D, semester/tahun.",
    "- [ ] Penanggung jawab laporan: evaluasi visual PDF cetak dari data fiktif.",
    "- [ ] Operator: uji Microsoft Excel Print Preview serta printer asli.",
    "- [ ] Sekolah: volume lampiran, batas halaman, dan strategi ringkasan.",
    "- [ ] Pihak berwenang: otorisasi dan pengiriman laporan kepada orang tua.",
    "",
    "**Jangan buka akses terbit resmi berdasarkan status CI.**",
])
(out / "M029-review-checklist.md").write_text(
    "\n".join(lines) + "\n", encoding="utf-8")
gallery = [
    ("24 KBM — halaman 1", "CONTOH-DRAF-JurnalGenius-p01.png"),
    ("100 KBM — halaman 1", "QA-100-KBM-REPORT-p01.png"),
    ("100 KBM — halaman 19", "QA-100-KBM-REPORT-p19.png"),
    ("Lampiran panjang — halaman 1", "QA-LAMPIRAN-REPORT-p01.png"),
    ("Lampiran panjang — halaman 3", "QA-LAMPIRAN-REPORT-p03.png"),
    ("Unicode — halaman 1", "QA-UNICODE-REPORT-p01.png"),
]
html = [
    '<!doctype html><html lang="id"><head><meta charset="UTF-8">',
    '<meta name="viewport" content="width=device-width,initial-scale=1">',
    '<title>M-029 — QA Visual Jurnal Genius</title>',
    '<style>body{font:16px system-ui,sans-serif;background:#eff2f6;color:#1d2939;'
    'margin:0 auto;max-width:1200px;padding:24px}'
    'h1{font-size:26px}header{padding:16px;background:#fff;border-radius:12px}'
    '.warn{color:#9a3412;font-weight:bold}.grid{display:grid;'
    'grid-template-columns:repeat(auto-fit,minmax(340px,1fr));gap:16px;margin-top:24px}'
    'article{background:#fff;padding:16px;border-radius:12px}'
    'img{width:100%;height:auto;box-shadow:0 0 0 1px #ddd}'
    'a{color:#1d4ed8}</style></head><body>',
    '<header><h1>Jurnal Genius — Review Visual M-029</h1>',
    '<p class="warn">STATUS: BELUM LAYAK DITERBITKAN — DRAF INTERNAL</p>',
    '<p>Semua file memakai data fiktif. CI menguji struktur, bukan keterbacaan '
    'dan persetujuan akademik.</p>',
    '<p><a href="M029-review-checklist.md">Checklist keputusan akademik</a> · '
    '<a href="M029-readability-metrics.json">Audit ukuran font</a></p></header>',
    '<section class="grid">',
]
for title, filename in gallery:
    html.append('<article><h2>' + title + '</h2><img alt="' + title +
                '" src="../M028-print-thumbnails/' + filename + '"></article>')
html.extend(['</section></body></html>'])
(out / "M029-review-gallery.html").write_text(
    "\n".join(html), encoding="utf-8")
print("M-029 audit complete: RELEASE READINESS BLOCKED (expected).")
for x in reports:
    print(f"PDF {x['file']}: pages={x['pages']}, min={x['minimum_font_pt']}pt, "
          f"under6={x['glyphs_below_6pt_pct']}%")
