#!/usr/bin/env python3
"""Dependency-free preflight for synthetic Excel and PDF report exports."""
import os
import re
import struct
import shutil
import subprocess
from pathlib import Path
from zipfile import ZipFile
import xml.etree.ElementTree as ET

folder = Path(os.environ.get("RUNNER_TEMP", "/tmp")) / "jurnalgenius-draft-samples"
excel = folder / "CONTOH-DRAF-JurnalGenius.xlsx"
pdf = folder / "CONTOH-DRAF-JurnalGenius.pdf"
assert excel.is_file() and pdf.is_file(), "Synthetic artifacts missing"
with ZipFile(excel) as z:
    assert z.testzip() is None, "XLSX CRC failed"
    required = (
        "[Content_Types].xml",
        "xl/workbook.xml",
        "xl/worksheets/sheet1.xml",
        "xl/styles.xml",
    )
    for key in required:
        assert key in z.namelist(), f"Missing OOXML component: {key}"
        ET.fromstring(z.read(key))
    ns = {"m": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}
    summary = ET.fromstring(z.read("xl/worksheets/sheet1.xml"))
    text = " ".join(summary.itertext())
    for title in (
        "A. LAPORAN KEGIATAN BELAJAR MENGAJAR",
        "B. KEHADIRAN",
        "C. ASPEK SIKAP",
        "D. CATATAN KONSELOR",
        "Konselor", "Wali Kelas", "Kepala Sekolah",
        "TIDAK UNTUK ORANG TUA",
    ):
        assert title in text, f"Blanko heading missing: {title}"
    assert not summary.findall(".//m:f", ns), "Unexpected Excel formula in summary"
    all_cells = summary.findall(".//m:sheetData/m:row/m:c", ns)
    assert len(all_cells) > 90, "Complete journal entries missing from report worksheet"
    assert "rumus teks =1+1" in " ".join(summary.itertext()), "Excel formula-injection string lost"
    assert len(summary.findall(".//m:mergeCell", ns)) >= 3, "Template headings not merged"


def pdf_unicode_text(data):
    """Independent check: decode PDF text strings using embedded ToUnicode CMaps."""
    fonts = {}
    for key, object_number in ((b"1", 8), (b"2", 14)):
        block = re.search(
            rb"(?:^|\n)" + str(object_number).encode() +
            rb" 0 obj\n[\s\S]*?stream\n([\s\S]*?)\nendstream", data)
        assert block, f"Missing ToUnicode object for PDF font {key!r}"
        mapping = {}
        for cid, unicode_bytes in re.findall(rb"<([0-9A-F]{4})> <([0-9A-F]{4,8})>", block.group(1)):
            mapping[cid] = bytes.fromhex(unicode_bytes.decode()).decode("utf-16-be")
        fonts[key] = mapping
    chunks = []
    for font, values in re.findall(rb"BT /F([12]) [^\r\n]*? <([0-9A-F]*)> Tj ET", data):
        assert len(values) % 4 == 0, "Invalid CID text length"
        chars = []
        for index in range(0, len(values), 4):
            cid = values[index:index + 4]
            assert cid in fonts[font], f"Missing ToUnicode CID {cid!r}"
            chars.append(fonts[font][cid])
        chunks.append("".join(chars))
    assert chunks, "PDF contains no extractable text"
    return "\n".join(chunks)

data = pdf.read_bytes()
assert data.startswith(b"%PDF-1.4"), "PDF header missing"
assert data.endswith(b"%%EOF\n"), "PDF ending missing"
m = re.search(rb"startxref\s+(\d+)\s+%%EOF", data)
assert m, "PDF cross-reference location missing"
xref = int(m.group(1))
assert data[xref:xref + 4] == b"xref", "PDF xref offset invalid"
match = re.match(rb"xref\s+0\s+(\d+)\s+0000000000 65535 f\s+", data[xref:])
assert match, "PDF xref table malformed"
num = int(match.group(1))
offset_text = data[xref + match.end():].split(b"trailer", 1)[0]
offsets = re.findall(rb"(?m)^(\d{10}) 00000 n\s*$", offset_text)
assert len(offsets) == num - 1, "PDF reference count mismatch"
for obj_id, raw in enumerate(offsets, 1):
    off = int(raw)
    assert data[off:].startswith(f"{obj_id} 0 obj".encode()), f"Wrong PDF object offset {obj_id}"
