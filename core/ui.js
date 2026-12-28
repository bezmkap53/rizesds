import { getActiveAcademicYear } from "./state.js";
import { $ } from "./utils.js";

export function customConfirm(message) {
  return new Promise((resolve) => {
    const modal = $("confirmActionModal");
    const txt = $("confirmActionText");
    const yesBtn = $("btnConfirmActionYes");
    const noBtn = $("btnConfirmActionNo");
    if (!modal || !txt || !yesBtn || !noBtn) {
      resolve(false);
      return;
    }
    txt.textContent = message;
    modal.classList.remove("hidden");
    const cleanup = (val) => {
      modal.classList.add("hidden");
      yesBtn.removeEventListener("click", onYes);
      noBtn.removeEventListener("click", onNo);
      resolve(val);
    };
    const onYes = () => cleanup(true);
    const onNo = () => cleanup(false);
    yesBtn.addEventListener("click", onYes);
    noBtn.addEventListener("click", onNo);
  });
}

export function showAlert(el, msg, isOk = false) {
  if (!el) return;
  el.textContent = msg;
  el.classList.remove(
    "hidden",
    "border-rose-500/40", "bg-rose-500/10", "text-rose-400",
    "border-emerald-500/40", "bg-emerald-500/10", "text-emerald-400"
  );
  if (isOk) {
    el.classList.add("border-emerald-500/40", "bg-emerald-500/10", "text-emerald-400");
  } else {
    el.classList.add("border-rose-500/40", "bg-rose-500/10", "text-rose-400");
  }
}

export function hideAlert(el) {
  if (!el) return;
  el.classList.add("hidden");
  el.textContent = "";
}

export function applyTheme(theme) {
  document.documentElement.setAttribute("data-theme", theme);
  const label = theme === "dark" ? "Açık Tema" : "Koyu Tema";
  if ($("themeToggleAuth")) $("themeToggleAuth").textContent = label;
  if ($("themeToggleApp")) $("themeToggleApp").textContent = label;
}

export function initTheme() {
  applyTheme("dark");
  ["themeToggleAuth", "themeToggleApp"].forEach((id) => {
    $(id)?.addEventListener("click", () => {
      const next = document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark";
      applyTheme(next);
    });
  });
}

export function openSidebar() {
  $("sidebar")?.classList.remove("-translate-x-full");
  $("sidebarOverlay")?.classList.remove("hidden");
}

export function closeSidebar() {
  $("sidebar")?.classList.add("-translate-x-full");
  $("sidebarOverlay")?.classList.add("hidden");
}

export function initSidebar() {
  $("btnOpenSidebar")?.addEventListener("click", openSidebar);
  $("btnCloseSidebar")?.addEventListener("click", closeSidebar);
  $("sidebarOverlay")?.addEventListener("click", closeSidebar);
}

export function syncActiveYearUI() {
  const active = getActiveAcademicYear();
  const label = active ? active.name : "-";
  if ($("sidebarActiveYearBadge")) $("sidebarActiveYearBadge").textContent = label;
  if ($("ovActiveYear")) $("ovActiveYear").textContent = label;
  if ($("resActiveYear")) $("resActiveYear").textContent = label;
}

export function openPrintWindow(html, errorEl) {
  const win = window.open("", "_blank");
  if (!win) {
    showAlert(errorEl, "Yazdırma penceresi açılamadı. Tarayıcı pop-up engelleyicisini kontrol edin.");
    return false;
  }
  win.document.write(html);
  win.document.close();
  win.focus();
  setTimeout(() => win.print(), 250);
  return true;
}
