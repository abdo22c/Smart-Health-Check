import { useState } from "react";
import {
  LayoutGrid,
  List,
  Plus,
  Play,
  Pause,
  Pencil,
  Trash2,
  Radio,
  ChevronLeft,
  FlaskConical,
} from "lucide-react";
import {
  ServiceLink,
  statusNames,
  ms,
  date,
  pct,
  Table,
  Badge,
  SearchField,
  PageButtons,
  Empty,
} from "./shared";
import { useApp, matches } from "./state";
import { Bars, History, TimeChart } from "./Dashboard";
import { IncidentRows, LogRows } from "./Pages";

function Actions({ s }) {
  const { admin, open, mutate, busy } = useApp();
  if (!admin) return null;
  const actions = [
    [
      "Vérifier maintenant",
      Radio,
      () => mutate("post", "/checks/" + s.id, null, "Contrôle effectué"),
      s.paused,
    ],
    [
      s.paused ? "Reprendre" : "Mettre en pause",
      s.paused ? Play : Pause,
      () =>
        mutate(
          "patch",
          "/services/" + s.id,
          { paused: !s.paused },
          s.paused ? "Surveillance reprise" : "Surveillance en pause",
        ),
    ],
    ["Modifier", Pencil, () => open("edit", s)],
    ["Supprimer", Trash2, () => open("delete", s)],
  ];
  return (
    <div className="actions">
      {actions.map(([label, Icon, fn, disabled]) => (
        <button
          key={label}
          className="icon"
          title={label}
          aria-label={label}
          onClick={fn}
          disabled={disabled || busy}
        >
          <Icon />
        </button>
      ))}
    </div>
  );
}

export function Monitoring() {
  const { d, routeId, admin, open } = useApp();
  const [q, setQ] = useState(""),
    [status, setStatus] = useState(routeId || ""),
    [sort, setSort] = useState("id"),
    [page, setPage] = useState(0),
    [grid, setGrid] = useState(() => window.innerWidth < 700);
  const rows = d.services.filter(
    (s) => (!status || s.status === status) && matches(s.name + " " + s.url, q),
  );
  rows.sort((a, b) =>
    sort === "name"
      ? a.name.localeCompare(b.name, "fr")
      : sort === "ms"
        ? b.ms - a.ms
        : sort === "id"
          ? a.id - b.id
          : (a.window_uptime ?? 101) - (b.window_uptime ?? 101),
  );
  const pages = Math.ceil(rows.length / 6),
    current = Math.max(0, Math.min(page, pages - 1)),
    list = rows.slice(current * 6, current * 6 + 6);
  function change(setter, v) {
    setter(v);
    setPage(0);
  }
  return (
    <>
      <div className="toolbar">
        <SearchField value={q} onChange={(v) => change(setQ, v)} />
        <select
          aria-label="Statut"
          value={status}
          onChange={(e) => change(setStatus, e.target.value)}
        >
          <option value="">Tous les états</option>
          {["up", "slow", "down", "paused", "pending"].map((k) => (
            <option key={k} value={k}>
              {statusNames[k]}
            </option>
          ))}
        </select>
        <select
          aria-label="Tri"
          value={sort}
          onChange={(e) => change(setSort, e.target.value)}
        >
          <option value="id">Ordre d’ajout</option>
          <option value="name">Nom A–Z</option>
          <option value="ms">Plus lents</option>
          <option value="uptime">Moins disponibles</option>
        </select>
        <div className="segmented ml-auto">
          {[List, LayoutGrid].map((Icon, i) => (
            <button
              key={i}
              aria-label={i ? "Vue grille" : "Vue tableau"}
              aria-pressed={grid === !!i}
              onClick={() => setGrid(!!i)}
            >
              <Icon />
            </button>
          ))}
        </div>
        {admin && (
          <button className="primary" onClick={() => open("add")}>
            <Plus />
            Ajouter un service
          </button>
        )}
      </div>
      {!rows.length ? (
        <div className="card">
          <Empty>
            {!d.total
              ? "Aucun service enregistré dans cette vue."
              : "Aucun résultat. Modifiez votre recherche ou vos filtres."}
          </Empty>
        </div>
      ) : grid ? (
        <div className="service-grid">
          {list.map((s) => (
            <section className="card panel stack" key={s.id}>
              <ServiceLink s={s} url />
              <div className="between">
                <Badge status={s.status} />
                <span>
                  HTTP {s.code ?? "—"} · {ms(s.ms)}
                </span>
              </div>
              <Bars s={s} d={d} />
              <div className="between">
                <span>Disponibilité</span>
                <b>{pct(s.window_uptime)}</b>
              </div>
              <p className="muted">
                {date(s.last)} · Toutes les {d.interval} s
              </p>
              <Actions s={s} />
            </section>
          ))}
        </div>
      ) : (
        <div className="card">
          <Table
            headers={[
              "Service",
              "État",
              "HTTP",
              "Réponse",
              "Disponibilité",
              "Dernier contrôle",
              ...(admin ? ["Actions"] : []),
            ]}
          >
            {list.map((s) => (
              <tr key={s.id}>
                <td>
                  <ServiceLink s={s} url />
                </td>
                <td>
                  <Badge status={s.status} />
                </td>
                <td>{s.code ?? "—"}</td>
                <td>{ms(s.ms)}</td>
                <td>
                  <div className="mini-history">
                    <b>{pct(s.window_uptime)}</b>
                    <Bars s={s} d={d} mini />
                  </div>
                </td>
                <td title={date(s.last)}>
                  {s.last ? date(s.last) : "—"}
                  <small>Intervalle · {d.interval} s</small>
                </td>
                {admin && (
                  <td>
                    <Actions s={s} />
                  </td>
                )}
              </tr>
            ))}
          </Table>
        </div>
      )}
      {!!rows.length && (
        <PageButtons page={current} setPage={setPage} count={pages} />
      )}
    </>
  );
}

