import {
  Globe,
  CodeXml,
  ShieldCheck,
  GraduationCap,
  CreditCard,
  Server,
  X,
  ClipboardList,
  BookOpen,
  Mail,
  FileCheck2,
  ChartColumn,
  Inbox,
  ChevronRight,
  ChevronLeft,
  Search,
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
  up: "Opérationnel",
  slow: "Dégradé",
  down: "Indisponible",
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
    inscriptions: [ClipboardList, "blue"],
    bibliotheque: [BookOpen, "teal"],
    messagerie: [Mail, "violet"],
    examens: [FileCheck2, "orange"],
    resultats: [ChartColumn, "blue"],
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
  return (
    <div className="empty">
      <Inbox size={26} />
      <span>{children}</span>
    </div>
  );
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
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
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
export function PageButtons({ page, setPage, count, next }) {
  return (
    <div className="pages">
      <button
        className="secondary"
        disabled={!page}
        onClick={() => setPage(page - 1)}
      >
        <ChevronLeft />
        Précédent
      </button>
      <span>
        Page {page + 1}
        {count ? " sur " + count : ""}
      </span>
      <button
        className="secondary"
        disabled={next === undefined ? page + 1 >= count : !next}
        onClick={() => setPage(page + 1)}
      >
        Suivant
        <ChevronRight />
      </button>
    </div>
  );
}
export function SearchField({
  value,
  onChange,
  placeholder = "Rechercher un service",
}) {
  return (
    <div className="search">
      <Search />
      <input
        type="search"
        maxLength={150}
        aria-label={placeholder}
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  );
}
export function Table({ headers, children, empty }) {
  return (
    <div className="tablewrap">
      <table>
        <thead>
          <tr>
            {headers.map((h) => (
              <th key={h}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
      {empty && <Empty />}
    </div>
  );
}
export function Brand() {
  return (
    <a href="/" className="brand">
      <img src="/logo.svg" alt="" />
      <span>Smart Health Check</span>
    </a>
  );
}
export function ServiceLink({ s, url = false }) {
  return (
    <a className="service" href={"#service/" + s.id}>
      <ServiceIcon service={s} />
      <span>
        {s.name}
        {url && <small title={s.url}>{s.url}</small>}
      </span>
    </a>
  );
}
export function Skeleton() {
  return (
    <div role="status" aria-label="Chargement en cours" className="skeleton">
      <div />
      <div />
      <div />
      <div />
    </div>
  );
}
