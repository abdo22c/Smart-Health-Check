import { Fragment, useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  Download,
  Printer,
  RotateCcw,
  ExternalLink,
  Database,
  Server,
  Clock3,
  Package,
  GitCommitHorizontal,
  Timer,
} from "lucide-react";
import {
  Badge,
  Empty,
  ServiceLink,
  ms,
  pct,
  duration,
  statusNames,
  date,
  Table,
  PageButtons,
  SearchField,
} from "./shared";
import { api, useApp, csv, responseError, fullPeriods } from "./state";
import { TimeChart } from "./Dashboard";

function Summary({ values }) {
  return (
    <div className="summary">
      {Object.entries(values).map(([k, v]) => (
        <div className="card" key={k}>
          <small>{k}</small>
          <strong>{v}</strong>
        </div>
      ))}
    </div>
  );
}
function incidentStats(events, start = 0) {
  const done = events.filter((e) => e.end);
  return {
    "Total des incidents": events.length,
    "Durée moyenne de rétablissement (MTTR)": done.length
      ? duration(done.reduce((a, b) => a + b.duration, 0) / done.length)
      : "—",
    "Indisponibilité cumulée": duration(
      events.reduce(
        (a, b) => a + Math.max(0, b.duration - Math.max(start - b.start, 0)),
        0,
      ),
    ),
  };
}

