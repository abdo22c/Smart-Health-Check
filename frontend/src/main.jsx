import { useCallback, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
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
  ChevronsUpDown,
  Bell,
  Search,
  UserRound,
  ShieldCheck,
  Globe2,
  X,
  Check,
  LogOut,
  ChartNoAxesCombined,
  Server,
  ArrowUpRight,
  ArrowRight,
  Building2,
  LogIn,
  CheckCheck,
  Eye,
} from "lucide-react";
import "@fontsource-variable/inter/index.css";
import "./style.css";
import Dashboard from "./Dashboard";
import { Monitoring, Detail } from "./Services";
import { Incidents, Logs, Settings, Reports, Infrastructure } from "./Pages";
import { Demo, Dialogs } from "./Dialogs";
import { time, Brand, Skeleton, date, Empty } from "./shared";
import { Login, PublicStatus, ThemeButton } from "./Public";
import {
  AppState,
  api,
  roleNames,
  responseError,
  periods,
  fullPeriods,
} from "./state";

const pages = {
  dashboard: ["Tableau de bord", LayoutDashboard, Dashboard],
  monitoring: ["Surveillance", RadioTower, Monitoring],
  incidents: ["Incidents", TriangleAlert, Incidents],
  logs: ["Journaux", ScrollText, Logs],
  reports: ["Rapports", ChartNoAxesCombined, Reports],
  demo: ["Démonstration", FlaskConical, Demo],
  infrastructure: ["Infrastructure", Server, Infrastructure],
  settings: ["Paramètres", Cog, Settings],
};
const groups = [
  ["Supervision", ["dashboard", "monitoring", "incidents", "logs", "reports"]],
  ["Espace de travail", ["demo", "infrastructure", "settings"]],
];
const defaults = { q: "", status: "", offset: 0 };
function usePreference(key, initial) {
  const [value, set] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem("shc-" + key)) ?? initial;
    } catch {
      return initial;
    }
  });
  useEffect(() => {
    localStorage.setItem("shc-" + key, JSON.stringify(value));
  }, [value]);
  return [value, set];
}

function Root() {
  const [theme, setTheme] = usePreference("theme", "light");
  const toggleTheme = () => setTheme(theme === "dark" ? "light" : "dark");
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);
  const Page =
    location.pathname === "/status"
      ? PublicStatus
      : location.pathname === "/login"
        ? Login
        : Workspace;
  return <Page {...{ theme, toggleTheme }} />;
}

