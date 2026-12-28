import { SESSION_KEY } from "../config/constants.js";

export function saveSessionProfile(profile) {
  try {
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(profile));
  } catch {}
}

export function loadSessionProfile() {
  try {
    return JSON.parse(sessionStorage.getItem(SESSION_KEY) || "null");
  } catch {
    return null;
  }
}

export function clearSessionProfile() {
  try {
    sessionStorage.removeItem(SESSION_KEY);
  } catch {}
}