export function IncidentRows({ rows }) {
  const { open } = useApp();
  return (
    <Table
      headers={[
        "Incident",
        "Gravité",
        "Début",
        "Fin",
        "Durée",
        "Statut",
        "Détails",
      ]}
      empty={!rows.length}
    >
      {rows.map((e) => (
        <tr key={e.id}>
          <td>
            <button className="text-left" onClick={() => open("incident", e)}>
              <b>{e.name}</b>
              <small>{e.title}</small>
            </button>
          </td>
          <td>
            <span className={e.severity === "critical" ? "negative" : "amber"}>
              {e.severity === "critical" ? "Critique" : "Majeure"}
            </span>
          </td>
          <td>{date(e.start)}</td>
          <td>{date(e.end)}</td>
          <td>{duration(e.duration)}</td>
          <td>
            <Badge status={e.status} />
          </td>
          <td>
            <button
              className="icon"
              aria-label={"Chronologie de " + e.name}
              onClick={() => open("incident", e)}
            >
              <ChevronRight />
            </button>
          </td>
        </tr>
      ))}
    </Table>
  );
}
export function Incidents() {
  const { events } = useApp();
  const [state, set] = useState(""),
    [from, setFrom] = useState(""),
    [to, setTo] = useState(""),
    [page, setPage] = useState(0);
  const min = from ? new Date(from + "T00:00:00").getTime() : 0;
  const max = to ? new Date(to + "T23:59:59.999").getTime() : Infinity;
  const rows = events.filter(
    (e) =>
      (!state || e.status === state || e.severity === state) &&
      e.start >= min &&
      e.start <= max,
  );
  const count = Math.ceil(rows.length / 10),
    current = Math.max(0, Math.min(page, count - 1));
  return (
    <>
      <div className="toolbar">
        <select
          aria-label="Type d’incident"
          value={state}
          onChange={(e) => {
            set(e.target.value);
            setPage(0);
          }}
        >
          <option value="">Tous les incidents</option>
          <option value="open">En cours</option>
          <option value="resolved">Résolus</option>
          <option value="critical">Critiques</option>
        </select>
        <label>
          Du{" "}
          <input
            type="date"
            max={to}
            value={from}
            onChange={(e) => {
              setFrom(e.target.value);
              setPage(0);
            }}
          />
        </label>
        <label>
          Au{" "}
          <input
            type="date"
            min={from}
            value={to}
            onChange={(e) => {
              setTo(e.target.value);
              setPage(0);
            }}
          />
        </label>
        {(state || from || to) && (
          <button
            className="link"
            onClick={() => {
              set("");
              setTo("");
              setFrom("");
              setPage(0);
            }}
          >
            Effacer les filtres
          </button>
        )}
      </div>
      <Summary values={incidentStats(rows)} />
      <div className="card">
        <IncidentRows rows={rows.slice(current * 10, current * 10 + 10)} />
      </div>
      {count > 1 && (
        <PageButtons page={current} setPage={setPage} count={count} />
      )}
    </>
  );
}
export function LogRows({ rows }) {
  const [expanded, setExpanded] = useState(null);
  return (
    <Table
      headers={[
        "Horodatage",
        "Service",
        "Méthode",
        "HTTP",
        "Durée",
        "Résultat",
        "Erreur",
        "Détail",
      ]}
      empty={!rows.length}
    >
      {rows.map((l) => (
        <Fragment key={l.id}>
          <tr>
            <td>{date(l.time)}</td>
            <td>
              <a href={"#service/" + l.service_id}>{l.name}</a>
            </td>
            <td>{l.method}</td>
            <td>{l.code ?? "—"}</td>
            <td>{ms(l.ms)}</td>
            <td>
              <Badge status={l.status} />
            </td>
            <td className="truncate max-w-48">{l.error || "—"}</td>
            <td>
              <button
                className="icon"
                aria-label={"Détails du contrôle " + l.id}
                aria-expanded={expanded === l.id}
                onClick={() => setExpanded(expanded === l.id ? null : l.id)}
              >
                <ChevronDown />
              </button>
            </td>
          </tr>
          {expanded === l.id && (
            <tr className="logdetail">
              <td colSpan={8}>
                <b>
                  Contrôle n° {l.id} ·{" "}
                  {l.demo ? "Simulation interne" : "Requête réelle"}
                </b>{" "}
                · {new Date(l.time).toISOString()}
                <p>
                  {l.method} · HTTP {l.code ?? "sans réponse"} · {ms(l.ms)} ·{" "}
                  {l.error || "Aucune erreur détectée"}
                </p>
              </td>
            </tr>
          )}
        </Fragment>
      ))}
    </Table>
  );
}
export function Logs() {
  const { logs, filters, setFilters, auto, setAuto, demo, notify } = useApp();
  const [exporting, setExport] = useState(false);
  const update = (values) => setFilters({ ...filters, offset: 0, ...values });
  async function download() {
    setExport(true);
    try {
      const { data: rows } = await api.get("/logs", {
        params: {
          demo,
          q: filters.q,
          all_rows: true,
          status: filters.status || undefined,
        },
      });
      csv("controles-" + (demo ? "simules" : "reels"), [
        [
          "Source",
          "Horodatage UTC",
          "Service",
          "Méthode",
          "HTTP",
          "Durée (ms)",
          "Résultat",
          "Erreur",
        ],
        ...rows.map((l) => [
          l.demo ? "Simulation" : "Réel",
          new Date(l.time).toISOString(),
          l.name,
          l.method,
          l.code,
          l.ms,
          statusNames[l.status],
          l.error,
        ]),
      ]);
      notify("Export de " + rows.length + " contrôles");
    } catch (e) {
      notify(responseError(e), true);
    } finally {
      setExport(false);
    }
  }
  return (
    <>
      <div className="toolbar">
        <SearchField value={filters.q} onChange={(q) => update({ q })} />
        <select
          value={filters.status}
          aria-label="Résultat"
          onChange={(e) => update({ status: e.target.value })}
        >
          <option value="">Tous les résultats</option>
          {["up", "down", "slow"].map((k) => (
            <option value={k} key={k}>
              {statusNames[k]}
            </option>
          ))}
        </select>
        <label className="check ml-auto">
          <input
            type="checkbox"
            checked={auto}
            onChange={(e) => setAuto(e.target.checked)}
          />
          Actualisation auto.
        </label>
        <button
          className="secondary"
          disabled={!logs.length || exporting}
          onClick={download}
        >
          <Download />
          {exporting ? "Export…" : "Exporter CSV"}
        </button>
      </div>
      <div className="card">
        <LogRows rows={logs.slice(0, 20)} />
      </div>
      <PageButtons
        page={filters.offset / 20}
        setPage={(p) => update({ offset: p * 20 })}
        next={logs.length > 20}
      />
    </>
  );
}