export function Detail() {
  const { detail, admin, logs, settings, open } = useApp();
  const s = detail?.services[0];
  if (!s)
    return (
      <Empty>
        Service introuvable.{" "}
        <a href="#monitoring" className="link">
          Retour à la surveillance
        </a>
      </Empty>
    );
  const p = s.performance;
  return (
    <>
      <div className="toolbar">
        <a className="link" href="#monitoring">
          <ChevronLeft />
          Tous les services
        </a>
        <Badge status={s.status} />
        <div className="ml-auto">
          <Actions s={s} />
        </div>
        {s.demo && admin && !s.paused && (
          <button className="secondary" onClick={() => open("simulate", s)}>
            <FlaskConical />
            Simuler
          </button>
        )}
      </div>
      <div className="summary">
        {[
          ["Disponibilité", pct(p.uptime)],
          ["Moyenne", ms(p.ms)],
          ["Minimum", ms(p.minimum)],
          ["Maximum", ms(p.maximum)],
          ["P95", ms(p.p95)],
        ].map(([label, v]) => (
          <div className="card" key={label}>
            <small>{label}</small>
            <strong>{v}</strong>
          </div>
        ))}
      </div>
      <div className="board">
        <TimeChart d={detail} />
        <div className="card panel stack">
          <h2>Configuration</h2>
          <b className="break-all">GET · {s.url}</b>
          {Object.entries({
            "Dernier contrôle": date(s.last),
            "Code HTTP": s.code ?? "—",
            Intervalle: settings.interval + " s",
            "Délai maximal": settings.timeout + " s",
            "Seuil de latence": ms(settings.threshold),
          }).map(([k, v]) => (
            <div className="between" key={k}>
              <span className="muted">{k}</span>
              <b>{v}</b>
            </div>
          ))}
        </div>
      </div>
      <History d={detail} />
      <div className="two">
        <TimeChart type="checks" d={detail} />
        <TimeChart type="incidents" d={detail} />
      </div>
      <section className="card">
        <h2 className="title">Historique des incidents</h2>
        <IncidentRows rows={detail.recent} />
      </section>
      {admin && (
        <section className="card">
          <h2 className="title">Contrôles récents</h2>
          <LogRows rows={logs} />
        </section>
      )}
    </>
  );
}
