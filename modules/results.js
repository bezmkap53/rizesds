import { getResultsTableName, state } from "../core/state.js";
import { hideAlert, showAlert } from "../core/ui.js";
import {
  $,
  buildSubjectKeys,
  calculateTytScore,
  escapeHtml,
  getExamType,
  getField,
  getResultScore,
  getSubjectsForType,
  normalizeSlug,
  parseSinifSube,
  toNum
} from "../core/utils.js";
import { fetchScopedResults, supabase } from "../services/supabaseClient.js";
import { ensureStudentProfilesExist } from "./users.js";

let callbacks = {};

function downloadTemplate() {
  if (typeof XLSX === "undefined") {
    showAlert($("resultMsg"), "Excel kütüphanesi yüklenemedi.");
    return;
  }
  const examId = $("resultUploadExamSelect")?.value;
  const exam = state.exams.find((x) => String(x.id) === String(examId));
  const type = getExamType(exam);
  const subjects = getSubjectsForType(type);

  const studentRow1 = {
    "Kurum Kodu": "123456",
    "Öğrenci No": "101",
    "Ad Soyad": "Ali Yılmaz",
    "Sınıf": "12A",
    "Kitapçık": "A"
  };
  const studentRow2 = {
    "Kurum Kodu": "654321",
    "Öğrenci No": "205",
    "Ad Soyad": "Ayşe Demir",
    "Sınıf": "12B",
    "Kitapçık": "A"
  };

  const opts = ["A", "B", "C", "D", "E"];
  const keyListRows = [];
  let qGlobalNo = 1;

  subjects.forEach((s) => {
    for (let i = 1; i <= s.max; i++) {
      const colName = `${s.label} ${i}`;
      const correctA = opts[(qGlobalNo - 1) % 5];
      const bMatchCol = i < s.max ? `${s.label} ${i + 1}` : `${s.label} 1`;
      studentRow1[colName] = correctA;
      studentRow2[colName] = i % 4 === 0 ? "" : (i % 3 === 0 ? opts[qGlobalNo % 5] : correctA);
      keyListRows.push({
        "Soru No": qGlobalNo,
        "Sütun Adı": colName,
        "Ders": s.label,
        "Doğru Cevap (A)": correctA,
        "A Grubu Karşılığı": bMatchCol,
        "Doğru Cevap (B)": "",
        "Kazanım": ""
      });
      qGlobalNo++;
    }
  });

  const wb = XLSX.utils.book_new();
  const wsStudents = XLSX.utils.json_to_sheet([studentRow1, studentRow2]);
  XLSX.utils.book_append_sheet(wb, wsStudents, "Ogrenci_Cevaplari");

  const wsKey = XLSX.utils.json_to_sheet(keyListRows);
  XLSX.utils.book_append_sheet(wb, wsKey, "Cevap_Anahtari");

  XLSX.writeFile(wb, `${type}_ornek_sablon_cevap_anahtarli.xlsx`);
}

