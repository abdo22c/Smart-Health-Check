import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  CircleAlert,
  Clock3,
  Server,
} from "lucide-react";
import {
  Badge,
  Empty,
  ServiceIcon,
  duration,
  ms,
  pct,
  shortTime,
  statusNames,
} from "./shared";

function Metric({ label, value, unit, icon: Icon, color, values, note }) {
  const data = values.filter((v) => v != null);
  const min = Math.min(...data),
    max = Math.max(...data);
  const points = data.map((v, i) => [
    (i * 98) / (data.length - 1),
    28 - (23 * (v - min)) / (max - min || 1),
  ]);
  const path = points
    .map(([x, y], i) => (i === 0 ? "M0 " + y : "L" + x + " " + y))
    .join(" ");
  return (
    <article className="card metric">
      <div className="flex items-center gap-2.5">
        <span className={"iconbox " + color}>
          <Icon size={19} />
        </span>
        <h3>{label}</h3>
      </div>
      <div className="flex items-end justify-between gap-1 mt-3">
        <strong>
          {value}
          <small>{unit}</small>
        </strong>
        {data.length > 1 && (
          <svg
            viewBox="0 0 100 36"
            className={"spark " + color}
            aria-hidden="true"
          >
            <defs>
              <linearGradient id={color} x1="0" y1="0" x2="0" y2="1">
                <stop stopColor="currentColor" stopOpacity=".20" />
                <stop offset="1" stopColor="currentColor" stopOpacity=".01" />
              </linearGradient>
            </defs>
            <path d={path + " L98 36 L0 36Z"} fill={"url(#" + color + ")"} />
            <path
              d={path}
              stroke="currentColor"
              strokeWidth="2"
              strokeLinejoin="round"
              fill="none"
            />
          </svg>
        )}
      </div>
      <div className="note">{note}</div>
    </article>
  );
}

function ResponseChart({ series }) {
  return (
    <article className="card panel">
      <h2>
        Temps de réponse <span className="subunit">(ms)</span>
      </h2>
      <div className="chart">
        {!series.some((x) => x.ms != null) ? (
          <Empty>Aucune mesure sur cette période.</Empty>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart
              data={series}
              margin={{ top: 10, left: -14, right: 20, bottom: 0 }}
            >
              <defs>
                <linearGradient id="area" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0" stopColor="#3b82f6" stopOpacity=".23" />
                  <stop offset="1" stopColor="#3b82f6" stopOpacity=".015" />
                </linearGradient>
              </defs>
              <CartesianGrid
                vertical={false}
                stroke="#e4e9f1"
                strokeDasharray="4 4"
              />
              <XAxis
                dataKey="time"
                tickFormatter={shortTime}
                ticks={[0, 12, 24, 36, 48, 59].map((i) => series[i].time)}
                tickMargin={10}
                axisLine={false}
                tickLine={false}
              />
              <YAxis
                width={53}
                tickMargin={5}
                axisLine={false}
                tickLine={false}
                allowDecimals={false}
              />
              <Tooltip
                labelFormatter={shortTime}
                formatter={(v) => [ms(v), "Réponse"]}
                contentStyle={{ borderRadius: 10, borderColor: "#e2e8f0" }}
              />
              <Area
                type="monotone"
                dataKey="ms"
                stroke="#2563eb"
                strokeWidth={2.5}
                isAnimationActive={false}
                fill="url(#area)"
                dot={({ cx, cy, index, payload }) =>
                  payload.ms != null &&
                  (index === 59 ||
                    (series[index - 1]?.ms == null &&
                      series[index + 1]?.ms == null)) ? (
                    <circle
                      key={index}
                      cx={cx}
                      cy={cy}
                      r={4}
                      stroke="white"
                      strokeWidth={1.5}
                      fill="#2563eb"
                    />
                  ) : (
                    <g key={index} />
                  )
                }
              />
            </AreaChart>
          </ResponsiveContainer>
        )}
      </div>
    </article>
  );
}

