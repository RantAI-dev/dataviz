import re
from collections import defaultdict
from dataclasses import dataclass

from config import PROFILE
from llm_mapper import DOC_TYPES, FIELDS, compact
from scenarios import CORE

THRESHOLD = 90
REGULATION = {
    "DOC-01": "PerBPJS 7/2018 Ps. 20a", "DOC-03": "PerBPJS 7/2018 Ps. 20b",
    "DOC-05": "PerBPJS 7/2018 Ps. 20d", "DOC-06": "PerBPJS 7/2018 Ps. 20d",
    "DOC-08": "PerBPJS 7/2018 Ps. 20h", "DOC-09": "PerBPJS 7/2018 Ps. 20h",
    "DOC-10": "PerBPJS 7/2018 Ps. 20h", "DOC-12": "PerBPJS 7/2018 Ps. 18",
}


@dataclass
class Evidence:
    doc: dict
    page_num: int
    field: dict | None = None

    @property
    def doc_id(self):
        return self.doc["doc_id"]

    @property
    def key(self):
        return self.field["key"] if self.field else None

    @property
    def raw(self):
        return self.field["raw_value"] if self.field else None

    @property
    def value(self):
        return self.field["normalized_value"] if self.field else None

    @property
    def confidence(self):
        return (self.field["confidence"] or 0) if self.field else 0


def compare(left, right, label, titles=None):
    if not (left and right):
        return None
    result = {"label": label}
    for index, (side, source) in enumerate((("left", left), ("right", right))):
        result.update({
            f"{side}_title": titles[index] if titles else source.doc["display_name"],
            f"{side}_doc_id": source.doc_id, f"{side}_page_num": source.page_num,
            f"{side}_field_key": source.key, f"{side}_raw_value": source.raw,
        })
    return result