assert data.count(b"/Type /Page ") == 1, "Expected one-page reference-style PDF for 24 KBM entries"
assert "DRAF INTERNAL" in pdf_unicode_text(data), "Classification watermark missing"
print(f"Preflight successful: {num-1} PDF objects and {len(all_cells)} KBM cells.")


# M-025 independent, dependency-free ZIP/XML and text-loss preflight.
def read_qa_workbook(filename):
    with ZipFile(folder / filename) as archive:
        assert archive.testzip() is None, f"{filename}: CRC mismatch"
        names = archive.namelist()
        assert "xl/worksheets/sheet1.xml" in names
        assert "xl/worksheets/sheet2.xml" not in names
        sheet = ET.fromstring(archive.read("xl/worksheets/sheet1.xml"))
        workbook = ET.fromstring(archive.read("xl/workbook.xml"))
        # Parse every OOXML component, not just the main worksheet.
        for path in names:
            if path.endswith(".xml") or path.endswith(".rels"):
                ET.fromstring(archive.read(path))
        assert len(workbook.findall(".//m:sheet", ns)) == 1, f"{filename}: extra sheet"
        assert not sheet.findall(".//m:f", ns), f"{filename}: executable formula"
        all_rows = sheet.findall(".//m:sheetData/m:row", ns)
        by_cell = {}
        for row in all_rows:
            for cell in row.findall("./m:c", ns):
                by_cell[cell.attrib["r"]] = "".join(cell.itertext())
        return sheet, workbook, by_cell

def assert_page_classified(sheet, filename):
    footers = sheet.findall(".//m:headerFooter/m:oddFooter", ns)
    assert len(footers) == 1 and "DRAF INTERNAL - TIDAK UNTUK ORANG TUA" in footers[0].text, (
        f"{filename}: repeating internal-only print footer missing"
    )

def appendix_text_by_label(cells):
    # B rows below original print area hold the complete chunks of each field.
    labels = {}
    key = None
    for row in range(86, 5000):
        content = cells.get(f"B{row}", "")
        if content.startswith("LAMPIRAN TEKS LENGKAP - DRAF INTERNAL - "):
            key = content.split(" - DRAF INTERNAL - ", 1)[1]
            labels[key] = []
        elif content and key:
            labels[key].append(content)
    return {label: "".join(parts) for label, parts in labels.items()}

large_filename = "QA-100-KBM-REPORT.xlsx"
many, many_workbook, many_cells = read_qa_workbook(large_filename)
assert_page_classified(many, large_filename)
assert many_cells["B19"] == "1"
assert many_cells["B118"] == "100", "Missing final KBM row"
assert many_cells["B122"] == "B.", "Attendance section was overwritten"
assert many_cells["B133"] == "D. CATATAN KONSELOR", "Counselor section was overwritten"
assert many_cells["H118"] == "QA100_MATERI_100 Materi demonstrasi dengan kata-kata berbeda untuk menguji pembungkusan baris."
assert all(f"QA100_MATERI_{i:03d}" in many_cells[f"H{18+i}"] for i in range(1, 101))
assert "REPORT!$B$2:$P$163" in " ".join(many_workbook.itertext()), "100-KBM print area wrong"
assert len(many.findall(".//m:mergeCell", ns)) >= 100, "Many KBM merges missing"

long_filename = "QA-LAMPIRAN-REPORT.xlsx"
long_sheet, long_workbook, long_cells = read_qa_workbook(long_filename)
assert_page_classified(long_sheet, long_filename)
long_text = appendix_text_by_label(long_cells)
expected_material = ("QA_MATERI_AWAL " +
    "materi pembelajaran sintetis " * 190 + " QA_MATERI_AKHIR")
expected_note = ("QA_CATATAN_AWAL " +
    "catatan akademik sintetis " * 90 + " QA_CATATAN_AKHIR")
expected_counselor = ("QA_KONSELOR_AWAL " +
    "pengamatan sikap sintetis " * 110 + " QA_KONSELOR_AKHIR")
expected_saran = ("QA_SARAN_AWAL " +
    "tindak lanjut sintetis " * 100 + " QA_SARAN_AKHIR")