function History({ services, series }) {
  return (
    <article className="card panel history">
      <h2>Historique de disponibilité</h2>
      <div className="bars">
        {services.map((s) => (
          <div key={s.id} className="barrow">
            <span title={s.name} className="truncate">
              {s.name
                .replace(/^Service (de )?/, "")
                .replace(/^Plateforme /, "")
                .replace("universitaire", "univ.")}
            </span>
            <div className="flex gap-[2px]">
              {s.bars.map((status, i) => (
                <i
                  key={i}
                  className={status}
                  title={
                    s.name +
                    " · " +
                    shortTime(series[i].time) +
                    " · " +
                    statusNames[status]
                  }
                />
              ))}
            </div>
            <b>{pct(s.window_uptime)}</b>
          </div>
        ))}
        {!services.length && <Empty />}
      </div>
      <div className="legend">
        {["up", "slow", "down", "empty"].map((k) => (
          <span key={k}>
            <i className={k} />
            {statusNames[k]}
          </span>
        ))}
      </div>
    </article>
  );
}

function Section({ title, onClick, children }) {
  return (
    <section className="card overflow-hidden">
      <div className="panel-heading">
        <h2>{title}</h2>
        <button className="link" onClick={onClick}>
          Voir tout <ArrowRight size={15} />
        </button>
      </div>
      {children}
    </section>
  );
}

export default function Dashboard({ data: d, go, hours, onService }) {
  const online = d.services.filter((s) =>
    ["up", "slow"].includes(s.status),
  ).length;
  const available = d.uptime != null;
  return (
    <>
      <div className="metrics">
        <Metric
          label="Disponibilité globale"
          value={available ? pct(d.uptime).split(" ")[0] : "—"}
          unit={available ? " %" : ""}
          icon={Activity}
          color="green"
          values={d.series.map((r) => r.uptime)}
          note={
            hours === 1
              ? "Sur la dernière heure"
              : "Sur les " + hours + " dernières heures"
          }
        />
        <Metric
          label="Services surveillés"
          value={d.total}
          icon={Server}
          color="blue"
          values={d.series.map((r) => (r.active ? r.online : null))}
          note={
            <>
              <b className="text-emerald-600">{online} en ligne</b> sur{" "}
              {d.total} services
            </>
          }
        />
        <Metric
          label="Temps de réponse moyen"
          value={d.average ?? "—"}
          unit={d.average != null ? " ms" : ""}
          icon={Clock3}
          color="violet"
          values={d.series.map((r) => r.ms)}
          note="Dernières mesures"
        />
        <Metric
          label="Incidents"
          value={d.incident_count}
          icon={AlertTriangle}
          color="orange"
          values={d.series.map((r) => r.failures)}
          note={
            <>
              <b className={d.open ? "text-red-500" : ""}>{d.open} en cours</b>{" "}
              · {d.incident_count - d.open} résolu
              {d.incident_count - d.open !== 1 ? "s" : ""}
            </>
          }
        />
      </div>
      <div className="graphs">
        <ResponseChart series={d.series} />
        <History services={d.services} series={d.series} />
      </div>
      <div className="lower">
        <Section title="État des services" onClick={() => go("monitoring")}>
          <div className="overflow-x-auto">
            <table>
              <thead>
                <tr>
                  <th>Service</th>
                  <th>Statut</th>
                  <th>Réponse</th>
                  <th>Disponibilité</th>
                </tr>
              </thead>
              <tbody>
                {d.services.map((s) => (
                  <tr key={s.id}>
                    <td>
                      <button className="service" onClick={() => onService(s)}>
                        <ServiceIcon service={s} />
                        {s.name}
                      </button>
                    </td>
                    <td>
                      <Badge status={s.status} />
                    </td>
                    <td>{ms(s.ms)}</td>
                    <td>{pct(s.window_uptime)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!d.total && (
            <Empty>Ajoutez une cible dans Surveillance pour commencer.</Empty>
          )}
        </Section>
        <Section title="Incidents récents" onClick={() => go("incidents")}>
          {d.recent.slice(0, 3).map((row) => (
            <button
              className="event"
              key={row.id}
              onClick={() => go("incidents")}
            >
              <span className={"iconbox " + (row.end ? "green" : "red")}>
                {row.end ? (
                  <CheckCircle2 size={17} />
                ) : (
                  <CircleAlert size={17} />
                )}
              </span>
              <span className="min-w-0">
                <b className="truncate block">{row.name}</b>
                <span className="block text-xs text-slate-500 mt-1">
                  {row.end
                    ? "Résolu en " + duration(row.duration)
                    : "Indisponible depuis " + duration(row.duration)}
                </span>
              </span>
              <span className="ml-auto text-xs text-slate-500 shrink-0">
                {shortTime(row.start)}
              </span>
            </button>
          ))}
          {!d.recent.length && <Empty>Aucun incident sur cette période.</Empty>}
        </Section>
      </div>
    </>
  );
}