export function Reports() {
  const { d, demo, hours } = useApp();
  const rows = d.services.filter((s) => s.performance.checks);
  const sorted = rows.slice().sort((a, b) => b.window_uptime - a.window_uptime);
  const slow = rows.slice().sort((a, b) => b.performance.ms - a.performance.ms);
  const stats = incidentStats(d.recent, d.start);
  const source = demo ? "Données simulées" : "Données réelles";
  function download() {
    csv("rapport-" + (demo ? "simulation" : "reel"), [
      ["Supervision", source, fullPeriods[hours], date(d.time)],
      ["Disponibilité (%)", d.uptime],
      ...Object.entries(stats),
      [],
      [
        "Service",
        "Disponibilité (%)",
        "Moyenne (ms)",
        "P95 (ms)",
        "Contrôles",
        "Échecs",
        "Incidents",
      ],
      ...sorted.map((s) => [
        s.name,
        s.window_uptime,
        s.performance.ms,
        s.performance.p95,
        s.performance.checks,
        s.performance.failures,
        d.recent.filter((i) => i.service_id === s.id).length,
      ]),
    ]);
  }
  return (
    <>
      <div className="toolbar">
        <b>
          {source} · {fullPeriods[hours]}
        </b>
        <button className="secondary ml-auto" onClick={() => window.print()}>
          <Printer />
          Imprimer
        </button>
        <button className="primary" disabled={!rows.length} onClick={download}>
          <Download />
          Exporter CSV
        </button>
      </div>
      <Summary values={{ "Disponibilité globale": pct(d.uptime), ...stats }} />
      <div className="two">
        {[sorted, slow].map((list, i) => (
          <section key={i} className="card panel stack">
            <h2>
              {i ? "Services les plus lents" : "Services les plus fiables"}
            </h2>
            {list.slice(0, 3).map((s) => (
              <div className="between" key={s.id}>
                <ServiceLink s={s} />
                <b>{i ? ms(s.performance.ms) : pct(s.window_uptime)}</b>
              </div>
            ))}
            {!list.length && <Empty />}
          </section>
        ))}
      </div>
      <div className="card">
        <h2 className="title">Comparaison des performances</h2>
        <Table
          headers={[
            "Service",
            "Disponibilité",
            "Moyenne",
            "P95",
            "Contrôles",
            "Échecs",
            "Incidents",
          ]}
          empty={!rows.length}
        >
          {sorted.map((s) => (
            <tr key={s.id}>
              <td>
                <ServiceLink s={s} />
              </td>
              <td>{pct(s.window_uptime)}</td>
              <td>{ms(s.performance.ms)}</td>
              <td>{ms(s.performance.p95)}</td>
              <td>{s.performance.checks}</td>
              <td>{s.performance.failures}</td>
              <td>{d.recent.filter((e) => e.service_id === s.id).length}</td>
            </tr>
          ))}
        </Table>
      </div>
      <TimeChart d={d} type="incidents" />
    </>
  );
}