class Verification:
    def __init__(self, documents, page_types):
        self.documents = documents
        self.page_types = page_types
        self.field_index = defaultdict(list)
        self.pages = defaultdict(list)
        self.rules = []
        self.findings = []
        for doc in documents:
            for page in doc["pages"]:
                page_num = page["page_num"]
                self.pages[page_types[doc["doc_id"], page_num]].append((Evidence(doc, page_num), page))
            for field in doc["fields"]:
                page_num = field["page_num"]
                doc_type = page_types[doc["doc_id"], page_num]
                self.field_index[doc_type, field["key"]].append(Evidence(doc, page_num, field))

    def values(self, doc_type, key):
        return [ev for ev in self.field_index[doc_type, key] if ev.value is not None]

    def best(self, doc_type, key):
        return max(self.values(doc_type, key), key=lambda ev: ev.confidence, default=None)

    def finding(self, rule_id, severity, title, description, evidence=None, *,
                badge=None, regulatory_ref=None, pair=None, suffix=""):
        item = {
            "id": f"finding_{rule_id}{suffix}", "severity": severity,
            "badge": badge or {"fraud": "Eskalasi Antifraud", "blocking": "Bukti wajib",
                               "warning": "Perlu tinjauan", "info": "Info"}[severity],
            "title": title, "description": description, "rule_id": rule_id,
            "regulatory_ref": regulatory_ref,
            "primary_doc_id": evidence.doc_id if evidence else "",
            "primary_page_num": evidence.page_num if evidence else 1,
            "primary_field_key": evidence.key if evidence else None,
            "primary_evidence_id": evidence.field["evidence_id"] if evidence and evidence.field else None,
            "compare_target": pair,
        }
        self.findings.append(item)
        if evidence and severity in ("fraud", "blocking", "warning"):
            doc = evidence.doc
            doc["needs_review"] = True
            if doc["status_badge"] == "Valid":
                doc["status_badge"] = badge if badge in (
                    "Kosong", "Tertutup", "Tidak terbaca", "Tidak cocok", "Duplikat"
                ) else "Perlu tinjauan"
        return item["id"]

    def rule(self, rule_id, group, title, status, detail, evidence=None, *,
             ref=None, gate=None, finding_id=None):
        self.rules.append({
            "rule_id": rule_id, "group": group, "regulatory_ref": ref, "name": title,
            "status": status, "hard_gate": gate, "detail": detail,
            "doc_id": evidence.doc_id if evidence else None,
            "page_num": evidence.page_num if evidence else None,
            "field_key": evidence.key if evidence else None, "finding_id": finding_id,
        })

    def duplicates(self):
        seen_hashes, seen_numbers = {}, {}
        pairs = []
        for source, page in self.pages["DOC-09"]:
            receipt = next((ev for ev in self.values("DOC-09", "receipt_number")
                            if (ev.doc_id, ev.page_num) == (source.doc_id, source.page_num)), source)
            image_hash = page["image_sha256"]
            prior = seen_hashes.get(image_hash) or seen_numbers.get(receipt.value)
            if prior:
                pairs.append((prior, receipt))
                continue
            seen_hashes[image_hash] = receipt
            if receipt.value:
                seen_numbers[receipt.value] = receipt
        ref = REGULATION["DOC-09"]
        if pairs:
            finding_id = None
            for index, (left, right) in enumerate(pairs):
                detail = f"Kuitansi berulang pada halaman {left.page_num} dan {right.page_num}."
                if left.raw:
                    detail += f" Nomor kuitansi {left.raw}."
                detail += " Total billing dihitung satu kali."
                pair = compare(left, right, "Bandingkan kuitansi duplikat",
                               (f"Kuitansi · Halaman {left.page_num}", f"Kuitansi · Halaman {right.page_num}"))
                created = self.finding("RULE-AF-01", "fraud", "Kuitansi duplikat terdeteksi", detail,
                                       left, badge="Duplikat", regulatory_ref=ref, pair=pair,
                                       suffix=f"_{index + 1}" if index else "")
                left.doc.update(status_badge="Duplikat", needs_review=True)
                right.doc.update(status_badge="Duplikat", needs_review=True)
                finding_id = finding_id or created
            self.rule("RULE-AF-01", "Antifraud", "Duplikasi kuitansi", "Eskalasi",
                      self.findings[0]["description"], pairs[0][0], ref=ref, gate="fraud",
                      finding_id=finding_id)
            return
        has_receipt = bool(self.values("DOC-09", "receipt_number"))
        self.rule("RULE-AF-01", "Antifraud", "Duplikasi kuitansi",
                  "Lolos" if has_receipt else "Belum pasti",
                  "Hash halaman dan nomor kuitansi diperiksa."
                  if has_receipt else "Nomor kuitansi belum tersedia untuk pemeriksaan.",
                  self.best("DOC-09", "receipt_number"), ref=ref)

    def completeness(self):
        readable = complete = slots = 0
        for doc_type in CORE:
            slots += 1
            pages = self.pages[doc_type]
            ref = REGULATION[doc_type]
            display = DOC_TYPES[doc_type][0]
            rule_id = f"RULE-KE-{doc_type[-2:]}"
            first_finding = None
            document = pages[0][0] if pages else None
            if pages:
                complete += 1
                readable += 1
            else:
                first_finding = self.finding(
                    rule_id, "blocking", f"{display} belum tersedia",
                    f"Unggah dokumen {doc_type} untuk melengkapi paket klaim.", regulatory_ref=ref,
                )
            for field in FIELDS[doc_type]:
                if not field.required:
                    continue
                slots += 1
                values = self.values(doc_type, field.key)
                candidates = self.field_index[doc_type, field.key]
                if any(ev.field["bbox"] and ev.field["status"] != "Tidak terbaca" for ev in candidates):
                    readable += 1
                if values:
                    complete += 1
                    continue
                if not document:
                    continue
                source = next((ev for ev in candidates if ev.field["bbox"]), candidates[0] if candidates else document)
                status = source.field["status"] if source.field else "Tidak terbaca"
                pair = None
                detail = f"{field.label} berstatus {status.lower()} pada {display}."
                if field.key == "final_diagnosis":
                    right = self.best("DOC-12", "diagnosis_code")
                    if right:
                        pair = compare(source, right, "Bandingkan Resume Medis dan E-Klaim")
                        detail += f" Luaran E-Klaim memuat {right.value}. Minta Resume Medis lengkap kepada RS."
                        if right.doc["status_badge"] == "Valid":
                            right.doc["status_badge"] = "Pembanding"
                elif field.key == "receipt_date":
                    detail += " Minta kuitansi bertanggal yang dapat dibaca."
                finding_id = self.finding(
                    rule_id, "blocking", f"{field.label} {status.lower()}", detail, source,
                    badge=status, regulatory_ref=ref, pair=pair, suffix=f"_{field.key}",
                )
                first_finding = first_finding or finding_id
            self.rule(rule_id, "Kelengkapan", f"Bukti wajib {display}",
                      "Gagal" if first_finding else "Lolos",
                      "Dokumen atau bidang wajib perlu dilengkapi." if first_finding else "Bukti wajib terisi.",
                      document, ref=ref, gate="incomplete" if first_finding else None,
                      finding_id=first_finding)
        return readable, complete, slots

    def check(self, rule_id, group, title, sources, condition, *, ref, fraud=False):
        first = next((source for source in sources if source), None)
        gate, finding_id = None, None
        if any(source is None for source in sources):
            status, detail = "Belum pasti", "Bukti pembanding belum lengkap."
        else:
            values = [source.value for source in sources]
            if condition(*values):
                status, detail = "Lolos", "Bukti sumber konsisten."
            else:
                certain = all(source.confidence >= .90 for source in sources)
                gate = "fraud" if fraud and certain else "incomplete"
                status = "Eskalasi" if gate == "fraud" else "Gagal" if certain else "Belum pasti"
                detail = "Nilai pada bukti sumber berbeda atau berada di luar rentang yang berlaku."
                right = sources[-1]
                pair = compare(first, right, "Bandingkan bukti sumber") if right != first else None
                finding_id = self.finding(rule_id, "fraud" if gate == "fraud" else "blocking",
                                          title, detail, first, badge="Tidak cocok",
                                          regulatory_ref=ref, pair=pair)
        self.rule(rule_id, group, title, status, detail, first, ref=ref, gate=gate, finding_id=finding_id)

    def identity(self):
        for key, label, number in (("patient_name", "Nama pasien", "01"), ("rm_number", "No. RM", "02"),
                                   ("sep_number", "No. SEP", "03")):
            expected = [doc_type for doc_type in CORE
                        if any(field.key == key and field.required for field in FIELDS[doc_type])]
            observations = [ev for doc_type in expected for ev in self.values(doc_type, key)]
            conflict = next(((left, right) for left in observations for right in observations
                             if left.confidence >= .90 and right.confidence >= .90
                             and compact(left.value) != compact(right.value)), None)
            sources = conflict or [self.best(doc_type, key) for doc_type in expected]
            if not conflict and all(sources):
                anchor, *rest = sources
                mismatch = next((item for item in rest if compact(item.value) != compact(anchor.value)), None)
                if mismatch:
                    sources = [anchor, mismatch]
            self.check(f"RULE-ID-{number}", "Identitas", f"Kesesuaian {label}", sources,
                       lambda *values: len({compact(value) for value in values}) == 1,
                       ref=REGULATION["DOC-01"], fraud=True)

    def chronology(self):
        admission = self.best("DOC-03", "admission_date")
        discharge = self.best("DOC-03", "discharge_date")
        ref = REGULATION["DOC-03"]
        self.check("RULE-KR-01", "Kronologi", "Urutan masuk dan keluar",
                   [admission, discharge], lambda start, end: start <= end, ref=ref)
        self.check("RULE-KR-02", "Kronologi", "Periode Resume Medis dan E-Klaim",
                   [admission, discharge, self.best("DOC-12", "admission_date"), self.best("DOC-12", "discharge_date")],
                   lambda first_in, first_out, second_in, second_out: (first_in, first_out) == (second_in, second_out),
                   ref=ref)
        self.check("RULE-KR-03", "Kronologi", "Tanggal SEP dan tanggal masuk",
                   [self.best("DOC-01", "sep_date"), admission], lambda sep, start: sep <= start, ref=ref)
        self.check("RULE-KR-04", "Kronologi", "Tanggal kuitansi setelah pelayanan",
                   [self.best("DOC-09", "receipt_date"), discharge], lambda receipt, end: receipt >= end,
                   ref=REGULATION["DOC-09"])
        for number, doc_type, key, label in (
            ("05", "DOC-10", "note_date", "Tanggal nota pada periode rawat"),
            ("06", "DOC-05", "lab_date", "Waktu hasil laboratorium pada periode rawat"),
            ("07", "DOC-06", "radiology_date", "Tanggal pemeriksaan radiologi pada periode rawat"),
        ):
            self.check(f"RULE-KR-{number}", "Kronologi", label, [self.best(doc_type, key), admission, discharge],
                       lambda timestamp, start, end: start <= timestamp <= end, ref=REGULATION[doc_type])
        self.check("RULE-KR-08", "Kronologi", "Periode billing sesuai masa rawat",
                   [self.best("DOC-08", "billing_period"), admission, discharge],
                   lambda period, start, end: period == f"{start}/{end}", ref=REGULATION["DOC-08"])

    def financial(self):
        bill = self.best("DOC-08", "billing_total")
        receipts = self.values("DOC-09", "receipt_amount")
        if bill:
            receipts.sort(key=lambda receipt: (receipt.value != bill.value, receipt.confidence))
        self.check("RULE-FI-01", "Finansial", "Rekonsiliasi total billing dan kuitansi",
                   [bill, *receipts] if receipts else [bill, None],
                   lambda total, *amounts: all(total == amount for amount in amounts),
                   ref=REGULATION["DOC-09"], fraud=True)
        self.check("RULE-FI-02", "Finansial", "Rekonsiliasi nota dan komponen laboratorium",
                   [self.best("DOC-10", "note_amount"), self.best("DOC-08", "billing_lab"),
                    self.best("DOC-10", "note_service")],
                   lambda note, lab, service: note == lab and compact(service) in ("laboratorium", "lab"),
                   ref=REGULATION["DOC-10"], fraud=True)
        source = self.best("DOC-12", "source_billing")
        self.check("RULE-FI-03", "Finansial", "Billing sumber dalam E-Klaim",
                   [source, bill], lambda a, b: a == b, ref=REGULATION["DOC-12"], fraud=True)

    def clinical(self):
        def same_diagnosis(resume, eclaim):
            return bool(re.search(rf"(?<!\w){re.escape(eclaim)}(?!\w)", resume, re.I))
        self.check("RULE-KL-01", "Klinis", "Kode diagnosis utama lintas dokumen",
                   [self.best("DOC-03", "final_diagnosis"), self.best("DOC-12", "diagnosis_code")],
                   same_diagnosis, ref=REGULATION["DOC-03"])

    def quality(self):
        for doc in self.documents:
            for page in doc["pages"]:
                if page["is_blank"]:
                    self.finding("RULE-QA-01", "info", "Halaman putih terdeteksi",
                                 "Halaman putih dicatat dalam jejak kualitas sumber.",
                                 Evidence(doc, page["page_num"]), badge="Halaman putih",
                                 suffix=f"_{doc['doc_id']}_{page['page_num']}")
            if doc["doc_type"] == "UNKNOWN" and any(not page["is_blank"] for page in doc["pages"]):
                self.finding("RULE-QA-02", "warning", "Jenis dokumen belum dikenali",
                             "Judul atau penanda formulir belum cukup terbaca.", Evidence(doc, 1),
                             suffix=f"_{doc['doc_id']}")

    def case_meta(self):
        def value_for(key, preference):
            values = [self.best(doc_type, key) for doc_type in preference]
            return next((ev.raw for ev in values if ev), "")
        period = value_for("billing_period", ("DOC-08",))
        bill = self.best("DOC-08", "billing_total")
        # Display one source total; receipts and embedded notes are reconciliation evidence.
        total = f"Rp{int(bill.value):,}".replace(",", ".") if bill else "Belum tersedia"
        texts = [compact(page["raw_ocr_text"]) for doc in self.documents for page in doc["pages"]]
        synthetic = any("dataujitidaksahuntukklaim" in text for text in texts)
        facility = next(("RS Nusa Arunika" for text in texts if "rsnusaarunika" in text), "")
        return {
            "episode_id": value_for("episode_id", ("DOC-12",)), "facility": facility,
            "patient_name": value_for("patient_name", ("DOC-12", "DOC-01", *CORE)),
            "rm_number": value_for("rm_number", ("DOC-12", "DOC-01", *CORE)),
            "sep_number": value_for("sep_number", ("DOC-12", "DOC-01", *CORE)),
            "period": period, "total_billing_display": total, "is_synthetic": synthetic,
        }

    def run(self):
        self.duplicates()
        readable, complete, slots = self.completeness()
        self.identity()
        self.chronology()
        self.financial()
        self.clinical()
        self.quality()

        def component(key, label, max_value, numerator, denominator, note):
            return {"key": key, "label": label, "max": max_value, "numerator": numerator,
                    "denominator": denominator, "earned": round(max_value * numerator / denominator, 2),
                    "note": note}

        passed = sum(rule["status"] == "Lolos" for rule in self.rules)
        components = [
            component("readability", "Keterbacaan Sumber", 20, readable, slots, "Area bukti wajib yang dapat dinilai."),
            component("completeness", "Kelengkapan Bukti", 40, complete, slots, "Slot dokumen dan bidang wajib terisi."),
            component("rules", "Kepatuhan Aturan", 40, passed, len(self.rules), "Seluruh aturan tetap dihitung jika bukti kurang."),
        ]
        score = round(sum(item["earned"] for item in components), 2)
        fraud = any(rule["hard_gate"] == "fraud" for rule in self.rules)
        incomplete = any(rule["hard_gate"] == "incomplete" for rule in self.rules) or score < THRESHOLD
        severity = {"fraud": 0, "blocking": 1, "warning": 2, "info": 3}
        self.findings.sort(key=lambda item: severity[item["severity"]])
        cta = next((item for item in self.findings if item["severity"] in ("fraud", "blocking")), None)
        if fraud:
            verdict, title = "INDIKASI FRAUD", "Tinjauan Antifraud Diperlukan"
            action = "Bandingkan bukti sumber dan teruskan paket ke tim antifraud."
        elif incomplete:
            verdict, title = "DATA KURANG", "Bukti Klaim Perlu Dilengkapi"
            action = "Minta kelengkapan kepada RS dan periksa kembali bidang yang ditandai."
        else:
            verdict, title = "APPROVED", "Lolos Verifikasi Dokumen Simulasi"
            action = "Lanjutkan ke peninjauan keputusan verifikator."
        return {
            "verdict": verdict, "verdict_title": title, "verdict_reason": cta["description"] if cta else (
                f"Skor dokumen {score:g}/100 di bawah ambang {THRESHOLD}/100."
                if incomplete else f"Bukti wajib dan pemeriksaan {PROFILE} terpenuhi."
            ),
            "recommended_action": action, "cta_finding_id": cta["id"] if cta else None,
            "scores": {
                "total": score, "threshold": THRESHOLD, "components": components,
                "fraud_flag": {"escalated": fraud, "label": "Eskalasi Antifraud" if fraud else "Rendah / Bersih"},
                "judge_status": "Bukti tidak cukup",
            },
            "findings": self.findings, "rules": self.rules, "case_meta": self.case_meta(),
        }
