import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import axios from "axios";
import {
  LayoutDashboard,
  RadioTower,
  TriangleAlert,
  ScrollText,
  Settings as Cog,
  PanelLeft,
  RefreshCw,
  FlaskConical,
  ChevronDown,
  Bell,
  CalendarDays,
  Clock3,
  Play,
  UserRound,
  ShieldCheck,
  Globe2,
  X,
  Check,
  LogOut,
} from "lucide-react";
import "@fontsource-variable/inter/index.css";
import "./style.css";
import Dashboard from "./Dashboard";
import { Monitoring, Incidents, Logs, Settings } from "./Pages";
import Dialogs from "./Dialogs";
import { time } from "./shared";

const api = axios.create({ baseURL: "/api", timeout: 20000 });
const nav = {
  dashboard: ["Tableau de bord", LayoutDashboard],
  monitoring: ["Surveillance", RadioTower],
  incidents: ["Incidents", TriangleAlert],
  logs: ["Journaux", ScrollText],
  settings: ["Paramètres", Cog],
};
const route = () =>
  Object.hasOwn(nav, location.hash.slice(1))
    ? location.hash.slice(1)
    : "dashboard";
const defaults = { q: "", status: "", offset: 0 };
const message = (err) =>
  typeof err.response?.data?.detail === "string"
    ? err.response.data.detail
    : "Opération impossible. Vérifiez la connexion au serveur.";

