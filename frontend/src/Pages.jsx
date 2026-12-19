import { useState } from "react";
import {
  Pencil,
  Plus,
  Pause,
  Play,
  Trash2,
  Radio,
  Search,
  RotateCcw,
  ExternalLink,
} from "lucide-react";
import {
  Badge,
  Empty,
  ServiceIcon,
  date,
  duration,
  ms,
  pct,
  statusNames,
} from "./shared";

function Grid({ headers, children }) {
  return (
    <div className="card overflow-x-auto">
      <table className="full">
        <thead>
          <tr>
            {headers.map((h) => (
              <th key={h}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
      {!children.length && <Empty />}
    </div>
  );
}

export function Monitoring({ services, open, manage, demo }) {
  const [q, setQ] = useState("");
  const results = services.filter((s) =>
    (s.name + " " + s.url).toLowerCase().includes(q.toLowerCase()),
  );
  return (
    <>
      <div className="toolbar">
        <div className="search">
          <Search size={16} />
          <input
            placeholder="Rechercher un service"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
        <button className="primary" onClick={() => manage("add")}>
          <Plus />
          Ajouter un service
        </button>
      </div>
      {demo && (
        <p className="muted">
          Les services de démonstration sont simulés. Les nouvelles cibles
          approuvées apparaîtront dans la vue réelle.
        </p>
      )}
      <Grid
        headers={[
          "Service et URL",
          "Statut",
          "HTTP",
          "Réponse",
          "Disponibilité",
          "Dernier contrôle",
          "Actions",
        ]}
      >
        {results.map((s) => (
          <tr key={s.id}>
            <td>
              <button
                className="service text-left"
                onClick={() => open("detail", s)}
              >
                <ServiceIcon service={s} />
                <span>
                  {s.name}
                  <span className="block text-xs font-normal text-slate-500 mt-1">
                    {s.url}
                  </span>
                </span>
              </button>
            </td>
            <td>
              <Badge status={s.status} />
            </td>
            <td>{s.code ?? "—"}</td>
            <td>{ms(s.ms)}</td>
            <td>{pct(s.uptime)}</td>
            <td>{date(s.last)}</td>
            <td>
              <div className="flex">
                <button
                  className="icon"
                  title="Vérifier maintenant"
                  aria-label="Vérifier maintenant"
                  disabled={s.paused}
                  onClick={() => manage("check", s)}
                >
                  <Radio />
                </button>
                <button
                  className="icon"
                  title={s.paused ? "Reprendre" : "Mettre en pause"}
                  aria-label={s.paused ? "Reprendre" : "Mettre en pause"}
                  onClick={() => manage("pause", s)}
                >
                  {s.paused ? <Play /> : <Pause />}
                </button>
                <button
                  className="icon"
                  title="Modifier"
                  aria-label="Modifier"
                  onClick={() => manage("edit", s)}
                >
                  <Pencil />
                </button>
                <button
                  className="icon hover:text-red-500"
                  title="Supprimer"
                  aria-label="Supprimer"
                  onClick={() => manage("delete", s)}
                >
                  <Trash2 />
                </button>
              </div>
            </td>
          </tr>
        ))}
      </Grid>
    </>
  );
}

export function Incidents({ events }) {
  const [state, setState] = useState("");
  return (
    <>
      <div className="toolbar">
        <select aria-label="Statut" onChange={(e) => setState(e.target.value)}>
          <option value="">Tous les incidents</option>
          <option value="open">En cours</option>
          <option value="resolved">Résolus</option>
        </select>
      </div>
      <Grid
        headers={[
          "Service",
          "Début",
          "Rétablissement",
          "Durée",
          "Statut",
          "Erreur",
        ]}
      >
        {events
          .filter((e) => !state || state === e.status)
          .map((e) => (
            <tr key={e.id}>
              <td className="font-medium">{e.name}</td>
              <td>{date(e.start)}</td>
              <td>{date(e.end)}</td>
              <td>{duration(e.duration)}</td>
              <td>
                <Badge status={e.status} />
              </td>
              <td>{e.error}</td>
            </tr>
          ))}
      </Grid>
    </>
  );
}

export function Logs({ logs, filters, setFilters }) {
  const update = (values) => setFilters({ ...filters, offset: 0, ...values });
  return (
    <>
      <div className="toolbar">
        <div className="search">
          <Search size={16} />
          <input
            placeholder="Rechercher un service"
            value={filters.q}
            onChange={(e) => update({ q: e.target.value })}
          />
        </div>
        <select
          aria-label="Résultat"
          value={filters.status}
          onChange={(e) => update({ status: e.target.value })}
        >
          <option value="">Tous les résultats</option>
          {["up", "down", "slow"].map((k) => (
            <option value={k} key={k}>
              {statusNames[k]}
            </option>
          ))}
        </select>
      </div>
      <Grid
        headers={[
          "Horodatage",
          "Service",
          "HTTP",
          "Temps de réponse",
          "Résultat",
          "Détail",
        ]}
      >
        {logs.slice(0, 25).map((l) => (
          <tr key={l.id}>
            <td>{date(l.time)}</td>
            <td className="font-medium">{l.name}</td>
            <td>{l.code ?? "—"}</td>
            <td>{ms(l.ms)}</td>
            <td>
              <Badge status={l.status} />
            </td>
            <td>{l.error || "—"}</td>
          </tr>
        ))}
      </Grid>
      <div className="flex items-center justify-end gap-3">
        <button
          className="secondary"
          disabled={!filters.offset}
          onClick={() => update({ offset: filters.offset - 25 })}
        >
          Précédent
        </button>
        Page {filters.offset / 25 + 1}
        <button
          className="secondary"
          disabled={logs.length < 26}
          onClick={() => update({ offset: filters.offset + 25 })}
        >
          Suivant
        </button>
      </div>
    </>
  );
}

export function Settings({ config, manage, admin }) {
  return (
    <div className="grid gap-5 max-w-3xl">
      <section className="card panel space-y-4">
        <h2>Intervalle de surveillance</h2>
        <p className="muted">
          Fréquence des vérifications automatiques pour tous les services
          actifs.
        </p>
        <div className="flex gap-3 flex-wrap">
          {[30, 60, 300].map((n) => (
            <button
              key={n}
              className={n === config.interval ? "primary" : "secondary"}
              aria-pressed={n === config.interval}
              onClick={() => manage("interval", n)}
            >
              {n === 300 ? "5 minutes" : n + " secondes"}
            </button>
          ))}
        </div>
      </section>
      <section className="card panel space-y-4">
        <h2>Données de démonstration</h2>
        <p className="muted">
          Recréez les cinq services et leur historique simulé. Les mesures
          réelles seront conservées.
        </p>
        <button className="secondary" onClick={() => manage("reset")}>
          <RotateCcw />
          Réinitialiser la démo
        </button>
      </section>
      <section className="card panel space-y-4">
        <h2>Administration</h2>
        <p className="muted">
          {admin
            ? "Vous pouvez modifier la configuration."
            : "La consultation est publique. Les modifications nécessitent un mot de passe administrateur."}
        </p>
        <button
          className="secondary"
          onClick={() => manage(admin ? "logout" : "login")}
        >
          {admin ? "Se déconnecter" : "Accès administrateur"}
        </button>
        <h3 className="font-semibold">Cibles HTTPS autorisées</h3>
        <ul>
          {config.targets.map((t) => (
            <li key={t} className="muted break-all">
              {t}
            </li>
          ))}
        </ul>
        <a className="link" href="/docs" target="_blank" rel="noreferrer">
          Documentation Swagger <ExternalLink size={15} />
        </a>
      </section>
    </div>
  );
}
