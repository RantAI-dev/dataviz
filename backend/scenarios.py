from dataclasses import dataclass
from pathlib import Path

from config import DATA


@dataclass(frozen=True)
class Source:
    path: Path
    filename: str
    doc_id: str
    force_pixels: bool = False
    original_sha256: str | None = None


@dataclass(frozen=True)
class Scenario:
    id: str
    short_label: str
    title: str
    subtitle: str
    expected_verdict: str
    sources: tuple[Source, ...]

    def public(self, has_cached_trace):
        return {
            "id": self.id, "short_label": self.short_label, "title": self.title,
            "subtitle": self.subtitle, "expected_verdict": self.expected_verdict,
            "has_cached_trace": has_cached_trace, "files": [item.filename for item in self.sources],
        }


CORE = ("DOC-01", "DOC-03", "DOC-05", "DOC-06", "DOC-08", "DOC-09", "DOC-10", "DOC-12")


def package(replacements=None):
    replacements = replacements or {}
    sources = []
    for doc_id in CORE:
        if doc_id in replacements and replacements[doc_id] is None:
            continue
        filename = replacements.get(doc_id, f"{doc_id}_Master_A.pdf")
        manual = filename.startswith("M")
        folder = {"M": "05_Manual_Samples", "T": "04_Digital_Test_Samples"}.get(
            filename[0], "02_Synthetic_Documents"
        )
        artifact_id = "T076" if filename == "T076_paket_duplikat.pdf" else doc_id
        sources.append(Source(DATA / folder / filename, filename, artifact_id, manual))
    return tuple(sources)


SCENARIOS = {
    item.id: item for item in (
        Scenario("s1_approved", "1 · Berkas lengkap", "Berkas Lengkap Rawat Inap UC-001",
                 "8 dokumen inti master normal • target APPROVED", "APPROVED", package()),
        Scenario("s2_missing", "2 · Bukti wajib kurang", "Bukti Wajib Kurang",
                 "Diagnosis akhir kosong dan tanggal kuitansi tertutup", "DATA KURANG",
                 package({"DOC-03": "T060_DOC-03_diagnosis_kosong.pdf",
                          "DOC-09": "T056_DOC-09_tanggal_tertutup.pdf"})),
        Scenario("s3_fraud", "3 · Kuitansi berulang", "Kuitansi Berulang",
                 "Kuitansi identik pada halaman 1 dan 3, dengan No. SEP tertutup",
                 "INDIKASI FRAUD",
                 package({"DOC-01": "T061_DOC-01_nomor_sep_tertutup.pdf",
                          "DOC-09": "T076_paket_duplikat.pdf", "DOC-10": None})),
        Scenario("s4_handwritten", "4 · Tulisan tangan & foto", "Tulisan Tangan & Foto",
                 "Resume tulisan tangan, foto laboratorium redup, dan nota tanpa tanggal",
                 "DATA KURANG",
                 package({"DOC-03": "M01_DOC03_Handwritten_Clear.pdf",
                          "DOC-05": "M08_DOC05_Low_Light.pdf",
                          "DOC-10": "M05_DOC10_Missing_Date.pdf"})),
    )
}
