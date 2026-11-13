#!/usr/bin/env python3
"""M-028 — printable synthetic PDF/Excel preflight (no real student data).

PDF: Poppler render, word bounding boxes, page labels, printable margins.
XLSX: OOXML print settings, range, one sheet, full appendix and blanko.
This is NOT a replacement for real Microsoft Excel Print Preview.
"""
from __future__ import annotations

import re
import struct
import subprocess
import os
import xml.etree.ElementTree as ET
from pathlib import Path
from zipfile import ZipFile

ROOT = Path(os.environ.get("RUNNER_TEMP", "/tmp")) / "jurnalgenius-draft-samples"
OUTPUT = ROOT / "M028-print-thumbnails"
OUTPUT.mkdir(exist_ok=True, parents=True)
NS = {"x": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}
LABEL = "DRAF INTERNAL - TIDAK UNTUK ORANG TUA"


def command(*args: str) -> str:
    return subprocess.run(args, check=True, capture_output=True, text=True).stdout


def pdf_qa(filename: str, *, min_pages: int, marker: str | None = None) -> dict:
    path = ROOT / filename
    assert path.is_file(), f"PDF fixture missing: {filename}"
    info = command("pdfinfo", str(path))
    pages = int(re.search(r"(?m)^Pages:\s*(\d+)", info).group(1))
    assert pages >= min_pages, f"{filename}: expected at least {min_pages} pages, got {pages}"
    xhtml = command("pdftotext", "-bbox-layout", "-enc", "UTF-8", str(path), "-")
    doc = ET.fromstring(xhtml)
    page_elements = [x for x in doc.iter() if x.tag.rsplit("}", 1)[-1] == "page"]
    assert len(page_elements) == pages, f"{filename}: PDF page XML count mismatch"

    all_words = []
    for index, page in enumerate(page_elements, start=1):
        width = float(page.attrib["width"])
        height = float(page.attrib["height"])
        assert abs(width - 612) <= 1 and abs(height - 792) <= 1, (
            f"{filename}: page {index} differs from approved Letter size")
        words = [elem for elem in page.iter() if elem.tag.rsplit("}", 1)[-1] == "word"]
        assert words, f"{filename}: printed page {index} has no text"
        page_tokens = [x.text or "" for x in words]
        page_text = " ".join(page_tokens)
        assert "DRAF INTERNAL" in page_text and "TIDAK UNTUK ORANG TUA" in page_text, (
            f"{filename}: draft classification missing from page {index}")
        if pages > 1:
            assert re.search(rf"Halaman\s+{index}\s*/\s*{pages}", page_text), (
                f"{filename}: inaccurate PDF page number {index}/{pages}")
        for word in words:
            x1 = float(word.attrib["xMin"])
            y1 = float(word.attrib["yMin"])
            x2 = float(word.attrib["xMax"])
            y2 = float(word.attrib["yMax"])
            assert -0.75 <= x1 < x2 <= width + 0.75, (
                f"{filename}: horizontal glyph clipping page {index}: {word.text}")
            assert -0.75 <= y1 < y2 <= height + 0.75, (
                f"{filename}: vertical glyph clipping page {index}: {word.text}")
        all_words.extend(page_tokens)

    text = " ".join(all_words)
    if marker:
        assert marker in text, f"{filename}: PDF end marker lost: {marker}"
    for selected in {1, pages}:
        stem = path.stem + f"-p{selected:02d}"
        target = OUTPUT / stem
        subprocess.run([
            "pdftoppm", "-f", str(selected), "-l", str(selected),
            "-singlefile", "-scale-to", "1100", "-png",
            str(path), str(target)
        ], check=True, capture_output=True)
        png = target.with_suffix(".png")
        data = png.read_bytes()
        assert data[:8] == b"\x89PNG\r\n\x1a\n" and len(data) > 3000, (
            f"{filename}: rendered page {selected} appears empty or broken")
        image_w, image_h = struct.unpack(">II", data[16:24])
        assert image_w > 600 and image_h > 800, (
            f"{filename}: preview bitmap resolution unexpectedly low")

    return {"file": filename, "pages": pages, "words": len(all_words)}


