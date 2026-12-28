export const state = {
  currentProfile: null,
  allProfiles: [],
  academicYears: [],
  exams: [],
  examResults: [],
  currentAnswerKeyRows: [],
  analysisRawRows: [],
  analysisRows: [],
  editingId: null,
  deletingId: null
};

export function getActiveAcademicYear() {
  return state.academicYears.find((y) => y.is_active) || null;
}

export function getAcademicYearNameById(id, fallbackName = null) {
  if (fallbackName) return fallbackName;
  return state.academicYears.find((y) => String(y.id) === String(id))?.name || "-";
}

export function getResultsTableName(examType) {
  return String(examType || "TYT").toUpperCase() === "AYT" ? "ayt_results" : "tyt_results";
}

export function examMatchesYear(exam, yearId) {
  const yearObj = state.academicYears.find((y) => String(y.id) === String(yearId));
  const idMatch = exam.academic_year_id != null && String(exam.academic_year_id) === String(yearId);
  const nameMatch = Boolean(yearObj && exam.akademik_yil && String(exam.akademik_yil) === String(yearObj.name));
  return idMatch || nameMatch;
}
