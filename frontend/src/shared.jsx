import {
  Globe,
  CodeXml,
  ShieldCheck,
  GraduationCap,
  CreditCard,
  Server,
  X,
} from "lucide-react";
import { useEffect, useRef } from "react";

export const time = (t) => new Date(t).toLocaleTimeString("fr-FR");
export const shortTime = (t) => time(t).slice(0, 5);
export const date = (t) =>
  t
    ? new Date(t).toLocaleString("fr-FR", {
        day: "2-digit",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      })
    : "—";
export const pct = (n) =>
  n == null
    ? "—"
    : n.toLocaleString("fr-FR", { maximumFractionDigits: 2 }) + " %";
export const ms = (n) => (n == null ? "—" : n + " ms");
export const duration = (value) => {
  const sec = Math.floor(value / 1000);
  return sec < 60
    ? sec + " s"
    : sec < 3600
      ? Math.floor(sec / 60) + " min"
      : Math.floor(sec / 3600) + " h " + (Math.floor(sec / 60) % 60) + " min";
};
export const statusNames = {
  up: "En ligne",
  slow: "Lent",
  down: "Hors ligne",
  paused: "En pause",
  pending: "En attente",
  open: "En cours",
  resolved: "Résolu",
  empty: "Sans mesure",
};
export function Badge({ status }) {
  return (
    <span className={"badge " + status}>
      <i />
      {statusNames[status]}
    </span>
  );
}
export function ServiceIcon({ service }) {
  const [Icon, color] = {
    portail: [Globe, "blue"],
    api: [CodeXml, "violet"],
    auth: [ShieldCheck, "teal"],
    elearning: [GraduationCap, "orange"],
    paiement: [CreditCard, "pink"],
  }[service?.demo && service.url?.split("//")[1]?.split(".")[0]] || [
    Server,
    "blue",
  ];
  return (
    <span className={"iconbox " + color}>
      <Icon size={17} />
    </span>
  );
}
export function Empty({ children = "Aucune donnée pour cette sélection." }) {
  return <p className="text-center p-8 text-slate-500">{children}</p>;
}
export function Modal({ title, close, children }) {
  const ref = useRef();
  useEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      aria-label={title}
      ref={ref}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <div className="p-6">
        <div className="flex items-center justify-between mb-5">
          <h2>{title}</h2>
          <button className="icon" aria-label="Fermer" onClick={close}>
            <X size={19} />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
