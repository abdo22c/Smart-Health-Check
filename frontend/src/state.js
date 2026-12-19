import { createContext, useContext } from "react";
import axios from "axios";
export const AppState = createContext(null);
export const useApp = () => useContext(AppState);
export const api = axios.create({ baseURL: "/api", timeout: 35000 });
api.interceptors.request.use((config) => {
  const token = sessionStorage.getItem("shc-session");
  if (token) config.headers.Authorization = "Bearer " + token;
  return config;
});
export const responseError = (e) =>
  typeof e.response?.data?.detail === "string"
    ? e.response.data.detail
    : "Connexion au serveur impossible. Vérifiez votre réseau et réessayez.";
export function csv(file, rows) {
  const cell = (x) => {
    let value = String(x ?? "");
    if (/^\s*[=+@-]/.test(value)) value = "'" + value;
    return '"' + value.replaceAll('"', '""') + '"';
  };
  const blob = new Blob(
    ["\uFEFF" + rows.map((row) => row.map(cell).join(";")).join("\r\n")],
    { type: "text/csv;charset=utf-8" },
  );
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = file + ".csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
export const roleNames = {
  admin: "Administrateur",
  observer: "Observateur",
  guest: "Invité",
};
export const periods = { 1: "1 h", 24: "24 h", 168: "7 j", 720: "30 j" };
export const fullPeriods = {
  1: "Dernière heure",
  24: "Dernières 24 heures",
  168: "7 derniers jours",
  720: "30 derniers jours",
};
export const matches = (v, q) =>
  v
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .includes(
      q
        .toLowerCase()
        .trim()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, ""),
    );