export function Settings() {
  const {
    admin,
    settings,
    theme,
    toggleTheme,
    prefs,
    setPrefs,
    mutate,
    busy,
    open,
  } = useApp();
  return (
    <div className="two settings">
      <div className="stack">
        <form
          className="card panel stack"
          key={[settings.interval, settings.timeout, settings.threshold].join(
            "-",
          )}
          onSubmit={(e) => {
            e.preventDefault();
            const form = new FormData(e.target);
            mutate(
              "put",
              "/settings",
              Object.fromEntries([...form].map(([k, v]) => [k, +v])),
              "Configuration enregistrée",
            );
          }}
        >
          <h2>Paramètres de surveillance</h2>
          <label>
            Intervalle de contrôle
            <select
              name="interval"
              disabled={!admin}
              defaultValue={settings.interval}
            >
              <option value="30">30 secondes</option>
              <option value="60">60 secondes</option>
              <option value="300">5 minutes</option>
            </select>
          </label>
          <label>
            Délai maximal (secondes)
            <input
              name="timeout"
              type="number"
              required
              min="1"
              max="15"
              defaultValue={settings.timeout}
              disabled={!admin}
            />
          </label>
          <label>
            Seuil de latence (ms)
            <input
              name="threshold"
              type="number"
              required
              min="300"
              max="10000"
              defaultValue={settings.threshold}
              disabled={!admin}
            />
          </label>
          {admin ? (
            <button className="primary self-start" disabled={busy}>
              Enregistrer
            </button>
          ) : (
            <p className="muted">
              Seul un administrateur peut modifier ces paramètres.
            </p>
          )}
        </form>
        {admin && (
          <section className="card panel stack">
            <h2>Cibles HTTPS autorisées</h2>
            {settings.targets.map((t) => (
              <p className="break-all" key={t}>
                {t}
              </p>
            ))}
            <small>
              La liste est définie sur le serveur dans APPROVED_TARGETS.
            </small>
          </section>
        )}
      </div>
      <div className="stack">
        <section className="card panel stack">
          <h2>Préférences locales</h2>
          <label>
            Apparence
            <select value={theme} onChange={toggleTheme}>
              <option value="light">Clair</option>
              <option value="dark">Sombre</option>
            </select>
          </label>
          <h3>Notifications dans l’application</h3>
          {Object.entries({
            down: "Interruptions de service",
            slow: "Latences élevées",
            up: "Rétablissements",
          }).map(([k, v]) => (
            <label key={k} className="check">
              <input
                type="checkbox"
                checked={prefs[k]}
                onChange={(e) => setPrefs({ ...prefs, [k]: e.target.checked })}
              />
              {v}
            </label>
          ))}
        </section>
        {admin && (
          <section className="card panel stack">
            <h2>Démonstration</h2>
            <p className="muted">
              Recréez les dix services du campus et leurs 30 jours de mesures
              simulées. Les cibles réelles sont conservées.
            </p>
            <button
              className="secondary self-start"
              onClick={() => open("reset")}
            >
              <RotateCcw />
              Réinitialiser la démonstration
            </button>
          </section>
        )}
      </div>
    </div>
  );
}

export function Infrastructure() {
  const { infra } = useApp();
  return (
    <>
      <div className="service-grid">
        {[
          [Server, "Serveur FastAPI", infra.backend],
          [Database, "Base SQLite", infra.database],
          [Timer, "Planificateur", infra.scheduler],
        ].map(([Icon, label, ok]) => (
          <div key={label} className="card panel stack">
            <h2 className="flex gap-2 items-center">
              <Icon size={19} />
              {label}
            </h2>
            <Badge status={ok ? "up" : "down"} />
          </div>
        ))}
      </div>
      <section className="card panel stack">
        <h2>Informations d’exécution</h2>
        {[
          [Package, "Version", infra.version],
          [GitCommitHorizontal, "Commit Git", infra.commit],
          [Clock3, "Durée de fonctionnement", duration(infra.uptime * 1000)],
          [Timer, "Dernier déploiement", infra.deployed_at],
        ].map(([Icon, k, v]) => (
          <div key={k} className="between">
            <span className="flex items-center gap-2">
              <Icon size={16} />
              {k}
            </span>
            <b className="break-all">{v || "Non renseigné"}</b>
          </div>
        ))}
      </section>
      <div className="toolbar">
        {[
          ["/docs", "Swagger"],
          ["/metrics", "Métriques Prometheus"],
          ["/ready", "Disponibilité"],
        ].map(([path, label]) => (
          <a
            className="secondary"
            key={path}
            href={path}
            target="_blank"
            rel="noreferrer"
          >
            {label}
            <ExternalLink />
          </a>
        ))}
      </div>
    </>
  );
}
