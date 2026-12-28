import { state } from "../core/state.js";
import { hideAlert, showAlert } from "../core/ui.js";
import { $, escapeHtml, formatSinifSube, generateId, normalizeSlug, parseSinifSube } from "../core/utils.js";
import { supabase } from "../services/supabaseClient.js";

export function syncNewUserForm() {
  const role = $("newRole")?.value;
  const il = normalizeSlug($("newIl")?.value);
  const ilce = normalizeSlug($("newIlce")?.value);
  const kurum = normalizeSlug($("newKurum")?.value);
  const ogrenci = normalizeSlug($("newOgrenciNo")?.value);

  if ($("newIlce")) $("newIlce").disabled = role === "il" || role === "super";
  if ($("newKurum")) $("newKurum").disabled = role === "il" || role === "ilce" || role === "super";
  if ($("newOgrenciNo")) $("newOgrenciNo").disabled = role !== "ogrenci";
  if ($("studentClassFields")) $("studentClassFields").classList.toggle("hidden", role !== "ogrenci");
  if ($("newSinif")) $("newSinif").disabled = role !== "ogrenci";
  if ($("newSube")) $("newSube").disabled = role !== "ogrenci";

  let u = "";
  if (role === "super") u = "superadmin";
  else if (role === "il") u = il;
  else if (role === "ilce") u = ilce;
  else if (role === "okul") u = kurum;
  else if (role === "ogrenci") u = kurum && ogrenci ? `${kurum}_${ogrenci}` : "";

  if ($("newUsername")) $("newUsername").value = u;
}

export async function ensureStudentProfilesExist(records) {
  if (!Array.isArray(records) || !records.length) return { created: 0, error: null };

  const candidateMap = new Map();
  records.forEach((rec) => {
    const k = normalizeSlug(rec.kurum_kodu);
    const o = normalizeSlug(rec.ogrenci_no);
    if (!k || !o) return;
    const username = `${k}_${o}`;
    const parsedClass = parseSinifSube(rec.sinif, rec.sube);
    if (!candidateMap.has(username)) {
      candidateMap.set(username, {
        role: "ogrenci",
        username,
        full_name: rec.ad_soyad || rec.ogrenci_no,
        password: "123456",
        il: rec.il || "Rize",
        ilce: rec.ilce || null,
        kurum_kodu: String(rec.kurum_kodu).trim(),
        ogrenci_no: String(rec.ogrenci_no).trim(),
        sinif: parsedClass.sinif,
        sube: parsedClass.sube,
        is_active: true
      });
    }
  });

  const usernames = [...candidateMap.keys()];
  if (!usernames.length) return { created: 0, error: null };

  const { data: existingRows, error: checkErr } = await supabase.from("profiles").select("username").in("username", usernames);
  if (checkErr) return { created: 0, error: checkErr.message };

  const existingSet = new Set((existingRows || []).map((r) => String(r.username)));
  const missingUsernames = usernames.filter((u) => !existingSet.has(u));
  if (!missingUsernames.length) return { created: 0, error: null };

  let createdCount = 0;
  const rpcFailures = [];
  for (const u of missingUsernames) {
    const rec = candidateMap.get(u);
    let { error: rpcErr } = await supabase.rpc("create_student_profile", {
      p_username: rec.username,
      p_full_name: rec.full_name,
      p_password: rec.password,
      p_il: rec.il,
      p_ilce: rec.ilce,
      p_kurum_kodu: rec.kurum_kodu,
      p_ogrenci_no: rec.ogrenci_no,
      p_sinif: rec.sinif,
      p_sube: rec.sube
    });
    if (rpcErr && /function .*create_student_profile/i.test(rpcErr.message || "")) {
      const fallbackRpc = await supabase.rpc("create_student_profile", {
        p_username: rec.username,
        p_full_name: rec.full_name,
        p_password: rec.password,
        p_il: rec.il,
        p_ilce: rec.ilce,
        p_kurum_kodu: rec.kurum_kodu,
        p_ogrenci_no: rec.ogrenci_no
      });
      rpcErr = fallbackRpc.error;
    }
    if (!rpcErr) createdCount++;
    else rpcFailures.push({ u, rec, rpcErr });
  }

  if (!rpcFailures.length) return { created: createdCount, error: null };

  const toInsert = rpcFailures.map(({ rec }) => ({
    id: generateId("stu"),
    ...rec
  }));

  const { error: insErr } = await supabase.from("profiles").insert(toInsert);
  if (insErr) {
    const isAuthFk = String(insErr.message || "").includes("profiles_id_fkey");
    if (isAuthFk) {
      return {
        created: createdCount,
        error: "profiles_id_fkey kısıtı nedeniyle tarayıcıdan doğrudan öğrenci profili eklenemedi."
      };
    }
    return { created: createdCount, error: insErr.message };
  }

  return { created: createdCount + toInsert.length, error: null };
}

