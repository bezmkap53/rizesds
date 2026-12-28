import { TAB_META } from "./config/constants.js";
import { state } from "./core/state.js";
import { loadSessionProfile } from "./core/storage.js";
import { closeSidebar, initSidebar, initTheme, syncActiveYearUI } from "./core/ui.js";
import { $ } from "./core/utils.js";
import { initAcademicYears, loadAcademicYears, renderAcademicYears } from "./modules/academicYears.js";
import { initAnalysis, loadAnalysis, syncAnalysisDropdowns } from "./modules/analysis.js";
import {
  initAnswerKey,
  loadAnswerKeyForExamId,
  loadAnswerKeyForSelectedExam,
  renderAnswerKeyTable,
  syncAnswerKeyExamDropdown
} from "./modules/answerKey.js";
import { initAuth } from "./modules/auth.js";
import {
  initExams,
  loadExams,
  renderExams,
  syncExamResultDropdowns,
  syncExamYearDropdowns
} from "./modules/exams.js";
import { initResults, loadResults } from "./modules/results.js";
import { initUsers, loadProfiles, renderProfiles } from "./modules/users.js";

function switchTab(name) {
  const tabs = ["overview", "users", "years", "exams", "answer-key", "results", "analysis"];
  const canAccessUsers = state.currentProfile?.role === "super" || state.currentProfile?.role === "okul";
  const target = name === "users" && !canAccessUsers ? "overview" : name;

  document.querySelectorAll("nav button[data-tab]").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.tab === target);
  });

  tabs.forEach((t) => {
    const el = $(`tab-${t}`);
    if (el) el.classList.toggle("hidden", t !== target);
  });

  const meta = TAB_META[target] || TAB_META.overview;
  if ($("pageTitle")) $("pageTitle").textContent = meta.title;
  if ($("pageSubtitle")) $("pageSubtitle").textContent = meta.subtitle;

  if (target === "users") {
    renderProfiles();
  } else if (target === "years") {
    renderAcademicYears();
  } else if (target === "exams") {
    syncExamYearDropdowns();
    renderExams();
  } else if (target === "answer-key") {
    syncAnswerKeyExamDropdown();
    loadAnswerKeyForSelectedExam();
  } else if (target === "results") {
    syncActiveYearUI();
    syncExamResultDropdowns();
    if ($("resExamCount")) $("resExamCount").textContent = String(state.exams.length);
    loadResults();
  } else if (target === "analysis") {
    syncAnalysisDropdowns();
    loadAnalysis();
  }

  closeSidebar();
}

async function enterApp() {
  $("authScreen")?.classList.add("hidden");
  $("appScreen")?.classList.remove("hidden");

  const profile = state.currentProfile;
  const isSuper = profile?.role === "super";
  const isOkul = profile?.role === "okul";

  if ($("sidebarUserName")) $("sidebarUserName").textContent = profile.full_name || profile.username;
  if ($("sidebarUserMeta")) $("sidebarUserMeta").textContent = profile.username;
  if ($("sidebarRoleBadge")) $("sidebarRoleBadge").textContent = profile.role;

  if ($("overviewRoleBadge")) $("overviewRoleBadge").textContent = profile.role;
  if ($("ovUsername")) $("ovUsername").textContent = profile.username || "-";
  if ($("ovLocation")) $("ovLocation").textContent = [profile.il, profile.ilce].filter(Boolean).join(" / ") || "-";
  if ($("ovKurum")) $("ovKurum").textContent = profile.kurum_kodu || "-";
  if ($("ovOgrenciNo")) $("ovOgrenciNo").textContent = profile.ogrenci_no || "-";
  if ($("resRoleScope")) $("resRoleScope").textContent = profile.role || "-";

  if ($("navUsersBtn")) $("navUsersBtn").classList.toggle("hidden", !(isSuper || isOkul));
  if ($("createUserCard")) $("createUserCard").classList.toggle("hidden", !isSuper);
  if ($("roleFilter")) $("roleFilter").classList.toggle("hidden", !isSuper);
  if ($("profilesCardTitle")) $("profilesCardTitle").textContent = isOkul ? "Okul Öğrencileri" : "Kullanıcı Profilleri";
  if ($("profilesCardSubtitle")) $("profilesCardSubtitle").classList.toggle("hidden", !isOkul);

  if ($("createYearCard")) $("createYearCard").classList.toggle("hidden", !isSuper);
  if ($("yearsActionHeader")) $("yearsActionHeader").classList.toggle("hidden", !isSuper);

  if ($("createExamCard")) $("createExamCard").classList.toggle("hidden", !isSuper);
  if ($("examsActionHeader")) $("examsActionHeader").classList.toggle("hidden", !isSuper);
  if ($("btnSaveAnswerKey")) {
    $("btnSaveAnswerKey").disabled = !isSuper;
    $("btnSaveAnswerKey").classList.toggle("hidden", !isSuper);
  }
  if ($("btnGenerateBFromA")) {
    $("btnGenerateBFromA").disabled = !isSuper;
    $("btnGenerateBFromA").classList.toggle("hidden", !isSuper);
  }
  if ($("btnDeleteAnswerKey")) {
    $("btnDeleteAnswerKey").disabled = !isSuper;
    $("btnDeleteAnswerKey").classList.toggle("hidden", !isSuper);
  }
  if ($("answerKeySubtitle")) {
    $("answerKeySubtitle").textContent = isSuper
      ? "Seçilen sınav için A ve B kitapçığı cevaplarını düzenleyin · public.exam_answer_keys (Supabase)"
      : "Cevap anahtarı salt okunurdur. Sadece görüntüleyebilir ve yazdırabilirsiniz.";
  }
  if ($("uploadResultsCard")) $("uploadResultsCard").classList.toggle("hidden", !isSuper);
  if ($("btnDeleteExamResults")) $("btnDeleteExamResults").classList.toggle("hidden", !isSuper);

  const tasks = [loadAcademicYears(), loadExams()];
  if (isSuper || isOkul) tasks.push(loadProfiles());
  await Promise.allSettled(tasks);

  switchTab("overview");
}

function initNavigation() {
  document.querySelectorAll("nav button[data-tab]").forEach((btn) => {
    btn.addEventListener("click", () => switchTab(btn.dataset.tab));
  });
}

async function bootstrap() {
  initTheme();
  initSidebar();
  initNavigation();

  initAuth({ onLoginSuccess: enterApp });
  initAcademicYears({
    onYearsChanged: syncExamYearDropdowns,
    onYearDeleted: loadExams
  });
  initExams({
    onExamsChanged: syncAnswerKeyExamDropdown,
    onExamCreated: loadAnswerKeyForExamId,
    onExamDeleted: async () => {
      await loadResults();
      await loadAnalysis();
    }
  });
  initAnswerKey();
  initUsers();
  initResults({
    loadAnswerKeyForExamId,
    onAnswerKeyUpdated: renderAnswerKeyTable,
    onProfilesCreated: loadProfiles
  });
  initAnalysis();

  const saved = loadSessionProfile();
  if (saved?.is_active) {
    state.currentProfile = saved;
    await enterApp();
  }
}

bootstrap();