function App() {
  const [page, setPage] = useState(route);
  const [demo, setDemo] = useState(true);
  const [hours, setHours] = useState(24);
  const [snapshot, setSnapshot] = useState(null);
  const [modal, setModal] = useState(null);
  const [filters, setFilters] = useState(defaults);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [formError, setFormError] = useState("");
  const [toast, setToast] = useState("");
  const [drawer, setDrawer] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [password, setPassword] = useState("");
  const seq = useRef(0),
    timer = useRef();
  const admin = !!password;
  const go = (key) => {
    location.hash = key;
    setDrawer(false);
  };
  function notify(msg, failed = false) {
    setToast({ msg, failed });
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setToast(""), 3000);
  }
  function open(type, item, next) {
    setDrawer(false);
    setFormError("");
    setModal({ type, item, next });
  }
  async function refresh(spin = false) {
    const id = ++seq.current;
    if (spin) setLoading(true);
    try {
      const [summary, settings, events, history] = await Promise.all([
        api.get("/dashboard", {
          params: { demo, hours: page === "dashboard" ? hours : 24 },
        }),
        api.get("/settings"),
        page === "incidents"
          ? api.get("/incidents", { params: { demo } })
          : null,
        page === "logs"
          ? api.get("/logs", {
              params: {
                demo,
                ...filters,
                status: filters.status || undefined,
                limit: 26,
              },
            })
          : null,
      ]);
      if (seq.current === id) {
        setSnapshot({
          data: summary.data,
          config: settings.data,
          events: events?.data || [],
          logs: history?.data || [],
        });
        setError("");
      }
    } catch (e) {
      if (id === seq.current) setError(message(e));
    } finally {
      if (id === seq.current) setLoading(false);
    }
  }
  useEffect(() => {
    const change = () => {
      setPage(route());
      setFilters(defaults);
      window.scrollTo(0, 0);
    };
    window.addEventListener("hashchange", change);
    return () => window.removeEventListener("hashchange", change);
  }, []);
  useEffect(() => {
    refresh();
    const polling = setInterval(() => refresh(), 10000);
    return () => {
      clearInterval(polling);
      seq.current++;
    };
  }, [demo, page, hours, filters]);
  function switchMode(value) {
    setDrawer(false);
    setDemo(value);
    setFilters(defaults);
    setSnapshot(null);
  }
  function manage(type, item, token = password) {
    if (type === "logout") {
      setPassword("");
      notify("Déconnexion réussie");
      return;
    }
    if (!token)
      return open("login", null, type === "login" ? null : { type, item });
    if (type === "interval")
      return save(
        "put",
        "/settings",
        { interval: item },
        "Intervalle mis à jour",
        false,
        token,
      );
    if (type === "pause")
      return save(
        "patch",
        "/services/" + item.id,
        { paused: !item.paused },
        item.paused ? "Surveillance reprise" : "Surveillance en pause",
        false,
        token,
      );
    if (type === "check")
      return save(
        "post",
        "/checks/" + item.id,
        null,
        "Vérification terminée",
        false,
        token,
      );
    open(type, item);
  }
  async function save(method, url, data, msg, real = false, token = password) {
    const login = method === "login";
    setBusy(true);
    setFormError("");
    try {
      await api.request({
        method: login ? "post" : method,
        url: login ? "/admin" : url,
        data: login ? null : data,
        headers: { Authorization: "Bearer " + (login ? data : token) },
      });
      setModal(null);
      if (login) {
        setPassword(data);
        if (modal.next) {
          const { type, item } = modal.next;
          return await manage(type, item, data);
        } else notify("Accès administrateur activé");
      } else {
        notify(msg);
        if (real && demo) switchMode(false);
        else {
          if (method === "delete" || url === "/demo/reset")
            setFilters(defaults);
          await refresh();
        }
      }
    } catch (e) {
      if (e.response?.status === 401) setPassword("");
      if (modal) setFormError(message(e));
      else notify(message(e), true);
    } finally {
      setBusy(false);
    }
  }
  const { data: d, config, events, logs } = snapshot || {};
  const modeIcon = demo ? <FlaskConical /> : <Globe2 />;
  const toggle = () =>
    window.innerWidth < 1000 ? setDrawer(!drawer) : setCollapsed(!collapsed);
  return (
    <div className={(drawer ? "drawer " : "") + (collapsed ? "collapsed" : "")}>
      {drawer && (
        <button
          className="overlay"
          aria-label="Fermer le menu"
          onClick={() => setDrawer(false)}
        />
      )}
      <aside>
        <div className="brand">
          <img src="/logo.svg" width="35" alt="" />
          Smart Health Check
          <button
            className="icon mobile ml-auto"
            aria-label="Fermer le menu latéral"
            onClick={toggle}
          >
            <X />
          </button>
        </div>
        <nav>
          <div className="caption">MENU PRINCIPAL</div>
          {Object.entries(nav).map(([key, [label, Icon]]) => (
            <button
              key={key}
              className={page === key ? "active" : ""}
              onClick={() => go(key)}
              aria-current={page === key ? "page" : undefined}
            >
              <Icon />
              {label}
              {key === "incidents" && !!d?.open && (
                <span className="count">{d.open}</span>
              )}
            </button>
          ))}
        </nav>
        <div className="mt-auto">
          {demo ? (
            <section className="demo-card">
              <h3>
                <FlaskConical size={18} />
                Mode démo
              </h3>
              <p>Testez une panne ou un ralentissement sans risque.</p>
              <button
                className="secondary w-full"
                disabled={!d}
                onClick={() => manage("simulate")}
              >
                <Play size={15} />
                Simulateur
              </button>
            </section>
          ) : (
            <section className="demo-card">
              <h3>
                <Globe2 size={18} />
                Mode réel
              </h3>
              <p>Contrôles HTTPS sur les cibles autorisées.</p>
              <button
                className="secondary w-full"
                onClick={() => switchMode(true)}
              >
                Retour à la démo
              </button>
            </section>
          )}
          <div className="version">
            <span>
              <i className={error ? "down" : "up"} />
              {error
                ? "Connexion perdue"
                : d
                  ? "Système en ligne"
                  : "Connexion…"}
            </span>
            <span>{config && "v" + config.version}</span>
          </div>
        </div>
      </aside>
      <div className="workspace">
        <header>
          <button className="icon" aria-label="Menu" onClick={toggle}>
            <PanelLeft size={20} />
          </button>
          <div className="divider" />
          <span className="crumb">Supervision</span>
          <span className="crumb text-slate-300">/</span>
          <span className="crumb font-medium text-slate-800">
            {nav[page][0]}
          </span>
          <div className="flex-1" />
          <label className={"source " + (demo ? "blue" : "teal")}>
            {modeIcon}
            {demo ? "Données simulées" : "Données réelles"}
            <ChevronDown />
            <select
              aria-label="Source des données"
              value={String(demo)}
              onChange={(e) => switchMode(e.target.value === "true")}
            >
              <option value="true">Données simulées</option>
              <option value="false">Données réelles</option>
            </select>
          </label>
          <button
            className="icon relative"
            aria-label="Afficher les incidents"
            onClick={() => go("incidents")}
          >
            <Bell size={20} />
            {!!d?.open && <i className="notification" />}
          </button>
          <div className="divider" />
          <button
            className="account"
            disabled={!d}
            onClick={() => manage(admin ? "logout" : "login")}
            title={admin ? "Se déconnecter" : "Accès administrateur"}
          >
            <span>
              {admin ? <ShieldCheck size={19} /> : <UserRound size={18} />}
            </span>
            <b>{admin ? "Admin" : "Visiteur"}</b>
            {admin ? <LogOut size={15} /> : <ChevronDown size={15} />}
          </button>
        </header>
        <main>
          <div className="heading">
            <div>
              <h1>{nav[page][0]}</h1>
              <p>
                <Clock3 size={14} />
                Dernière actualisation à {d ? time(d.time) : "—"}
              </p>
            </div>
            <div className="flex items-center gap-3">
              {page === "dashboard" && (
                <label className="secondary period">
                  <CalendarDays />
                  {hours === 1 ? "Dernière heure" : hours + " dernières heures"}
                  <ChevronDown />
                  <select
                    aria-label="Période"
                    value={hours}
                    onChange={(e) => setHours(Number(e.target.value))}
                  >
                    {[1, 6, 24].map((v) => (
                      <option key={v} value={v}>
                        {v === 1 ? "Dernière heure" : v + " dernières heures"}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <button
                className="primary"
                disabled={loading}
                onClick={() => refresh(true)}
              >
                <RefreshCw className={loading ? "animate-spin" : ""} />
                Actualiser
              </button>
            </div>
          </div>
          {error && (
            <p role="alert" className="p-4 bg-red-50 text-red-600 rounded-xl">
              {error}
            </p>
          )}
          {d && (
            <>
              {page === "dashboard" && (
                <Dashboard
                  data={d}
                  go={go}
                  hours={hours}
                  onService={(s) => open("detail", s)}
                />
              )}
              {page === "monitoring" && (
                <Monitoring services={d.services} {...{ open, manage, demo }} />
              )}
              {page === "incidents" && <Incidents events={events} />}
              {page === "logs" && <Logs {...{ logs, filters, setFilters }} />}
              {page === "settings" && (
                <Settings {...{ config, manage, admin }} />
              )}
              {modal && (
                <Dialogs
                  key={modal.type}
                  {...{ modal, save, manage, config, busy }}
                  error={formError}
                  services={d.services}
                  close={() => {
                    if (!busy) setModal(null);
                  }}
                />
              )}
            </>
          )}
        </main>
      </div>
      {toast && (
        <div className="toast" role="status">
          {toast.failed ? <TriangleAlert size={17} /> : <Check size={17} />}
          {toast.msg}
        </div>
      )}
    </div>
  );
}

createRoot(document.getElementById("root")).render(<App />);