export async function loadProfiles() {
  if (!state.currentProfile) return;
  const isSuper = state.currentProfile.role === "super";
  const isOkul = state.currentProfile.role === "okul";
  if (!isSuper && !isOkul) return;

  let q = supabase.from("profiles").select("*").order("created_at", { ascending: false });
  if (isOkul) q = q.eq("role", "ogrenci").eq("kurum_kodu", String(state.currentProfile.kurum_kodu || ""));

  const { data, error } = await q;
  if (error) {
    const msgBox = isSuper ? $("userFormMsg") : $("schoolActionMsg");
    showAlert(msgBox, "Supabase okuma hatası (profiles): " + error.message);
    state.allProfiles = [];
    renderProfiles();
    return;
  }

  state.allProfiles = Array.isArray(data) ? data : [];
  renderProfiles();
}

export function renderProfiles() {
  const tbody = $("profilesBody");
  if (!tbody || !state.currentProfile) return;

  const isOkul = state.currentProfile.role === "okul";
  const baseRows = isOkul
    ? state.allProfiles.filter((p) => p.role === "ogrenci" && p.kurum_kodu === state.currentProfile.kurum_kodu)
    : state.allProfiles;

  const filter = !isOkul && $("roleFilter") ? $("roleFilter").value : "all";
  const rows = filter === "all" ? baseRows : baseRows.filter((p) => p.role === filter);

  if ($("profileCount")) $("profileCount").textContent = `${rows.length} kayıt`;
  if ($("sidebarUsersCount")) $("sidebarUsersCount").textContent = String(baseRows.length);

  if (!rows.length) {
    tbody.innerHTML = `<tr><td colspan="9" class="py-6 px-3.5 text-center text-xs" style="color: var(--muted);">Kayıt bulunamadı.</td></tr>`;
    return;
  }

  tbody.innerHTML = rows.map((p) => {
    const loc = [p.il, p.ilce].filter(Boolean).join(" / ") || "-";
    const cls = p.role === "ogrenci" ? formatSinifSube(p) : "-";
    const deleteBtnHtml = isOkul
      ? ""
      : `<button type="button" data-del="${escapeHtml(p.id)}" class="rounded-lg border border-rose-500/40 bg-rose-500/10 px-2.5 py-1 text-xs font-semibold text-rose-400 hover:bg-rose-500/20 transition cursor-pointer">Sil</button>`;
    return `
      <tr class="hover:bg-sky-500/5 transition">
        <td class="py-2 px-3.5 font-medium">${escapeHtml(p.full_name || "-")}</td>
        <td class="py-2 px-3.5 font-mono text-xs">${escapeHtml(p.username || "-")}</td>
        <td class="py-2 px-3.5"><span class="rounded-full bg-sky-500/15 px-2.5 py-0.5 text-xs font-semibold text-sky-400 uppercase">${escapeHtml(p.role)}</span></td>
        <td class="py-2 px-3.5">${escapeHtml(loc)}</td>
        <td class="py-2 px-3.5 font-mono text-xs">${escapeHtml(p.kurum_kodu || "-")}</td>
        <td class="py-2 px-3.5 font-mono text-xs">${escapeHtml(p.ogrenci_no || "-")}</td>
        <td class="py-2 px-3.5 font-mono text-xs">${escapeHtml(cls)}</td>
        <td class="py-2 px-3.5"><span class="rounded-full px-2 py-0.5 text-xs ${p.is_active ? "bg-emerald-500/15 text-emerald-400" : "bg-rose-500/15 text-rose-400"}">${p.is_active ? "Aktif" : "Pasif"}</span></td>
        <td class="py-2 px-3.5 text-right whitespace-nowrap space-x-1.5">
          <button type="button" data-edit="${escapeHtml(p.id)}" class="rounded-lg border border-sky-500/40 bg-sky-500/10 px-2.5 py-1 text-xs font-semibold text-sky-400 hover:bg-sky-500/20 transition cursor-pointer">Düzenle</button>
          ${deleteBtnHtml}
        </td>
      </tr>
    `;
  }).join("");

  tbody.querySelectorAll("[data-edit]").forEach((btn) => btn.addEventListener("click", () => openEditModal(btn.dataset.edit)));
  if (!isOkul) {
    tbody.querySelectorAll("[data-del]").forEach((btn) => btn.addEventListener("click", () => openDeleteModal(btn.dataset.del)));
  }
}

