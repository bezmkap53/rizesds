import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { SUPABASE_URL, SUPABASE_KEY } from "../config/constants.js";

export const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);

/**
 * Queries one or both result tables scoped to the active user's role and optional exam filter.
 */
export async function fetchScopedResults({ tables, examFilter, profile }) {
  const applyScope = (tableName) => {
    let q = supabase.from(tableName).select("*");
    if (examFilter && examFilter !== "all") q = q.eq("exam_id", examFilter);
    if (profile.role === "il" && profile.il) q = q.eq("il", profile.il);
    if (profile.role === "ilce" && profile.ilce) q = q.eq("ilce", profile.ilce);
    if (profile.role === "okul" && profile.kurum_kodu) q = q.eq("kurum_kodu", profile.kurum_kodu);
    if (profile.role === "ogrenci") {
      q = q.eq("kurum_kodu", profile.kurum_kodu || "").eq("ogrenci_no", profile.ogrenci_no || "");
    }
    return q;
  };

  const responses = await Promise.all(tables.map((t) => applyScope(t)));
  const combined = [];
  const errors = [];
  responses.forEach((res) => {
    if (res.error) errors.push(res.error.message);
    else if (Array.isArray(res.data)) combined.push(...res.data);
  });
  return { data: combined, errors };
}