for label, value in (
    ("KBM 1 MATERI", expected_material),
    ("KBM 1 KETERANGAN", expected_note),
    ("DESKRIPSI SIKAP KONSELOR", expected_counselor),
    ("SARAN KONSELOR", expected_saran),
):
    assert long_text.get(label) == value, f"Full appendix roundtrip failed: {label}"
assert long_cells["H19"].startswith("LIHAT LAMPIRAN TEKS LENGKAP")
assert "REPORT!$B$2:$P$84" not in " ".join(long_workbook.itertext())

over32_name = "QA-OVER32K-REPORT.xlsx"
over32_sheet, _, over32_cells = read_qa_workbook(over32_name)
assert_page_classified(over32_sheet, over32_name)
over32_expected = "QA_OVER32K_AWAL " + "materi sintetis " * 2500 + " QA_OVER32K_AKHIR"
assert len(over32_expected) > 32767
assert appendix_text_by_label(over32_cells).get("KBM 1 MATERI") == over32_expected, (
    "More than 32K input characters were lost or reordered in Excel appendix"
)

b_name = "QA-SISWA-B-REPORT.xlsx"
student_b, _, b_cells = read_qa_workbook(b_name)
assert_page_classified(student_b, b_name)
b_text = " ".join(b_cells.values())
a_text = " ".join(many_cells.values())
assert "Siswa Fiktif QA-B" in b_text
assert "QA-CATATAN-KHUSUS-SISWA-B" in b_text
assert "QA-CATATAN-KHUSUS-SISWA-B" not in a_text
assert "Siswa Fiktif QA-100" not in b_text
assert "Wali Fiktif QA-B" not in a_text

def validate_qa_pdf(name, multi_page=True):
    path = folder / name
    binary = path.read_bytes()
    assert binary.startswith(b"%PDF-1.4") and binary.endswith(b"%%EOF\n"), f"{name}: invalid PDF"
    count = binary.count(b"/Type /Page ")
    if multi_page:
        assert count >= 2, f"{name}: PDF should contain continuation pages"
    assert pdf_unicode_text(binary).count("DRAF INTERNAL - TIDAK UNTUK ORANG TUA") == count, (
        f"{name}: every PDF page must have internal-only classification"
    )
    return binary, count

qa_100_pdf, page_count_100 = validate_qa_pdf("QA-100-KBM-REPORT.pdf")
assert "QA100_MATERI_100" in pdf_unicode_text(qa_100_pdf), "Last KBM item missing from PDF"
qa_long_pdf, page_count_long = validate_qa_pdf("QA-LAMPIRAN-REPORT.pdf")
assert "QA_MATERI_AKHIR" in pdf_unicode_text(qa_long_pdf), "Missing end of lengthy material in PDF"
assert "QA_KONSELOR_AKHIR" in pdf_unicode_text(qa_long_pdf), "Missing end of lengthy counselor notes in PDF"

assert (folder / "README-DATA-FIKTIF.txt").is_file()
print("M-025 preflight OK: 100 entries, 4 XLSX variants, long-text exact roundtrip,"
      f" student isolation; PDF pages: {page_count_100} KBM, {page_count_long} appendix.")

# M-027: glyph rendering AND searchable Unicode extraction must preserve accents.
unicode_pdf = folder / "QA-UNICODE-REPORT.pdf"
assert unicode_pdf.is_file(), "Unicode fixture PDF missing"
raw_unicode = unicode_pdf.read_bytes()
decoded_unicode = pdf_unicode_text(raw_unicode)
for expected in ("José – Célina", "Ibu Dörte", "Bahasa Indonesia – Étika",
                 "Diskusi “empati” dan café – résumé", "Motivasi très baik"):
    assert expected in decoded_unicode, f"Unicode ToUnicode mismatch: {expected}"
assert b"/FontFile2" in raw_unicode and b"/ToUnicode" in raw_unicode, (
    "Unicode PDF fonts must be physically embedded and searchable")
if shutil.which("pdftotext"):
    result = subprocess.run(["pdftotext", "-enc", "UTF-8", str(unicode_pdf), "-"],
                            text=True, capture_output=True, check=True)
    for expected in ("José – Célina", "Ibu Dörte", "Bahasa Indonesia – Étika",
                     "Diskusi “empati” dan café – résumé", "Motivasi très baik"):
        assert expected in result.stdout, f"External PDF reader lost Unicode: {expected}"