async function handleExcelUpload() {
  hideAlert($("resultMsg"));
  if (state.currentProfile?.role !== "super") return;
  if (typeof XLSX === "undefined") {
    showAlert($("resultMsg"), "Excel kütüphanesi yüklenemedi.");
    return;
  }
  const examId = $("resultUploadExamSelect")?.value;
  const file = $("excelFileInput")?.files?.[0];
  if (!examId) {
    showAlert($("resultMsg"), "Lütfen önce bir sınav seçin.");
    return;
  }
  if (!file) {
    showAlert($("resultMsg"), "Lütfen Excel dosyasını seçin.");
    return;
  }

  const exam = state.exams.find((x) => String(x.id) === String(examId));
  const type = getExamType(exam);
  const targetTable = getResultsTableName(type);
  const subjects = getSubjectsForType(type);

  $("btnUploadResults").disabled = true;
  try {
    const buf = await file.arrayBuffer();
    const wb = XLSX.read(buf, { type: "array" });
    const sheetNames = wb.SheetNames || [];
    if (!sheetNames.length) {
      showAlert($("resultMsg"), "Excel dosyasında sayfa bulunamadı.");
      return;
    }

    const isAnswerKeySheetName = (name) => {
      const n = normalizeSlug(name);
      if (n.includes("ogrenci") || n.includes("student")) return false;
      return n.includes("anahtar") || n.includes("answerkey") || n === "key" || n.includes("cevap_anahtari");
    };

    const keySheetName = sheetNames.find((n) => isAnswerKeySheetName(n));
    const studentSheetName =
      sheetNames.find((n) => normalizeSlug(n).includes("ogrenci") || normalizeSlug(n).includes("student")) ||
      sheetNames.find((n) => n !== keySheetName) ||
      sheetNames[0];
    const rawRows = XLSX.utils.sheet_to_json(wb.Sheets[studentSheetName], { defval: "" });
    if (!rawRows.length) {
      showAlert($("resultMsg"), `Öğrenci cevapları sayfası boş ("${studentSheetName}").`);
      return;
    }

    let answerKeyMap = { A: null, B: null };
    let answerKeySource = "";
    let parsedAnswerKeyRows = [];
    let answerKeySaveNote = "";

    if (keySheetName) {
      const keyRows = XLSX.utils.sheet_to_json(wb.Sheets[keySheetName], { defval: "" });
      if (keyRows.length) {
        const firstKeyRow = keyRows[0];
        const firstKeys = Object.keys(firstKeyRow);
        const hasHorizontalOpts = firstKeys.filter((k) => /^[A-E]$/i.test(String(firstKeyRow[k] ?? "").trim())).length >= 5;
        if (hasHorizontalOpts) {
          answerKeyMap.A = firstKeyRow;
          answerKeySource = `"${keySheetName}" sayfası (yatay)`;
        } else {
          const mapA = {};
          const mapB = {};
          const matchRefs = {};
          keyRows.forEach((kr, idx) => {
            const colName = String(getField(kr, ["Sütun Adı", "Sutun Adi", "Soru Adı", "Soru"]) || "").trim();
            const qNumRaw = String(getField(kr, ["Soru No", "Soru Numarası", "No"]) || idx + 1).trim();
            const qNum = parseInt(qNumRaw, 10) || (idx + 1);
            const dersVal = String(getField(kr, ["Ders", "Ders Adı", "Branş", "Brans"]) || "").trim();
            const ansA = String(getField(kr, ["Doğru Cevap (A)", "Dogru Cevap (A)", "Cevap A", "A", "Doğru Cevap", "Cevap"]) || "").trim().toUpperCase();
            const ansB = String(getField(kr, ["Doğru Cevap (B)", "Dogru Cevap (B)", "Cevap B", "B"]) || "").trim().toUpperCase();
            const matchA = String(getField(kr, ["A Grubu Karşılığı", "A Grubu Karsiligi", "A Karsiligi", "Karşılık"]) || "").trim();
            const kazanimVal = String(getField(kr, ["Kazanım", "Kazanim", "Konu / Kazanım", "Konu", "Öğrenme Çıktısı", "Ogrenme Ciktisi"]) || "").trim();
            const keyLabel = colName || `Soru ${qNum}`;
            if (/^[A-E]$/.test(ansA)) mapA[keyLabel] = ansA;
            if (/^[A-E]$/.test(ansB)) mapB[keyLabel] = ansB;
            if (matchA) matchRefs[keyLabel] = matchA;
            parsedAnswerKeyRows.push({
              q_no: qNum,
              ders: dersVal,
              col_name: keyLabel,
              ans_a: /^[A-E]$/.test(ansA) ? ansA : "",
              match_a: matchA,
              ans_b: /^[A-E]$/.test(ansB) ? ansB : "",
              kazanim: kazanimVal
            });
          });
          if (Object.keys(mapA).length) {
            answerKeyMap.A = mapA;
            answerKeyMap.B = Object.keys(mapB).length ? mapB : Object.fromEntries(
              Object.keys(mapA).map((k) => {
                const ref = matchRefs[k];
                return [k, (ref && mapA[ref]) || mapA[k]];
              })
            );
            parsedAnswerKeyRows = parsedAnswerKeyRows.map((row) => ({
              ...row,
              ans_b: row.ans_b || (row.match_a && mapA[row.match_a]) || row.ans_a || ""
            }));
            answerKeySource = `"${keySheetName}" sayfası (A+B kitapçığı)`;

            const { error: keySaveErr } = await supabase
              .from("exam_answer_keys")
              .upsert(
                { exam_id: String(examId), rows_json: parsedAnswerKeyRows, updated_at: new Date().toISOString() },
                { onConflict: "exam_id" }
              );
            if (keySaveErr) {
              answerKeySaveNote = ` · Cevap anahtarı kayıt hatası: ${keySaveErr.message}`;
            } else {
              const kazanimCount = parsedAnswerKeyRows.filter((x) => x.kazanim).length;
              answerKeySaveNote = ` · Cevap anahtarı (${parsedAnswerKeyRows.length} soru, ${kazanimCount} kazanım) Supabase'e işlendi`;
              if (String($("answerKeyExamSelect")?.value || "") === String(examId)) {
                state.currentAnswerKeyRows = parsedAnswerKeyRows;
                callbacks.onAnswerKeyUpdated?.();
              }
            }
          }
        }
      }
    }

    const isAnswerKeyRow = (r) => {
      const joined = Object.values(r).slice(0, 6).map((v) => normalizeSlug(v)).join(" ");
      return joined.includes("cevapanahtari") || joined.includes("anahtar") || joined.includes("answerkey");
    };

    const studentRows = [];
    rawRows.forEach((r) => {
      if (isAnswerKeyRow(r)) {
        const bk = String(getField(r, ["Kitapçık", "Kitapcik", "Grup"]) || "A").trim().toUpperCase();
        if (bk.startsWith("B") && !answerKeyMap.B) answerKeyMap.B = r;
        else if (!answerKeyMap.A) answerKeyMap.A = r;
        if (!answerKeySource) answerKeySource = "Aynı sayfadaki Cevap Anahtarı satırı";
      } else {
        studentRows.push(r);
      }
    });

    if (!answerKeyMap.A && !answerKeyMap.B) {
      const savedRows = await callbacks.loadAnswerKeyForExamId?.(examId);
      if (Array.isArray(savedRows) && savedRows.length) {
        const mapA = {};
        const mapB = {};
        savedRows.forEach((sr) => {
          const col = String(sr.col_name || "").trim();
          if (!col) return;
          if (/^[A-E]$/.test(String(sr.ans_a || "").toUpperCase())) mapA[col] = String(sr.ans_a).toUpperCase();
          const ref = String(sr.match_a || "").trim();
          const ansB = /^[A-E]$/.test(String(sr.ans_b || "").toUpperCase())
            ? String(sr.ans_b).toUpperCase()
            : (ref && mapA[ref]) || mapA[col];
          if (ansB) mapB[col] = ansB;
        });
        if (Object.keys(mapA).length) {
          answerKeyMap.A = mapA;
          answerKeyMap.B = mapB;
          answerKeySource = "Kayıtlı Cevap Anahtarı sekmesi";
        }
      }
    }

    const answerKeyRow = answerKeyMap.A || answerKeyMap.B;
    const cleanAns = (v) => String(v ?? "").trim().toUpperCase();
    const isValidOpt = (ch) => /^[A-E]$/.test(ch);
    const sampleHeaders = Object.keys(rawRows[0] || {});

    const findSubjectForHeader = (h) => {
      const hn = normalizeSlug(h);
      for (const s of subjects) {
        const bases = [s.label, s.key, ...(s.aliases || [])].map((b) => normalizeSlug(b));
        if (bases.some((b) => b && hn.includes(b))) return s;
      }
      return null;
    };

    const qCols = sampleHeaders.filter((h) => {
      const hn = normalizeSlug(h);
      const hasNum = /\d+/.test(hn);
      const isMeta = ["kurum", "okul", "ogrenci", "no", "numara", "sinif", "sube", "il", "ilce", "puan", "net", "dogru", "yanlis", "bos", "ad", "soyad", "kitapcik"].some((m) => hn === m);
      if (isMeta || !hasNum) return false;
      const kVal = answerKeyRow ? cleanAns(answerKeyRow[h]) : "";
      if (answerKeyRow && isValidOpt(kVal)) return true;
      const firstStuVal = studentRows[0] ? cleanAns(studentRows[0][h]) : "";
      return isValidOpt(firstStuVal) || firstStuVal === "";
    });

    const useQuestionGrading = Boolean(answerKeyRow && qCols.length >= 10);

    const skippedRows = [];
    const duplicateRows = [];
    const seenKeys = new Map();
    const dedupedPayload = [];

    const uniqueKurumCodes = [...new Set(
      studentRows
        .map((r) => String(getField(r, ["Kurum Kodu", "kurum_kodu", "kurum", "okul_kodu", "kodu"]) || "").trim())
        .filter(Boolean)
    )];

    const schoolMap = new Map();
    if (uniqueKurumCodes.length) {
      const [profRes, instRes] = await Promise.all([
        supabase.from("profiles").select("kurum_kodu, il, ilce, full_name").eq("role", "okul").in("kurum_kodu", uniqueKurumCodes),
        supabase.from("institutions").select("kurum_kodu, il, ilce, okul_adi").in("kurum_kodu", uniqueKurumCodes)
      ]);

      if (Array.isArray(instRes.data)) {
        instRes.data.forEach((inst) => {
          schoolMap.set(String(inst.kurum_kodu), { il: inst.il || "", ilce: inst.ilce || "", okul_adi: inst.okul_adi || "" });
        });
      }
      if (Array.isArray(profRes.data)) {
        profRes.data.forEach((p) => {
          const prev = schoolMap.get(String(p.kurum_kodu)) || {};
          schoolMap.set(String(p.kurum_kodu), {
            il: p.il || prev.il || "",
            ilce: p.ilce || prev.ilce || "",
            okul_adi: p.full_name || prev.okul_adi || ""
          });
        });
      }
    }

    const studentUsernames = [...new Set(
      studentRows
        .map((r) => {
          const k = normalizeSlug(getField(r, ["Kurum Kodu", "kurum_kodu", "kurum", "okul_kodu", "kodu"]));
          const o = normalizeSlug(getField(r, ["Öğrenci No", "ogrenci_no", "okul_no", "ogr_no", "no", "numara"]));
          return k && o ? `${k}_${o}` : "";
        })
        .filter(Boolean)
    )];

    const studentProfileMap = new Map();
    if (studentUsernames.length) {
      let { data: stuRows, error: stuErr } = await supabase
        .from("profiles")
        .select("username, kurum_kodu, ogrenci_no, full_name, il, ilce, sinif, sube")
        .eq("role", "ogrenci")
        .in("username", studentUsernames);

      if (stuErr && /column "(sinif|sube)"|Could not find the '(sinif|sube)' column/i.test(stuErr.message || "")) {
        const fallbackStu = await supabase
          .from("profiles")
          .select("username, kurum_kodu, ogrenci_no, full_name, il, ilce")
          .eq("role", "ogrenci")
          .in("username", studentUsernames);
        stuRows = fallbackStu.data;
      }

      if (Array.isArray(stuRows)) {
        stuRows.forEach((sp) => {
          const key = `${normalizeSlug(sp.kurum_kodu)}__${normalizeSlug(sp.ogrenci_no)}`;
          studentProfileMap.set(key, sp);
          if (sp.username) studentProfileMap.set(String(sp.username).toLowerCase(), sp);
        });
      }
    }

    let matchedProfileCount = 0;

    studentRows.forEach((r, idx) => {
      const excelRowNo = idx + 2;
      const kurumKodu = String(getField(r, ["Kurum Kodu", "kurum_kodu", "kurum", "okul_kodu", "kodu"]) || "").trim();
      const ogrenciNo = String(getField(r, ["Öğrenci No", "ogrenci_no", "okul_no", "ogr_no", "no", "numara"]) || "").trim();
      if (!kurumKodu || !ogrenciNo) {
        skippedRows.push(excelRowNo);
        return;
      }

      const uniqueKey = `${kurumKodu}__${ogrenciNo}`;
      if (seenKeys.has(uniqueKey)) duplicateRows.push(excelRowNo);

      const profileKey = `${normalizeSlug(kurumKodu)}__${normalizeSlug(ogrenciNo)}`;
      const matchedProfile =
        studentProfileMap.get(profileKey) ||
        studentProfileMap.get(`${normalizeSlug(kurumKodu)}_${normalizeSlug(ogrenciNo)}`) ||
        null;
      if (matchedProfile) matchedProfileCount++;

      const bookKey = String(getField(r, ["Kitapçık", "Kitapcik", "Grup"]) || "A").trim().toUpperCase();
      const activeKey = bookKey.startsWith("B") ? (answerKeyMap.B || answerKeyMap.A) : (answerKeyMap.A || answerKeyMap.B);

      const detail = {};
      let totD = 0;
      let totY = 0;
      let totBos = 0;

      if (useQuestionGrading && activeKey) {
        const groupCounts = {};
        subjects.forEach((s) => {
          detail[s.label] = { d: 0, y: 0, b: 0, net: 0, max: s.max, group: s.group, sorular: [] };
          groupCounts[s.label] = 0;
        });

        qCols.forEach((colName) => {
          const stuAns = cleanAns(r[colName]);
          const keyAns = cleanAns(activeKey[colName]);
          const sub = findSubjectForHeader(colName) || subjects[0];
          const entry = detail[sub.label];
          const qIndex = ++groupCounts[sub.label];
          entry.max = Math.max(entry.max, qIndex);

          const blank = !isValidOpt(stuAns);
          const correct = !blank && isValidOpt(keyAns) && stuAns === keyAns;

          if (blank) {
            entry.b += 1;
            totBos += 1;
          } else if (correct) {
            entry.d += 1;
            totD += 1;
          } else {
            entry.y += 1;
            totY += 1;
          }

          entry.sorular.push({
            no: qIndex,
            answer: blank ? "" : stuAns,
            key: keyAns,
            correct,
            blank,
            cancelled: false
          });
        });

        Object.keys(detail).forEach((label) => {
          const e = detail[label];
          e.net = Number((e.d - e.y / 4).toFixed(2));
        });
      } else {
        subjects.forEach((s) => {
          const d = toNum(getField(r, buildSubjectKeys(s, ["D", "Dogru", "Doğru", "DOĞRU", "DOGRU"])));
          const y = toNum(getField(r, buildSubjectKeys(s, ["Y", "Yanlis", "Yanlış", "YANLIŞ", "YANLIS"])));
          const bRaw = getField(r, buildSubjectKeys(s, ["B", "Bos", "Boş", "BOŞ", "BOS"]));
          const b = bRaw !== "" ? toNum(bRaw) : Math.max(0, s.max - d - y);
          const nRaw = getField(r, buildSubjectKeys(s, ["N", "Net", "NET"]));
          const n = nRaw !== "" ? toNum(nRaw) : Number((d - y / 4).toFixed(2));
          detail[s.label] = { d, y, b, net: n, max: s.max, group: s.group };
          totD += d;
          totY += y;
          totBos += b;
        });
      }

      const totalNetRaw = useQuestionGrading ? "" : getField(r, ["Toplam Net", "toplam_net", "Net", "net", "Genel Net", "TYT Net", "AYT Net"]);
      const totalNet = totalNetRaw !== "" ? toNum(totalNetRaw) : Number((totD - totY / 4).toFixed(2));
      const rawPuan = toNum(getField(r, ["Puan", "puan", "TYT Puan", "TYT Puanı", "AYT Puan", "AYT Puanı", "Skor", "Toplam Puan", "Genel Puan"]));
      const puan = type === "TYT" ? calculateTytScore(detail, totalNet) : rawPuan;

      const schoolInfo = schoolMap.get(String(kurumKodu)) || {};
      const ilVal = matchedProfile?.il || schoolInfo.il || String(getField(r, ["İl", "il", "İl Adı", "il_adi", "Sehir", "Şehir", "İli"]) || "Rize").trim();
      const ilceVal = matchedProfile?.ilce || schoolInfo.ilce || String(getField(r, ["İlçe", "ilce", "İlçe Adı", "ilce_adi", "Ilce Adi", "İlçesi", "ilcesi", "İLÇE"]) || "").trim() || null;
      const okulAdiVal = schoolInfo.okul_adi || String(getField(r, ["Okul Adı", "okul_adi", "Kurum Adı", "kurum_adi", "Okul", "Kurum"]) || "").trim() || null;

      const excelSinifPart = String(getField(r, ["Sınıf", "sinif", "Sınıfı", "sinifi", "Sınıf/Şube", "Sinif/Sube"]) || "").trim();
      const excelSubePart = String(getField(r, ["Şube", "sube", "Şubesi", "subesi"]) || "").trim();
      const parsedProfileClass = matchedProfile ? parseSinifSube(matchedProfile.sinif, matchedProfile.sube) : { sinif: null, sube: null };
      const parsedExcelClass = parseSinifSube(excelSinifPart, excelSubePart);

      const sinifPart = parsedProfileClass.sinif || parsedExcelClass.sinif || "";
      const subePart = parsedProfileClass.sube || parsedExcelClass.sube || "";
      let sinifCombined = sinifPart;
      if (sinifPart && subePart && !sinifPart.toUpperCase().includes(subePart.toUpperCase())) {
        sinifCombined = `${sinifPart}/${subePart}`;
      } else if (!sinifPart && subePart) {
        sinifCombined = subePart;
      }

      const excelAdSoyad = String(getField(r, ["Ad Soyad", "ad_soyad", "Öğrenci Adı", "Öğrenci", "Adi Soyadi", "Adı Soyadı", "Ad"]) || "").trim();
      const adSoyadVal = (matchedProfile?.full_name || "").trim() || excelAdSoyad || ogrenciNo;

      const record = {
        exam_id: String(examId),
        academic_year_id: exam?.academic_year_id ? String(exam.academic_year_id) : null,
        sinav_turu: type,
        il: ilVal,
        ilce: ilceVal,
        kurum_kodu: kurumKodu,
        okul_adi: okulAdiVal,
        ogrenci_no: ogrenciNo,
        ad_soyad: adSoyadVal,
        sinif: sinifCombined || null,
        kitapcik: bookKey || "A",
        ders_detay: detail,
        toplam_dogru: totD,
        toplam_yanlis: totY,
        toplam_bos: totBos,
        toplam_net: totalNet,
        puan
      };

      if (seenKeys.has(uniqueKey)) {
        dedupedPayload[seenKeys.get(uniqueKey)] = record;
      } else {
        seenKeys.set(uniqueKey, dedupedPayload.length);
        dedupedPayload.push(record);
      }
    });

    const payload = dedupedPayload;
    if (!payload.length) {
      const detectedCols = Object.keys(rawRows[0] || {}).slice(0, 8).join(", ");
      showAlert($("resultMsg"), `Geçerli öğrenci satırı bulunamadı. Okunan sayfa: "${studentSheetName}", ilk sütunlar: [${detectedCols}]`);
      return;
    }

    const modeInfo = useQuestionGrading
      ? `Soru soru değerlendirildi (${qCols.length} soru · ${answerKeySource || "Cevap Anahtarı"})`
      : "Özet D/Y sütunlarından okundu";
    const warnNotes = [modeInfo];
    if (matchedProfileCount > 0) warnNotes.push(`${matchedProfileCount} öğrenci bilgisi profillerden çekildi`);
    if (skippedRows.length) warnNotes.push(`Atlanan satır: ${skippedRows.join(", ")}`);
    if (duplicateRows.length) warnNotes.push(`Mükerrer satır: ${duplicateRows.join(", ")}`);
    const warnSuffix = ` · ${warnNotes.join(" · ")}`;

    const { error } = await supabase.from(targetTable).upsert(payload, { onConflict: "exam_id,kurum_kodu,ogrenci_no" });

    if (error) {
      let currentPayload = payload;
      let lastError = error;
      for (let attempt = 0; attempt < 10; attempt++) {
        const match = String(lastError?.message || "").match(new RegExp(`Could not find the '([^']+)' column of '${targetTable}'`, "i"));
        if (!match) break;
        const missingCol = match[1];
        currentPayload = currentPayload.map((item) => {
          const copy = { ...item };
          delete copy[missingCol];
          return copy;
        });
        const retry = await supabase.from(targetTable).upsert(currentPayload, { onConflict: "exam_id,kurum_kodu,ogrenci_no" });
        lastError = retry.error;
        if (!lastError) break;
      }
      if (lastError) {
        showAlert($("resultMsg"), `Supabase kayıt hatası (${targetTable}): ` + lastError.message);
        return;
      }
    }

    $("excelFileInput").value = "";
    const autoRes = await ensureStudentProfilesExist(dedupedPayload);
    const autoUserNote = autoRes.created > 0
      ? ` · ${autoRes.created} yeni öğrenci hesabı oluşturuldu (şifre: 123456)`
      : (autoRes.error ? ` · Öğrenci hesabı oluşturma hatası: ${autoRes.error}` : "");
    showAlert(
      $("resultMsg"),
      `${payload.length} öğrenci sonucu ${targetTable} tablosuna yüklendi${warnSuffix}${answerKeySaveNote}${autoUserNote}.`,
      !autoRes.error
    );
    if (autoRes.created > 0) await callbacks.onProfilesCreated?.();
    if ($("resultFilterExamSelect")) $("resultFilterExamSelect").value = String(examId);
    await loadResults();
  } catch (err) {
    showAlert($("resultMsg"), "Excel okuma hatası: " + (err?.message || err));
  } finally {
    $("btnUploadResults").disabled = false;
  }
}