def xlsx_qa(filename: str, *, min_kbm: int = 0, appendix: bool = False) -> dict:
    path = ROOT / filename
    assert path.is_file(), f"Excel fixture missing: {filename}"
    with ZipFile(path) as archive:
        assert archive.testzip() is None, f"{filename}: damaged ZIP"
        assert "xl/worksheets/sheet2.xml" not in archive.namelist(), (
            f"{filename}: unexpectedly split worksheet")
        sheet = ET.fromstring(archive.read("xl/worksheets/sheet1.xml"))
        workbook = ET.fromstring(archive.read("xl/workbook.xml"))
        assert len(workbook.findall(".//x:sheet", NS)) == 1, (
            f"{filename}: must contain exactly one REPORT sheet")
        area = workbook.find(".//x:definedName[@name='_xlnm.Print_Area']", NS)
        assert area is not None, f"{filename}: print area missing"
        match = re.fullmatch(r"REPORT!\$B\$2:\$P\$(\d+)", area.text or "")
        assert match, f"{filename}: print area diverges from B:P blanko"
        final_row = int(match.group(1))
        rows = sheet.findall(".//x:sheetData/x:row", NS)
        nonempty_rows = [
            int(row.attrib["r"]) for row in rows if row.findall("./x:c", NS)
        ]
        assert nonempty_rows and max(nonempty_rows) <= final_row, (
            f"{filename}: print area omits content")
        setup = sheet.find("./x:pageSetup", NS)
        assert setup is not None
        assert (setup.attrib.get("orientation"), setup.attrib.get("paperSize"),
                setup.attrib.get("fitToWidth"), setup.attrib.get("fitToHeight")) == (
            "portrait", "9", "1", "0"), f"{filename}: Excel page setup changed"
        fit = sheet.find("./x:sheetPr/x:pageSetUpPr", NS)
        assert fit is not None and fit.attrib.get("fitToPage") == "1"
        footer = sheet.find(".//x:headerFooter/x:oddFooter", NS)
        assert footer is not None and LABEL in (footer.text or ""), (
            f"{filename}: no repeating print footer")
        assert not sheet.findall(".//x:f", NS), f"{filename}: executable formula found"
        for row in rows:
            if "ht" in row.attrib:
                h = float(row.attrib["ht"])
                assert 0 < h <= 220, f"{filename}: oversized row height {h}"
        merges = sheet.findall(".//x:mergeCell", NS)
        for merged in merges:
            ref = merged.attrib["ref"]
            endpoints = re.findall(r"([A-Z]+)(\d+)", ref)
            assert len(endpoints) == 2, f"{filename}: bad merge {ref}"
            assert max(int(k) for _, k in endpoints) <= final_row, (
                f"{filename}: merged cells beyond print area {ref}")
        cells = {
            cell.attrib["r"]: "".join(cell.itertext())
            for row in rows for cell in row.findall("./x:c", NS)
        }
        if min_kbm:
            assert cells.get("B19") == "1" and cells.get(f"B{18 + min_kbm}") == str(min_kbm), (
                f"{filename}: printed KBM sequence is incomplete")
        if appendix:
            assert any("LAMPIRAN TEKS LENGKAP - DRAF INTERNAL" in value
                       for value in cells.values()), f"{filename}: appendix missing"
            assert final_row > 84, f"{filename}: print area fails to cover appendix"
        return {"file": filename, "print_last_row": final_row, "merges": len(merges)}


def main() -> None:
    for filename, pages, marker in [
        ("CONTOH-DRAF-JurnalGenius.pdf", 1, None),
        ("QA-100-KBM-REPORT.pdf", 4, "QA100_MATERI_100"),
        ("QA-LAMPIRAN-REPORT.pdf", 2, "QA_KONSELOR_AKHIR"),
        ("QA-UNICODE-REPORT.pdf", 1, "José"),
    ]:
        result = pdf_qa(filename, min_pages=pages, marker=marker)
        print("M-028 PDF verified:", result)
    for filename, count, appendix in [
        ("CONTOH-DRAF-JurnalGenius.xlsx", 24, False),
        ("QA-100-KBM-REPORT.xlsx", 100, False),
        ("QA-LAMPIRAN-REPORT.xlsx", 1, True),
        ("QA-OVER32K-REPORT.xlsx", 1, True),
    ]:
        result = xlsx_qa(filename, min_kbm=count, appendix=appendix)
        print("M-028 XLSX print metadata verified:", result)
    print("M-028 PASS: PDF rendered and bounded; XLSX print metadata checked.")
    print("M-028 LIMITATION: physical Excel desktop Print Preview not tested.")


if __name__ == "__main__":
    main()
