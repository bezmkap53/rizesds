import { AYT_SUBJECTS, SUBJECT_ORDER, TYT_SCORE_CONFIG, TYT_SUBJECTS } from "../config/constants.js";

export const $ = (id) => document.getElementById(id);

export function normalizeSlug(str) {
  const map = { ç: "c", Ç: "c", ğ: "g", Ğ: "g", ı: "i", İ: "i", ö: "o", Ö: "o", ş: "s", Ş: "s", ü: "u", Ü: "u" };
  return String(str || "")
    .trim()
    .replace(/[çÇğĞıİöÖşŞüÜ]/g, (ch) => map[ch] || ch)
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, "");
}

export function escapeHtml(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function toNum(v) {
  const s = String(v ?? "").replace(",", ".").trim();
  const n = parseFloat(s);
  return Number.isFinite(n) ? n : 0;
}

export function formatDateTR(isoDate) {
  if (!isoDate) return "-";
  const parts = String(isoDate).split("-");
  return parts.length === 3 ? `${parts[2]}.${parts[1]}.${parts[0]}` : isoDate;
}

export function parseSinifSube(sinifValue, subeValue = "") {
  const rawSinif = String(sinifValue ?? "").trim();
  const rawSube = String(subeValue ?? "").trim();
  if (rawSinif && rawSube) {
    return { sinif: rawSinif, sube: rawSube };
  }
  const combined = rawSinif || rawSube;
  if (!combined) return { sinif: null, sube: null };

  const slashMatch = combined.match(/^(\d{1,2})\s*[\/\-_]\s*([A-Za-zÇĞİÖŞÜçğıöşü]+)$/);
  if (slashMatch) return { sinif: slashMatch[1], sube: slashMatch[2].toUpperCase() };

  const compactMatch = combined.match(/^(\d{1,2})\s*([A-Za-zÇĞİÖŞÜçğıöşü]+)$/);
  if (compactMatch) return { sinif: compactMatch[1], sube: compactMatch[2].toUpperCase() };

  return { sinif: rawSinif || null, sube: rawSube || null };
}

export function formatSinifSube(profile) {
  const parsed = parseSinifSube(profile?.sinif, profile?.sube);
  if (parsed.sinif && parsed.sube) return `${parsed.sinif}/${parsed.sube}`;
  return parsed.sinif || parsed.sube || "-";
}

export function getRowClassParts(r) {
  return parseSinifSube(r?.sinif, r?.sube);
}

export function getSchoolFilterKey(r) {
  return `${String(r.kurum_kodu || "").trim()}__${String(r.okul_adi || r.kurum_kodu || "-").trim()}`;
}

export function getExamType(exam) {
  return String(exam?.tur || exam?.sinav_turu || exam?.exam_type || "TYT").toUpperCase();
}

export function getSubjectsForType(examType) {
  return String(examType || "TYT").toUpperCase() === "AYT" ? AYT_SUBJECTS : TYT_SUBJECTS;
}

export function getSubjectOrder(name) {
  const idx = SUBJECT_ORDER.indexOf(name);
  return idx === -1 ? 999 : idx;
}

export function shortSubjectHeader(name) {
  if (name === "Din Kültürü ve Ahlak Bilgisi") return "DKAB Net";
  if (name === "Temel Matematik") return "Temel Mat Net";
  return `${name} Net`;
}

export function calculateTytScore(detail, fallbackTotalNet = 0) {
  let weightedSum = 0;
  let hasSubjectNet = false;

  if (detail && typeof detail === "object") {
    Object.entries(TYT_SCORE_CONFIG.weights).forEach(([label, coeff]) => {
      const entry = detail[label];
      if (entry && typeof entry === "object") {
        const net = entry.net !== undefined && entry.net !== null && entry.net !== ""
          ? toNum(entry.net)
          : toNum(entry.d) - toNum(entry.y) / 4;
        weightedSum += net * coeff;
        hasSubjectNet = true;
      }
    });
  }

  if (!hasSubjectNet) {
    weightedSum = toNum(fallbackTotalNet) * 3.0;
  }

  return Number((TYT_SCORE_CONFIG.baseScore + weightedSum).toFixed(2));
}

export function isTytResult(r, exam = null) {
  const declaredType = exam
    ? String(r?.sinav_turu || exam?.tur || exam?.sinav_turu || exam?.exam_type || "TYT").toUpperCase()
    : String(r?.sinav_turu || "").toUpperCase();
  return (
    declaredType === "TYT" ||
    (!r?.sinav_turu && r?.ders_detay && typeof r.ders_detay === "object" && "Türkçe" in r.ders_detay)
  );
}

export function getResultScore(r, exam = null) {
  return toNum(isTytResult(r, exam) ? calculateTytScore(r.ders_detay, r.toplam_net) : (r.puan ?? r.toplam_net));
}

export function buildDefaultKeyRows(examType) {
  const subjects = getSubjectsForType(examType);
  const opts = ["A", "B", "C", "D", "E"];
  const rows = [];
  let qNo = 1;
  subjects.forEach((s) => {
    for (let i = 1; i <= s.max; i++) {
      const colName = `${s.label} ${i}`;
      const ansA = opts[(qNo - 1) % 5];
      const matchA = i < s.max ? `${s.label} ${i + 1}` : `${s.label} 1`;
      rows.push({
        q_no: qNo,
        ders: s.label,
        col_name: colName,
        ans_a: ansA,
        match_a: matchA,
        ans_b: "",
        kazanim: ""
      });
      qNo++;
    }
  });
  return rows;
}

export function buildSubjectKeys(subject, suffixList) {
  const bases = [subject.label, subject.key, ...(subject.aliases || [])];
  const keys = [];
  bases.forEach((b) => {
    suffixList.forEach((sf) => {
      keys.push(`${b} ${sf}`, `${b}_${sf}`, `${b}-${sf}`, `${b}${sf}`, `${b}.${sf}`);
    });
  });
  return keys;
}

export function getField(row, keys) {
  const normalizedKeys = keys.map((k) => normalizeSlug(k));
  const rowEntries = Object.keys(row).map((rk) => ({
    raw: rk,
    norm: normalizeSlug(rk),
    val: row[rk]
  }));

  for (const nk of normalizedKeys) {
    const hit = rowEntries.find((e) => e.norm === nk && e.val !== "" && e.val != null);
    if (hit) return hit.val;
  }

  for (const nk of normalizedKeys) {
    if (nk.length < 3) continue;
    const hit = rowEntries.find((e) => e.norm.includes(nk) && e.val !== "" && e.val != null);
    if (hit) return hit.val;
  }

  return "";
}

export function generateId(prefix = "usr") {
  return (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function")
    ? crypto.randomUUID()
    : `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}