export async function loadResults() {
  if (!state.currentProfile) return;

  const filterExam = $("resultFilterExamSelect")?.value;
  const selectedExam = filterExam && filterExam !== "all"
    ? state.exams.find((x) => String(x.id) === String(filterExam))
    : null;

  const tablesToQuery = selectedExam
    ? [getResultsTableName(getExamType(selectedExam))]
    : ["tyt_results", "ayt_results"];

  const { data: combined, errors } = await fetchScopedResults({
    tables: tablesToQuery,
    examFilter: filterExam,
    profile: state.currentProfile
  });

  if (errors.length) {
    showAlert($("resultMsg"), "Supabase okuma hatası: " + errors.join(" | "));
  }
  state.examResults = combined.sort((a, b) => toNum(b.puan ?? b.toplam_net) - toNum(a.puan ?? a.toplam_net));
  renderResults();
}

export function renderResults() {
  const n = state.examResults.length;
  const sumD = state.examResults.reduce((acc, r) => acc + toNum(r.toplam_dogru), 0);
  const sumY = state.examResults.reduce((acc, r) => acc + toNum(r.toplam_yanlis), 0);
  const sumNet = state.examResults.reduce((acc, r) => acc + toNum(r.toplam_net), 0);
  const sumP = state.examResults.reduce((acc, r) => acc + toNum(r.puan ?? r.toplam_net), 0);

  if ($("statCount")) $("statCount").textContent = String(n);
  if ($("statAvgDogru")) $("statAvgDogru").textContent = n ? (sumD / n).toFixed(2) : "0.00";
  if ($("statAvgYanlis")) $("statAvgYanlis").textContent = n ? (sumY / n).toFixed(2) : "0.00";
  if ($("statAvgNet")) $("statAvgNet").textContent = n ? (sumNet / n).toFixed(2) : "0.00";
  if ($("statAvgPuan")) $("statAvgPuan").textContent = n ? (sumP / n).toFixed(2) : "0.00";

  const tbody = $("resultsBody");
  if (!tbody) return;

  if (!n) {
    tbody.innerHTML = `<tr><td colspan="9" class="py-6 px-3.5 text-center text-xs" style="color: var(--muted);">Sonuç kaydı bulunamadı.</td></tr>`;
    return;
  }

  tbody.innerHTML = state.examResults.map((r, i) => {
    const puanVal = getResultScore(r);
    return `
      <tr class="hover:bg-sky-500/5 transition">
        <td class="py-2 px-3.5 font-mono font-bold">${i + 1}</td>
        <td class="py-2 px-3.5">
          <div class="font-medium">${escapeHtml(r.ad_soyad || "-")}</div>
          <div class="text-[11px] font-mono" style="color: var(--muted);">No: ${escapeHtml(r.ogrenci_no || "-")}</div>
        </td>
        <td class="py-2 px-3.5">
          <div>${escapeHtml(r.okul_adi || "-")}</div>
          <div class="text-[11px] font-mono" style="color: var(--muted);">Kod: ${escapeHtml(r.kurum_kodu || "-")}</div>
        </td>
        <td class="py-2 px-3.5 text-xs">${escapeHtml([r.il, r.ilce].filter(Boolean).join(" / ") || "-")}</td>
        <td class="py-2 px-3.5 font-mono text-xs">${escapeHtml(r.sinif || "-")}</td>
        <td class="py-2 px-3.5 font-mono text-xs">${toNum(r.toplam_dogru)}</td>
        <td class="py-2 px-3.5 font-mono text-xs">${toNum(r.toplam_yanlis)}</td>
        <td class="py-2 px-3.5 font-mono font-semibold text-sky-400">${toNum(r.toplam_net).toFixed(2)}</td>
        <td class="py-2 px-3.5 font-mono font-semibold">${puanVal.toFixed(2)}</td>
      </tr>
    `;
  }).join("");
}

export function initResults(opts = {}) {
  callbacks = opts;

  $("btnDownloadTemplate")?.addEventListener("click", downloadTemplate);
  $("btnUploadResults")?.addEventListener("click", handleExcelUpload);
  $("resultFilterExamSelect")?.addEventListener("change", loadResults);
  $("btnRefreshResults")?.addEventListener("click", loadResults);

  $("btnDeleteExamResults")?.addEventListener("click", async () => {
    if (state.currentProfile?.role !== "super") return;
    hideAlert($("resultMsg"));
    const examId = $("resultFilterExamSelect")?.value;
    if (!examId || examId === "all") {
      showAlert($("resultMsg"), "Silmek için önce belirli bir sınav seçin.");
      return;
    }
    const exam = state.exams.find((x) => String(x.id) === String(examId));
    const targetTable = getResultsTableName(getExamType(exam));
    const { error } = await supabase.from(targetTable).delete().eq("exam_id", examId);
    if (error) {
      showAlert($("resultMsg"), `Supabase silme hatası (${targetTable}): ` + error.message);
      return;
    }
    showAlert($("resultMsg"), `Seçili sınavın sonuçları ${targetTable} tablosundan silindi.`, true);
    await loadResults();
  });
}