export function openEditModal(id) {
  const p = state.allProfiles.find((x) => x.id === id);
  if (!p) return;
  const isOkul = state.currentProfile?.role === "okul";
  const parsedClass = parseSinifSube(p.sinif, p.sube);
  state.editingId = id;
  hideAlert($("editMsg"));
  $("editMeta").textContent = `kullanıcı: ${p.username} · id: ${p.id}`;
  $("editFullName").value = p.full_name || "";
  $("editRole").value = p.role;
  $("editIl").value = p.il || "";
  $("editIlce").value = p.ilce || "";
  $("editKurum").value = p.kurum_kodu || "";
  $("editOgrenciNo").value = p.ogrenci_no || "";
  if ($("editSinif")) $("editSinif").value = parsedClass.sinif || "";
  if ($("editSube")) $("editSube").value = parsedClass.sube || "";
  $("editIsActive").value = p.is_active ? "true" : "false";
  $("editNewPass").value = "";

  ["editRole", "editIl", "editIlce", "editKurum", "editOgrenciNo", "editIsActive"].forEach((fieldId) => {
    const el = $(fieldId);
    if (el) el.disabled = isOkul;
  });
  const isStudent = p.role === "ogrenci";
  if ($("editSinif")) $("editSinif").disabled = !isStudent;
  if ($("editSube")) $("editSube").disabled = !isStudent;

  $("editModal")?.classList.remove("hidden");
}

export function closeEditModal() {
  state.editingId = null;
  $("editModal")?.classList.add("hidden");
}

export function openDeleteModal(id) {
  if (state.currentProfile?.role !== "super") return;
  const p = state.allProfiles.find((x) => x.id === id);
  if (!p) return;
  state.deletingId = id;
  if ($("deleteMeta")) $("deleteMeta").textContent = `${p.username} (${p.role})`;
  $("deleteModal")?.classList.remove("hidden");
}

export function closeDeleteModal() {
  state.deletingId = null;
  $("deleteModal")?.classList.add("hidden");
}