function Workspace({ theme, toggleTheme }) {
  const [role, setRole] = useState(null);
  const [hash, setHash] = useState(location.hash);
  const [key, routeId] = hash.slice(1).split("/");
  const admin = role === "admin",
    guest = role === "guest";
  const [demo, setDemo] = useState(
    () => sessionStorage.getItem("shc-source") !== "real" || key === "demo",
  );
  const nav = Object.fromEntries(
    Object.entries(pages).filter(([k]) =>
      k === "logs"
        ? admin
        : k === "infrastructure"
          ? !guest
          : k === "demo"
            ? demo
            : true,
    ),
  );
  const page = key === "service" || Object.hasOwn(nav, key) ? key : "dashboard";
  const Page = page === "service" ? Detail : nav[page][2];
  const [hours, setHours] = useState(24);
  const [snap, setSnap] = useState(null);
  const [modal, setModal] = useState(null),
    [menu, setMenu] = useState("");
  const [filters, setFilters] = useState(defaults),
    [auto, setAuto] = useState(true);
  const [busy, setBusy] = useState(false),
    [loading, setLoading] = useState(false);
  const [error, setError] = useState(""),
    [formError, setFormError] = useState("");
  const [toast, setToast] = useState(null),
    [drawer, setDrawer] = useState(false);
  const [collapsed, collapse] = usePreference("collapsed", false);
  const [prefs, setPrefs] = usePreference("notifications", {
    up: true,
    slow: true,
    down: true,
  });
  const [read, mark] = usePreference("read", { demo: 0, real: 0 });
  const seq = useRef(0),
    timer = useRef(),
    last = useRef(null);
  const { d, events = [], settings, detail, infra, logs = [] } = snap || {};
  const range = ["dashboard", "service", "reports", "monitoring"].includes(
    page,
  );
  const notify = useCallback((msg, failed = false) => {
    setToast({ msg, failed });
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setToast(null), 4000);
  }, []);
  function showMenu(name) {
    setMenu(name === menu ? "" : name);
  }
  function close() {
    if (busy) return;
    setModal(null);
    if (page === "incidents" && routeId) location.hash = "incidents";
  }
  function open(type, item) {
    setDrawer(false);
    setMenu("");
    setFormError("");
    setModal({ type, item });
  }
  async function signOut() {
    await api.post("/logout").catch(() => {});
    sessionStorage.removeItem("shc-session");
    sessionStorage.removeItem("shc-source");
    location.replace("/");
  }
  function switchSource() {
    sessionStorage.setItem("shc-source", demo ? "real" : "demo");
    setDemo(!demo);
    setFilters(defaults);
    setSnap(null);
    setDrawer(false);
    last.current = null;
    if (["demo", "service"].includes(page) || routeId)
      location.hash = "dashboard";
  }
  async function session() {
    try {
      const { data } = await api.get("/session");
      setRole(data.role);
      if (data.role === "guest") {
        setDemo(true);
        sessionStorage.removeItem("shc-source");
      }
      setError("");
    } catch (e) {
      if (e.response?.status === 401) {
        sessionStorage.removeItem("shc-session");
        location.replace("/login");
      } else setError(responseError(e));
    }
  }
  useEffect(() => {
    session();
    const change = () => {
      setToast(null);
      setHash(location.hash);
      setFilters(defaults);
      setDrawer(false);
      setMenu("");
      setModal(null);
      window.scrollTo(0, 0);
    };
    const outside = (e) => {
      if (!e.target.closest(".popover")) setMenu("");
    };
    const shortcuts = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        open("search");
      }
      if (e.key === "Escape") {
        setMenu("");
        setDrawer(false);
      }
    };
    window.addEventListener("hashchange", change);
    window.addEventListener("pointerdown", outside);
    window.addEventListener("keydown", shortcuts);
    return () => {
      window.removeEventListener("hashchange", change);
      window.removeEventListener("pointerdown", outside);
      window.removeEventListener("keydown", shortcuts);
    };
  }, []);
  const refresh = useCallback(
    async (manual = false, silent = false) => {
      if (!role) return;
      const id = ++seq.current;
      if (manual) setLoading(true);
      try {
        const params = { demo, hours: range ? hours : 24 };
        const service = page === "service";
        const [summary, config, all, one, history, system] = await Promise.all([
          api.get("/dashboard", { params }),
          api.get("/settings"),
          api.get("/incidents", { params: { demo } }),
          service
            ? api.get("/dashboard", {
                params: { ...params, service_id: routeId },
              })
            : null,
          admin && (service || page === "logs")
            ? api.get("/logs", {
                params: service
                  ? { demo, service_id: routeId, limit: 12 }
                  : {
                      ...filters,
                      demo,
                      status: filters.status || undefined,
                      limit: 21,
                    },
              })
            : null,
          page === "infrastructure" ? api.get("/infrastructure") : null,
        ]);
        if (id !== seq.current) return;
        const data = summary.data;
        if (!silent && last.current?.demo === demo) {
          for (const s of data.services) {
            const old = last.current.services.find((r) => r.id === s.id);
            if (
              old &&
              old.status !== s.status &&
              prefs[s.status] &&
              old.status !== "paused"
            ) {
              notify(
                s.name +
                  " · " +
                  {
                    down: "Incident détecté",
                    up: "Service rétabli",
                    slow: "Latence élevée",
                  }[s.status],
                s.status === "down",
              );
              break;
            }
          }
        }
        last.current = data;
        setSnap({
          d: data,
          settings: config.data,
          events: all.data,
          detail: one?.data,
          logs: history?.data || [],
          infra: system?.data,
          route: hash,
        });
        setError("");
      } catch (e) {
        if (id !== seq.current) return;
        if (e.response?.status === 401) {
          sessionStorage.removeItem("shc-session");
          location.replace("/login");
        } else setError(responseError(e));
      } finally {
        if (id === seq.current) setLoading(false);
      }
    },
    [role, demo, hours, hash, filters, prefs],
  );
  useEffect(() => {
    refresh();
    const interval =
      (page !== "logs" || auto) && setInterval(() => refresh(), 10000);
    return () => {
      clearInterval(interval);
      seq.current++;
    };
  }, [refresh, auto]);
  useEffect(() => {
    if (page === "incidents" && routeId && snap?.route === hash) {
      const item = events.find((e) => e.id === +routeId);
      if (item) open("incident", item);
    }
  }, [hash, snap?.route]);
  async function mutate(method, url, data, msg, real = false, kind) {
    if (busy) return;
    setBusy(true);
    setFormError("");
    try {
      const r = await api.request({ method, url, data });
      setModal(null);
      if (!kind || prefs[kind]) notify(msg, kind === "down" || kind === "slow");
      if (real && demo) switchSource();
      else if (real) location.hash = "service/" + r.data.id;
      else if (
        page === "service" &&
        (method === "delete" ||
          url === "/demo/reset" ||
          (r.data.id && r.data.id !== +routeId))
      )
        location.hash = "monitoring";
      else if (url === "/demo/reset" && page === "logs") setFilters(defaults);
      else await refresh(false, true);
    } catch (e) {
      if (e.response?.status === 401) signOut();
      else if (modal) setFormError(responseError(e));
      else notify(responseError(e), true);
    } finally {
      setBusy(false);
    }
  }
  const RoleIcon = admin ? ShieldCheck : guest ? UserRound : Eye;
  const source = demo ? "demo" : "real";
  const notifications = events
    .flatMap((e) => [
      {
        t: e.start,
        title: e.name,
        type: "down",
        info: "Incident ouvert",
        id: e.id,
      },
      ...(e.end
        ? [
            {
              t: e.end,
              title: e.name,
              type: "up",
              info: "Service rétabli",
              id: e.id,
            },
          ]
        : []),
    ])
    .concat(
      (d?.services || [])
        .filter((s) => s.status === "slow")
        .map((s) => ({
          t: s.last,
          title: s.name,
          type: "slow",
          info: "Latence élevée",
          sid: s.id,
        })),
    )
    .filter((e) => prefs[e.type])
    .sort((a, b) => b.t - a.t)
    .slice(0, 10);
  const unread = notifications.some((e) => e.t > read[source]);
  const context = {
    role,
    admin,
    guest,
    demo,
    d,
    detail,
    events,
    logs,
    infra,
    settings,
    filters,
    setFilters,
    auto,
    setAuto,
    routeId,
    hours,
    theme,
    toggleTheme,
    prefs,
    setPrefs,
    modal,
    open,
    close,
    mutate,
    formError,
    busy,
    notify,
    nav,
  };
  const toggle = () =>
    window.innerWidth < 1040 ? setDrawer(!drawer) : collapse(!collapsed);
  const name = page === "service" ? "Fiche service" : nav[page][0];
  const live = !!d && !error && (page !== "logs" || auto);
  return (
    <AppState.Provider value={context}>
      <div
        className={(drawer ? "drawer " : "") + (collapsed ? "collapsed" : "")}
      >
        {drawer && (
          <button
            aria-label="Fermer le menu"
            className="overlay"
            onClick={toggle}
          />
        )}
        <aside>
          <Brand />
          <div className="popover switch">
            <button
              onClick={() => showMenu("source")}
              aria-label="Source des données"
            >
              <span className="tint blue">
                {demo ? <Building2 /> : <Globe2 />}
              </span>
              <span className="navtext">
                {demo ? "Campus démo" : "Supervision réelle"}
                <small>{demo ? "Données simulées" : "Données réelles"}</small>
              </span>
              <ChevronsUpDown className="navtext ml-auto" size={15} />
            </button>
            {menu === "source" && (
              <div className="popup">
                <b>Source des données</b>
                <small>
                  {demo
                    ? "Mesures simulées du campus fictif."
                    : "Contrôles HTTPS sur les cibles autorisées."}
                </small>
                {guest ? (
                  <a href="/login">
                    Se connecter <LogIn />
                  </a>
                ) : (
                  <button onClick={switchSource}>
                    {demo ? "Voir les mesures réelles" : "Retour à la démo"}
                    <ArrowRight />
                  </button>
                )}
              </div>
            )}
          </div>
          <nav>
            {groups.map(([group, keys]) => (
              <div key={group}>
                <small className="navtext">{group}</small>
                {keys
                  .filter((k) => nav[k])
                  .map((k) => {
                    const [label, Icon] = nav[k];
                    return (
                      <a
                        key={k}
                        title={label}
                        href={"#" + k}
                        onClick={() => setDrawer(false)}
                        aria-current={
                          k === page ||
                          (k === "monitoring" && page === "service")
                            ? "page"
                            : undefined
                        }
                      >
                        <Icon />
                        <span className="navtext">{label}</span>
                        {k === "incidents" && !!d?.open && (
                          <b className="count navtext">{d.open}</b>
                        )}
                      </a>
                    );
                  })}
              </div>
            ))}
          </nav>
          <div className="aside-bottom">
            <a
              href={"/status" + (demo ? "" : "?source=real")}
              title="Page de statut"
            >
              <Globe2 />
              <span className="navtext">Page de statut</span>
              <ArrowUpRight size={15} className="navtext ml-auto" />
            </a>
            <div className="side-profile">
              <span className="avatar">
                <RoleIcon />
              </span>
              <div className="navtext">
                <b>{roleNames[role] || "Connexion"}</b>
                <small>
                  {guest
                    ? "Lecture seule"
                    : admin
                      ? "Accès complet"
                      : "Consultation"}
                </small>
              </div>
              {guest ? (
                <a href="/login" className="icon navtext" title="Se connecter">
                  <LogIn />
                </a>
              ) : (
                <button
                  className="icon navtext"
                  title="Déconnexion"
                  onClick={signOut}
                >
                  <LogOut />
                </button>
              )}
            </div>
          </div>
        </aside>
        <div className="workspace">
          <header>
            <button className="icon" onClick={toggle} aria-label="Menu">
              <PanelLeft />
            </button>
            <span className="divider" />
            <b className="header-name">{name}</b>
            <div className="flex-1" />
            <button
              className="global"
              disabled={!d}
              onClick={() => open("search")}
              aria-label="Recherche globale"
            >
              <Search />
              <span>Rechercher…</span>
              <kbd>Ctrl K</kbd>
            </button>
            <span className={"live " + (live ? "" : "idle")}>
              <i />
              {live
                ? "En direct"
                : error
                  ? "Hors ligne"
                  : !d
                    ? "Connexion"
                    : "En pause"}
            </span>
            <ThemeButton {...{ theme, toggleTheme }} />
            <div className="popover">
              <button
                className="icon"
                aria-label="Notifications"
                onClick={() => showMenu("bell")}
              >
                <Bell />
                {unread && <i className="dot" />}
              </button>
              {menu === "bell" && (
                <div className="popup notices">
                  <div className="between">
                    <h2>Notifications</h2>
                    <button
                      className="icon"
                      title="Tout marquer comme lu"
                      onClick={() => mark({ ...read, [source]: Date.now() })}
                    >
                      <CheckCheck />
                    </button>
                  </div>
                  {!notifications.length && <Empty>Aucune notification</Empty>}
                  {notifications.map((e, i) => (
                    <button
                      key={i}
                      onClick={() => {
                        mark({
                          ...read,
                          [source]: Math.max(read[source], e.t),
                        });
                        if (e.sid) {
                          setMenu("");
                          location.hash = "service/" + e.sid;
                        } else
                          open(
                            "incident",
                            events.find((x) => x.id === e.id),
                          );
                      }}
                    >
                      <i className={e.type} />
                      <span>
                        {e.title}
                        <small>
                          {e.info} · {date(e.t)}
                        </small>
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div className="popover">
              <button
                className="avatar"
                aria-label="Profil"
                onClick={() => showMenu("account")}
              >
                <RoleIcon />
              </button>
              {menu === "account" && (
                <div className="popup">
                  <b>{roleNames[role]}</b>
                  <a href="#settings" onClick={() => setMenu("")}>
                    <Cog />
                    Préférences
                  </a>
                  {guest ? (
                    <a href="/login">
                      <LogIn />
                      Se connecter
                    </a>
                  ) : (
                    <button onClick={signOut}>
                      <LogOut />
                      Se déconnecter
                    </button>
                  )}
                </div>
              )}
            </div>
          </header>
          <main>
            <div className="heading">
              <div>
                <h1>
                  {page === "dashboard"
                    ? "Vue d’ensemble"
                    : page === "service"
                      ? detail?.services[0]?.name || name
                      : name}
                </h1>
                <p>
                  <span
                    className={"source-label " + (demo ? "violet" : "green")}
                  >
                    {demo ? <FlaskConical /> : <Globe2 />}
                    {demo ? "Données simulées" : "Données réelles"}
                  </span>
                  <span className="muted">
                    {d ? "Actualisé à " + time(d.time) : "Chargement…"}
                  </span>
                </p>
              </div>
              <div className="toolbar">
                {range && (
                  <div className="segmented">
                    {Object.entries(periods).map(([v, label]) => (
                      <button
                        key={v}
                        title={fullPeriods[v]}
                        aria-pressed={hours === +v}
                        onClick={() => setHours(+v)}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                )}
                <button
                  className="secondary refresh"
                  disabled={loading}
                  title="Actualiser"
                  aria-label="Actualiser"
                  onClick={() => (role ? refresh(true) : session())}
                >
                  <RefreshCw className={loading ? "animate-spin" : ""} />
                </button>
                {demo && page === "dashboard" && (
                  <button
                    className="primary"
                    disabled={!d}
                    onClick={() =>
                      admin ? open("simulate") : (location.hash = "demo")
                    }
                  >
                    <FlaskConical />
                    Simuler
                  </button>
                )}
              </div>
            </div>
            {error && (
              <div className="alert" role="alert">
                <TriangleAlert />
                {error}
                <button
                  className="link"
                  onClick={() => (role ? refresh(true) : session())}
                >
                  Réessayer
                </button>
              </div>
            )}
            {snap?.route === hash ? (
              <Page key={hash + source} />
            ) : (
              !error && <Skeleton />
            )}
            {modal && d && <Dialogs key={modal.type} />}
          </main>
        </div>
        {toast && (
          <div className="toast" role="status">
            {toast.failed ? <TriangleAlert size={18} /> : <Check size={18} />}
            {toast.msg}
            <button aria-label="Masquer" onClick={() => setToast(null)}>
              <X size={16} />
            </button>
          </div>
        )}
      </div>
    </AppState.Provider>
  );
}
createRoot(document.getElementById("root")).render(<Root />);
