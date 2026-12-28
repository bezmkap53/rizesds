import { examMatchesYear, getResultsTableName, state } from "../core/state.js";
import { customConfirm, hideAlert, showAlert } from "../core/ui.js";
import {
  $,
  escapeHtml,
  getExamType,
  getResultScore,
  getRowClassParts,
  getSchoolFilterKey,
  getSubjectOrder,
  shortSubjectHeader,
  toNum
} from "../core/utils.js";
import { fetchScopedResults } from "../services/supabaseClient.js";
import { printAnalysisReport, printStudentReportCard } from "./print.js";

export function syncAnalysisDropdowns() {
  const yearSel = $("analysisYearFilter");
  const examSel = $("analysisExamFilter");
  if (yearSel) {
    const prevYr = yearSel.value || "all";
    yearSel.innerHTML =
      `<option value="all">Tüm Yıllar</option>` +
      state.academicYears.map((y) => `<option value="${escapeHtml(y.id)}">${escapeHtml(y.name)}${y.is_active ? " (Aktif)" : ""}</option>`).join("");
    yearSel.value = prevYr === "all" || state.academicYears.some((y) => String(y.id) === String(prevYr)) ? prevYr : "all";
  }

  const selectedYrId = yearSel?.value || "all";
  const filteredExams = selectedYrId === "all"
    ? state.exams
    : state.exams.filter((ex) => examMatchesYear(ex, selectedYrId));

  if (examSel) {
    const prevEx = examSel.value || "all";
    examSel.innerHTML =
      `<option value="all">Tüm Sınavlar</option>` +
      filteredExams.map((ex) => {
        const eName = ex.sinav_adi || ex.name || "-";
        const eType = ex.tur || ex.sinav_turu || ex.exam_type || "";
        return `<option value="${escapeHtml(ex.id)}">${escapeHtml(eName)}${eType ? ` (${escapeHtml(eType)})` : ""}</option>`;
      }).join("");
    examSel.value = prevEx === "all" || filteredExams.some((ex) => String(ex.id) === String(prevEx)) ? prevEx : "all";
  }

  syncLocationFilterDropdowns();
}