export function initUsers() {
  ["newRole", "newIl", "newIlce", "newKurum", "newOgrenciNo"].forEach((id) => {
    $(id)?.addEventListener("input", syncNewUserForm);
    $(id)?.addEventListener("change", syncNewUserForm);
  });
  syncNewUserForm();

  $("createUserForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    hideAlert($("userFormMsg"));
    if (state.currentProfile?.role !== "super") return;

    const role = $("newRole").value;
    const username = $("newUsername").value.trim();
    const fullName = $("newFullName").value.trim() || username;
    const password = $("newPass").value.trim() || "123456";
    const il = $("newIl").value.trim() || "Rize";
    const ilce = $("newIlce").disabled ? null : ($("newIlce").value.trim() || null);
    const kurumKodu = $("newKurum").disabled ? null : ($("newKurum").value.trim() || null);
    const ogrenciNo = $("newOgrenciNo").disabled ? null : ($("newOgrenciNo").value.trim() || null);
    const parsedClass = role === "ogrenci" ? parseSinifSube($("newSinif")?.value, $("newSube")?.value) : { sinif: null, sube: null };

    if (!username) {
      showAlert($("userFormMsg"), "Kullanıcı adı üretilemedi.");
      return;
    }
    if (password.length < 6) {
      showAlert($("userFormMsg"), "Şifre en az 6 karakter olmalıdır.");
      return;
    }

    $("btnCreateUser").disabled = true;
    try {
      if (kurumKodu) {
        const { error: instErr } = await supabase.from("institutions").upsert(
          { kurum_kodu: kurumKodu, il, ilce: ilce || "Merkez", okul_adi: fullName },
          { onConflict: "kurum_kodu", ignoreDuplicates: true }
        );
        if (instErr) {
          showAlert($("userFormMsg"), "Kurum kaydı hatası: " + instErr.message);
          return;
        }
      }

      const insertPayload = {
        id: generateId("usr"),
        role,
        username,
        full_name: fullName,
        password,
        il,
        ilce,
        kurum_kodu: kurumKodu,
        ogrenci_no: ogrenciNo,
        sinif: parsedClass.sinif,
        sube: parsedClass.sube,
        is_active: true
      };

      let { error } = await supabase.from("profiles").insert(insertPayload);
      if (error && /column "(sinif|sube)"|Could not find the '(sinif|sube)' column/i.test(error.message || "")) {
        const fallbackPayload = { ...insertPayload };
        delete fallbackPayload.sinif;
        delete fallbackPayload.sube;
        const retry = await supabase.from("profiles").insert(fallbackPayload);
        error = retry.error;
      }
      if (error) {
        showAlert($("userFormMsg"), "Supabase kayıt hatası: " + error.message);
        return;
      }

      $("newFullName").value = "";
      $("newOgrenciNo").value = "";
      if ($("newSinif")) $("newSinif").value = "";
      if ($("newSube")) $("newSube").value = "";
      $("newPass").value = "123456";
      syncNewUserForm();
      showAlert($("userFormMsg"), `Kullanıcı kaydedildi: ${username}`, true);
      await loadProfiles();
    } finally {
      $("btnCreateUser").disabled = false;
    }
  });

  $("roleFilter")?.addEventListener("change", renderProfiles);
  $("btnRefreshProfiles")?.addEventListener("click", loadProfiles);

  $("btnCloseEdit")?.addEventListener("click", closeEditModal);
  $("btnCancelEdit")?.addEventListener("click", closeEditModal);

  $("btnSaveEdit")?.addEventListener("click", async () => {
    if (!state.editingId) return;
    hideAlert($("editMsg"));

    const isOkul = state.currentProfile?.role === "okul";
    const pass = $("editNewPass").value.trim();
    if (pass.length > 0 && pass.length < 6) {
      showAlert($("editMsg"), "Şifre en az 6 karakter olmalıdır.");
      return;
    }

    const targetRole = isOkul ? "ogrenci" : $("editRole").value;
    const parsedClass = targetRole === "ogrenci" ? parseSinifSube($("editSinif")?.value, $("editSube")?.value) : { sinif: null, sube: null };

    const patch = isOkul
      ? { full_name: $("editFullName").value.trim() || null, sinif: parsedClass.sinif, sube: parsedClass.sube }
      : {
          full_name: $("editFullName").value.trim() || null,
          role: targetRole,
          il: $("editIl").value.trim() || null,
          ilce: $("editIlce").value.trim() || null,
          kurum_kodu: $("editKurum").value.trim() || null,
          ogrenci_no: $("editOgrenciNo").value.trim() || null,
          sinif: parsedClass.sinif,
          sube: parsedClass.sube,
          is_active: $("editIsActive").value === "true"
        };
    if (pass.length >= 6) patch.password = pass;

    $("btnSaveEdit").disabled = true;
    try {
      let q = supabase.from("profiles").update(patch).eq("id", state.editingId);
      if (isOkul) q = q.eq("role", "ogrenci").eq("kurum_kodu", state.currentProfile.kurum_kodu || "");
      const { error } = await q;
      if (error) {
        showAlert($("editMsg"), "Supabase güncelleme hatası: " + error.message);
        return;
      }
      closeEditModal();
      showAlert(isOkul ? $("schoolActionMsg") : $("userFormMsg"), "Profil güncellendi.", true);
      await loadProfiles();
    } finally {
      $("btnSaveEdit").disabled = false;
    }
  });

  $("btnCancelDelete")?.addEventListener("click", closeDeleteModal);

  $("btnConfirmDelete")?.addEventListener("click", async () => {
    if (!state.deletingId || state.currentProfile?.role !== "super") return;
    const id = state.deletingId;

    $("btnConfirmDelete").disabled = true;
    try {
      const { error } = await supabase.from("profiles").delete().eq("id", id);
      if (error) {
        closeDeleteModal();
        showAlert($("userFormMsg"), "Supabase silme hatası: " + error.message);
        return;
      }
      closeDeleteModal();
      showAlert($("userFormMsg"), "Kullanıcı silindi.", true);
      await loadProfiles();
    } finally {
      $("btnConfirmDelete").disabled = false;
    }
  });
}