export function syncLocationFilterDropdowns() {
  const citySel = $("analysisCityFilter");
  const distSel = $("analysisDistrictFilter");
  const schoolSel = $("analysisSchoolFilter");
  const classSel = $("analysisClassFilter");
  const sectionSel = $("analysisSectionFilter");
  if (!citySel || !distSel || !schoolSel) return;

  const cities = [...new Set(state.analysisRawRows.map((r) => String(r.il || "").trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, "tr"));
  const prevCity = citySel.value || "all";
  citySel.innerHTML = `<option value="all">Tüm İller</option>` + cities.map((c) => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join("");
  if (state.currentProfile?.role === "il" && state.currentProfile.il && cities.includes(state.currentProfile.il)) {
    citySel.value = state.currentProfile.il;
    citySel.disabled = true;
  } else {
    citySel.disabled = false;
    citySel.value = prevCity === "all" || cities.includes(prevCity) ? prevCity : "all";
  }

  const activeCity = citySel.value;
  const distRows = activeCity === "all"
    ? state.analysisRawRows
    : state.analysisRawRows.filter((r) => String(r.il || "").trim() === activeCity);
  const districts = [...new Set(distRows.map((r) => String(r.ilce || "").trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, "tr"));
  const prevDist = distSel.value || "all";
  distSel.innerHTML = `<option value="all">Tüm İlçeler</option>` + districts.map((d) => `<option value="${escapeHtml(d)}">${escapeHtml(d)}</option>`).join("");
  if (state.currentProfile?.role === "ilce" && state.currentProfile.ilce && districts.includes(state.currentProfile.ilce)) {
    distSel.value = state.currentProfile.ilce;
    distSel.disabled = true;
  } else {
    distSel.disabled = false;
    distSel.value = prevDist === "all" || districts.includes(prevDist) ? prevDist : "all";
  }

  const activeDist = distSel.value;
  const schoolRows = distRows.filter((r) => activeDist === "all" || String(r.ilce || "").trim() === activeDist);
  const schoolMap = new Map();
  schoolRows.forEach((r) => {
    const key = getSchoolFilterKey(r);
    const label = String(r.okul_adi || r.kurum_kodu || "-").trim();
    if (!schoolMap.has(key)) schoolMap.set(key, label);
  });
  const schools = [...schoolMap.entries()].sort((a, b) => a[1].localeCompare(b[1], "tr"));
  const prevSchool = schoolSel.value || "all";
  schoolSel.innerHTML = `<option value="all">Tüm Okullar</option>` + schools.map(([k, lbl]) => `<option value="${escapeHtml(k)}">${escapeHtml(lbl)}</option>`).join("");
  if (state.currentProfile?.role === "okul" && state.currentProfile.kurum_kodu) {
    const matched = schools.find(([k]) => k.startsWith(`${String(state.currentProfile.kurum_kodu).trim()}__`));
    if (matched) {
      schoolSel.value = matched[0];
      schoolSel.disabled = true;
    } else {
      schoolSel.disabled = false;
      schoolSel.value = prevSchool === "all" || schoolMap.has(prevSchool) ? prevSchool : "all";
    }
  } else {
    schoolSel.disabled = false;
    schoolSel.value = prevSchool === "all" || schoolMap.has(prevSchool) ? prevSchool : "all";
  }

  const activeSchool = schoolSel.value;
  const classRows = schoolRows.filter((r) => activeSchool === "all" || getSchoolFilterKey(r) === activeSchool);
  if (classSel) {
    const classes = [...new Set(
      classRows.map((r) => String(getRowClassParts(r).sinif || "").trim()).filter(Boolean)
    )].sort((a, b) => (Number(a) || 999) - (Number(b) || 999) || a.localeCompare(b, "tr"));
    const prevClass = classSel.value || "all";
    classSel.innerHTML = `<option value="all">Tüm Sınıflar</option>` + classes.map((c) => `<option value="${escapeHtml(c)}">${escapeHtml(c)}. Sınıf</option>`).join("");
    classSel.value = prevClass === "all" || classes.includes(prevClass) ? prevClass : "all";
  }

  const activeClass = classSel?.value || "all";
  if (sectionSel) {
    const sectionRows = classRows.filter((r) => activeClass === "all" || String(getRowClassParts(r).sinif || "").trim() === activeClass);
    const sections = [...new Set(
      sectionRows.map((r) => String(getRowClassParts(r).sube || "").trim().toUpperCase()).filter(Boolean)
    )].sort((a, b) => a.localeCompare(b, "tr"));
    const prevSection = sectionSel.value || "all";
    sectionSel.innerHTML = `<option value="all">Tüm Şubeler</option>` + sections.map((s) => `<option value="${escapeHtml(s)}">${escapeHtml(s)} Şubesi</option>`).join("");
    sectionSel.value = prevSection === "all" || sections.includes(prevSection) ? prevSection : "all";
  }
}

export function applyAnalysisFilters() {
  const cityVal = $("analysisCityFilter")?.value || "all";
  const distVal = $("analysisDistrictFilter")?.value || "all";
  const schoolVal = $("analysisSchoolFilter")?.value || "all";
  const classVal = $("analysisClassFilter")?.value || "all";
  const sectionVal = $("analysisSectionFilter")?.value || "all";

  state.analysisRows = state.analysisRawRows.filter((r) => {
    if (cityVal !== "all" && String(r.il || "").trim() !== cityVal) return false;
    if (distVal !== "all" && String(r.ilce || "").trim() !== distVal) return false;
    if (schoolVal !== "all" && getSchoolFilterKey(r) !== schoolVal) return false;
    const parts = getRowClassParts(r);
    if (classVal !== "all" && String(parts.sinif || "").trim() !== classVal) return false;
    if (sectionVal !== "all" && String(parts.sube || "").trim().toUpperCase() !== sectionVal) return false;
    return true;
  });
  renderAnalysis();
}

export async function loadAnalysis() {
  if (!state.currentProfile) return;
  hideAlert($("analysisMsg"));

  const examFilter = $("analysisExamFilter")?.value || "all";
  const selectedExam = examFilter !== "all"
    ? state.exams.find((x) => String(x.id) === String(examFilter))
    : null;
  const tablesToQuery = selectedExam
    ? [getResultsTableName(getExamType(selectedExam))]
    : ["tyt_results", "ayt_results"];

  const { data: combined, errors } = await fetchScopedResults({
    tables: tablesToQuery,
    examFilter,
    profile: state.currentProfile
  });

  if (errors.length) {
    showAlert($("analysisMsg"), "Supabase okuma hatası: " + errors.join(" | "));
  }

  const yearFilter = $("analysisYearFilter")?.value || "all";
  state.analysisRawRows = yearFilter === "all"
    ? combined
    : combined.filter((r) => String(r.academic_year_id || "") === String(yearFilter));

  syncLocationFilterDropdowns();
  applyAnalysisFilters();
}

export function renderAnalysis() {
  const n = state.analysisRows.length;
  const sumD = state.analysisRows.reduce((acc, r) => acc + toNum(r.toplam_dogru), 0);
  const sumNet = state.analysisRows.reduce((acc, r) => acc + toNum(r.toplam_net), 0);
  const sumPuan = state.analysisRows.reduce((acc, r) => acc + getResultScore(r), 0);

  if ($("anStatCount")) $("anStatCount").textContent = String(n);
  if ($("anStatDogru")) $("anStatDogru").textContent = n ? (sumD / n).toFixed(2) : "0.00";
  if ($("anStatNet")) $("anStatNet").textContent = n ? (sumNet / n).toFixed(2) : "0.00";
  if ($("anStatPuan")) $("anStatPuan").textContent = n ? (sumPuan / n).toFixed(2) : "0.00";

  // 1. Ders bazlı ortalamalar
  const subjectStats = new Map();
  state.analysisRows.forEach((r) => {
    const det = r.ders_detay;
    if (!det || typeof det !== "object") return;
    Object.entries(det).forEach(([ders, v]) => {
      if (!v || typeof v !== "object") return;
      if (!subjectStats.has(ders)) {
        subjectStats.set(ders, { count: 0, d: 0, y: 0, b: 0, net: 0 });
      }
      const st = subjectStats.get(ders);
      st.count += 1;
      st.d += toNum(v.d);
      st.y += toNum(v.y);
      st.b += toNum(v.b);
      st.net += v.net !== undefined && v.net !== null && v.net !== "" ? toNum(v.net) : (toNum(v.d) - toNum(v.y) / 4);
    });
  });

  const subList = [...subjectStats.entries()].sort((a, b) => getSubjectOrder(a[0]) - getSubjectOrder(b[0]));
  if ($("anSubjectCount")) $("anSubjectCount").textContent = `${subList.length} ders`;
  const subBody = $("anSubjectsBody");
  if (subBody) {
    if (!subList.length) {
      subBody.innerHTML = `<tr><td colspan="5" class="py-6 px-3.5 text-center text-xs" style="color: var(--muted);">Ders detayı bulunamadı.</td></tr>`;
    } else {
      subBody.innerHTML = subList.map(([ders, st]) => `
        <tr class="hover:bg-sky-500/5 transition">
          <td class="py-2 px-3.5 font-medium">${escapeHtml(ders)}</td>
          <td class="py-2 px-3.5 font-mono text-xs text-emerald-400">${(st.d / st.count).toFixed(2)}</td>
          <td class="py-2 px-3.5 font-mono text-xs text-rose-400">${(st.y / st.count).toFixed(2)}</td>
          <td class="py-2 px-3.5 font-mono text-xs">${(st.b / st.count).toFixed(2)}</td>
          <td class="py-2 px-3.5 font-mono font-semibold text-sky-400">${(st.net / st.count).toFixed(2)}</td>
        </tr>
      `).join("");
    }
  }

  // 2. İlçe ve Okul sıralamaları
  const subjectNames = subList.map(([ders]) => ders);
  const districtMap = new Map();
  const schoolMap = new Map();

  state.analysisRows.forEach((r) => {
    const pVal = getResultScore(r);
    const netVal = toNum(r.toplam_net);
    const ilceKey = String(r.ilce || "Belirtilmemiş").trim();
    if (!districtMap.has(ilceKey)) districtMap.set(ilceKey, { name: ilceKey, count: 0, net: 0, puan: 0, subs: {} });
    const dSt = districtMap.get(ilceKey);
    dSt.count += 1;
    dSt.net += netVal;
    dSt.puan += pVal;

    const schoolKey = `${r.kurum_kodu || ""}__${r.okul_adi || "-"}`;
    if (!schoolMap.has(schoolKey)) {
      schoolMap.set(schoolKey, { name: r.okul_adi || r.kurum_kodu || "-", ilce: ilceKey, count: 0, net: 0, puan: 0, subs: {} });
    }
    const sSt = schoolMap.get(schoolKey);
    sSt.count += 1;
    sSt.net += netVal;
    sSt.puan += pVal;

    const det = r.ders_detay;
    if (det && typeof det === "object") {
      Object.entries(det).forEach(([ders, v]) => {
        if (!v || typeof v !== "object") return;
        const sNet = v.net !== undefined && v.net !== null && v.net !== "" ? toNum(v.net) : (toNum(v.d) - toNum(v.y) / 4);
        if (!dSt.subs[ders]) dSt.subs[ders] = { sum: 0, count: 0 };
        dSt.subs[ders].sum += sNet;
        dSt.subs[ders].count += 1;
        if (!sSt.subs[ders]) sSt.subs[ders] = { sum: 0, count: 0 };
        sSt.subs[ders].sum += sNet;
        sSt.subs[ders].count += 1;
      });
    }
  });

  const subHeaderCells = subjectNames
    .map((ders) => `<th class="py-2.5 px-2.5 whitespace-nowrap text-xs">${escapeHtml(shortSubjectHeader(ders))}</th>`)
    .join("");

  const dHead = $("anDistrictHead");
  if (dHead) {
    dHead.innerHTML = `
      <tr>
        <th class="py-2.5 px-3.5">Sıra</th>
        <th class="py-2.5 px-3.5">İlçe</th>
        <th class="py-2.5 px-3.5">Katılımcı</th>
        ${subHeaderCells}
        <th class="py-2.5 px-3.5 whitespace-nowrap">Top. Net Ort.</th>
        <th class="py-2.5 px-3.5 whitespace-nowrap">Puan Ort.</th>
      </tr>`;
  }

  const dList = [...districtMap.values()].sort((a, b) => (b.puan / b.count) - (a.puan / a.count));
  if ($("anDistrictCount")) $("anDistrictCount").textContent = `${dList.length} ilçe`;
  const dBody = $("anDistrictBody");
  const dColspan = 5 + subjectNames.length;
  if (dBody) {
    dBody.innerHTML = dList.length
      ? dList.map((d, i) => `
          <tr class="hover:bg-sky-500/5 transition">
            <td class="py-2 px-3.5 font-mono font-bold">${i + 1}</td>
            <td class="py-2 px-3.5 font-medium whitespace-nowrap">${escapeHtml(d.name)}</td>
            <td class="py-2 px-3.5 font-mono text-xs">${d.count}</td>
            ${subjectNames.map((ders) => {
              const st = d.subs[ders];
              const val = st && st.count ? (st.sum / st.count).toFixed(2) : "-";
              return `<td class="py-2 px-3 font-mono text-xs">${val}</td>`;
            }).join("")}
            <td class="py-2 px-3.5 font-mono text-xs font-semibold text-sky-400">${(d.net / d.count).toFixed(2)}</td>
            <td class="py-2 px-3.5 font-mono font-semibold">${(d.puan / d.count).toFixed(2)}</td>
          </tr>`).join("")
      : `<tr><td colspan="${dColspan}" class="py-6 px-3.5 text-center text-xs" style="color: var(--muted);">Kayıt bulunamadı.</td></tr>`;
  }

  const scHead = $("anSchoolHead");
  if (scHead) {
    scHead.innerHTML = `
      <tr>
        <th class="py-2.5 px-3">Sıra</th>
        <th class="py-2.5 px-3">Okul</th>
        <th class="py-2.5 px-3">İlçe</th>
        <th class="py-2.5 px-3">Katılımcı</th>
        ${subHeaderCells}
        <th class="py-2.5 px-3 whitespace-nowrap">Top. Net Ort.</th>
        <th class="py-2.5 px-3 whitespace-nowrap">Puan Ort.</th>
      </tr>`;
  }

  const scList = [...schoolMap.values()].sort((a, b) => (b.puan / b.count) - (a.puan / a.count));
  if ($("anSchoolCount")) $("anSchoolCount").textContent = `${scList.length} okul`;
  const scBody = $("anSchoolBody");
  const scColspan = 6 + subjectNames.length;
  if (scBody) {
    scBody.innerHTML = scList.length
      ? scList.map((s, i) => `
          <tr class="hover:bg-sky-500/5 transition">
            <td class="py-2 px-3 font-mono font-bold">${i + 1}</td>
            <td class="py-2 px-3 font-medium max-w-[260px] truncate" title="${escapeHtml(s.name)}">${escapeHtml(s.name)}</td>
            <td class="py-2 px-3 text-xs whitespace-nowrap">${escapeHtml(s.ilce)}</td>
            <td class="py-2 px-3 font-mono text-xs">${s.count}</td>
            ${subjectNames.map((ders) => {
              const st = s.subs[ders];
              const val = st && st.count ? (st.sum / st.count).toFixed(2) : "-";
              return `<td class="py-2 px-2.5 font-mono text-xs">${val}</td>`;
            }).join("")}
            <td class="py-2 px-3 font-mono text-xs font-semibold text-sky-400">${(s.net / s.count).toFixed(2)}</td>
            <td class="py-2 px-3 font-mono font-semibold">${(s.puan / s.count).toFixed(2)}</td>
          </tr>`).join("")
      : `<tr><td colspan="${scColspan}" class="py-6 px-3.5 text-center text-xs" style="color: var(--muted);">Kayıt bulunamadı.</td></tr>`;
  }

  // 3. Öğrenci Sıralaması (Karne butonu ile)
  const stHead = $("anStudentHead");
  if (stHead) {
    stHead.innerHTML = `
      <tr>
        <th class="py-2.5 px-3.5">Sıra</th>
        <th class="py-2.5 px-3.5">Öğrenci</th>
        <th class="py-2.5 px-3.5">Okul</th>
        <th class="py-2.5 px-3.5">İlçe</th>
        <th class="py-2.5 px-3.5">Sınıf</th>
        ${subHeaderCells}
        <th class="py-2.5 px-3.5 whitespace-nowrap">Top. Net</th>
        <th class="py-2.5 px-3.5 whitespace-nowrap">Puan</th>
        <th class="py-2.5 px-3.5 text-right whitespace-nowrap">Karne</th>
      </tr>`;
  }

  const stList = [...state.analysisRows]
    .map((r) => ({ ...r, _pVal: getResultScore(r) }))
    .sort((a, b) => b._pVal - a._pVal);

  if ($("anStudentCount")) $("anStudentCount").textContent = `${stList.length} öğrenci`;
  const stBody = $("anStudentBody");
  const stColspan = 8 + subjectNames.length;
  if (stBody) {
    if (stList.length) {
      stBody.innerHTML = stList.map((st, i) => `
          <tr class="hover:bg-sky-500/5 transition">
            <td class="py-2 px-3.5 font-mono font-bold">${i + 1}</td>
            <td class="py-2 px-3.5 whitespace-nowrap">
              <div class="font-medium">${escapeHtml(st.ad_soyad || "-")}</div>
              <div class="text-[11px] font-mono" style="color: var(--muted);">No: ${escapeHtml(st.ogrenci_no || "-")}</div>
            </td>
            <td class="py-2 px-3.5 text-xs whitespace-nowrap">${escapeHtml(st.okul_adi || st.kurum_kodu || "-")}</td>
            <td class="py-2 px-3.5 text-xs whitespace-nowrap">${escapeHtml(st.ilce || "-")}</td>
            <td class="py-2 px-3.5 font-mono text-xs whitespace-nowrap">${escapeHtml(st.sinif || "-")}</td>
            ${subjectNames.map((ders) => {
              const v = st.ders_detay && typeof st.ders_detay === "object" ? st.ders_detay[ders] : null;
              const val = v && typeof v === "object"
                ? (v.net !== undefined && v.net !== null && v.net !== "" ? toNum(v.net) : (toNum(v.d) - toNum(v.y) / 4)).toFixed(2)
                : "-";
              return `<td class="py-2 px-3 font-mono text-xs">${val}</td>`;
            }).join("")}
            <td class="py-2 px-3.5 font-mono text-xs font-semibold text-sky-400">${toNum(st.toplam_net).toFixed(2)}</td>
            <td class="py-2 px-3.5 font-mono font-semibold">${st._pVal.toFixed(2)}</td>
            <td class="py-2 px-3.5 text-right whitespace-nowrap">
              <button type="button" data-analysis-karne-idx="${i}" class="rounded-lg border border-sky-500/40 bg-sky-500/10 px-2.5 py-1 text-xs font-semibold text-sky-400 hover:bg-sky-500/20 transition cursor-pointer">
                Karne
              </button>
            </td>
          </tr>`).join("");

      stBody.querySelectorAll("[data-analysis-karne-idx]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const idx = Number(btn.dataset.analysisKarneIdx);
          const row = stList[idx];
          if (row) printStudentReportCard([row]);
        });
      });
    } else {
      stBody.innerHTML = `<tr><td colspan="${stColspan}" class="py-6 px-3.5 text-center text-xs" style="color: var(--muted);">Kayıt bulunamadı.</td></tr>`;
    }
  }
}

export function initAnalysis() {
  $("analysisYearFilter")?.addEventListener("change", () => {
    syncAnalysisDropdowns();
    loadAnalysis();
  });
  $("analysisExamFilter")?.addEventListener("change", loadAnalysis);
  $("analysisCityFilter")?.addEventListener("change", () => {
    if ($("analysisDistrictFilter")) $("analysisDistrictFilter").value = "all";
    if ($("analysisSchoolFilter")) $("analysisSchoolFilter").value = "all";
    syncLocationFilterDropdowns();
    applyAnalysisFilters();
  });
  $("analysisDistrictFilter")?.addEventListener("change", () => {
    if ($("analysisSchoolFilter")) $("analysisSchoolFilter").value = "all";
    syncLocationFilterDropdowns();
    applyAnalysisFilters();
  });
  $("analysisSchoolFilter")?.addEventListener("change", () => {
    if ($("analysisClassFilter")) $("analysisClassFilter").value = "all";
    if ($("analysisSectionFilter")) $("analysisSectionFilter").value = "all";
    syncLocationFilterDropdowns();
    applyAnalysisFilters();
  });
  $("analysisClassFilter")?.addEventListener("change", () => {
    if ($("analysisSectionFilter")) $("analysisSectionFilter").value = "all";
    syncLocationFilterDropdowns();
    applyAnalysisFilters();
  });
  $("analysisSectionFilter")?.addEventListener("change", applyAnalysisFilters);
  $("btnRefreshAnalysis")?.addEventListener("click", loadAnalysis);

  $("btnPrintAnalysisStudentReportCard")?.addEventListener("click", async () => {
    if (!state.analysisRows.length) {
      showAlert($("analysisMsg"), "Yazdırılacak öğrenci karnesi bulunamadı.");
      return;
    }
    if (state.currentProfile?.role === "ogrenci" || state.analysisRows.length === 1) {
      printStudentReportCard(state.analysisRows);
      return;
    }
    if (!(await customConfirm(`${state.analysisRows.length} öğrenci için karne ayrı sayfalarda yazdırılsın mı?`))) {
      return;
    }
    printStudentReportCard(state.analysisRows);
  });

  $("btnPrintAnalysis")?.addEventListener("click", printAnalysisReport);
}
