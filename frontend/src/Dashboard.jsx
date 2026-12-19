import { useState } from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  Activity,
  ArrowRight,
  ArrowDownRight,
  ArrowUpRight,
  CheckCircle2,
  CircleAlert,
  Timer,
  Server,
  TriangleAlert,
  Gauge,
  Minus,
  ShieldCheck,
} from "lucide-react";
import {
  Empty,
  ServiceLink,
  duration,
  pct,
  shortTime,
  date,
  statusNames,
} from "./shared";
import { useApp } from "./state";

const metrics = [
  [
    "uptime",
    "Disponibilité globale",
    Activity,
    "green",
    "Moyenne des disponibilités de chaque service",
  ],
  [
    "total",
    "Services surveillés",
    Server,
    "blue",
    "Nombre de services enregistrés",
  ],
  [
    "average",
    "Réponse moyenne",
    Timer,
    "violet",
    "Durée moyenne de tous les contrôles",
  ],
  [
    "open",
    "Incidents actifs",
    CircleAlert,
    "red",
    "Incidents ouverts à la fin de la période",
  ],
  [
    "rate",
    "Taux de réussite",
    ShieldCheck,
    "teal",
    "Pourcentage des contrôles réussis, tous services confondus",
  ],
  [
    "degraded",
    "Services dégradés",
    Gauge,
    "orange",
    "Services dont la dernière réponse est lente",
  ],
];
const tone = {
  up: "#10b981",
  slow: "#f59e0b",
  down: "#ef5357",
  paused: "#94a3b8",
  pending: "#8b80db",
};
function Spark({ values }) {
  const vals = values.filter((x) => x != null);
  if (vals.length < 2 || Math.max(...vals) === Math.min(...vals)) return null;
  const min = Math.min(...vals),
    range = Math.max(...vals) - min;
  const path = vals
    .map(
      (v, i) =>
        (i ? "L" : "M") +
        (i * 96) / (vals.length - 1) +
        " " +
        (27 - (23 * (v - min)) / range),
    )
    .join(" ");
  return (
    <svg className="spark" viewBox="0 0 96 30" aria-hidden="true">
      <path d={path + " L96 30 H0Z"} fill="currentColor" opacity=".08" />
      <path
        d={path}
        stroke="currentColor"
        strokeWidth="2"
        fill="none"
        strokeLinejoin="round"
      />
    </svg>
  );
}
function Metrics({ d }) {
  return (
    <div className="metrics">
      {metrics.map(([key, label, Icon, color, description]) => {
        const val = d[key],
          percent = ["uptime", "rate"].includes(key);
        const prev = d.previous?.[key];
        const delta =
          val == null || prev == null ? null : +(val - prev).toFixed(2);
        const good = ["average", "open", "degraded"].includes(key)
          ? delta < 0
          : delta > 0;
        const Trend =
          delta === 0 ? Minus : delta > 0 ? ArrowUpRight : ArrowDownRight;
        const field =
          { total: "active", average: "ms", rate: "uptime" }[key] || key;
        return (
          <div className={"card metric " + color} key={key} title={description}>
            <div className="flex items-center gap-2">
              <span className="tint">
                <Icon />
              </span>
              <h3>{label}</h3>
            </div>
            <div className="metric-value">
              <strong>
                {val == null
                  ? "—"
                  : val.toLocaleString("fr-FR", { maximumFractionDigits: 2 })}
                {val != null && (
                  <small>
                    {percent ? " %" : key === "average" ? " ms" : ""}
                  </small>
                )}
              </strong>
              <Spark values={d.series.map((b) => b[field])} />
            </div>
            <div className="change" title="Écart avec la période précédente">
              {delta === null ? (
                "Comparaison indisponible"
              ) : (
                <>
                  <b className={!delta ? "" : good ? "positive" : "negative"}>
                    <Trend />
                    {delta
                      ? Math.abs(delta).toLocaleString("fr-FR") +
                        (percent ? " pt" : key === "average" ? " ms" : "")
                      : "Stable"}
                  </b>
                  <span>vs période préc.</span>
                </>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

const tick = (t, day) =>
  day
    ? new Date(t).toLocaleDateString("fr-FR", {
        day: "numeric",
        month: "short",
      })
    : shortTime(t);
function ChartTip({ active, payload, label }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="chart-tip">
      <small>{date(label)}</small>
      {payload.map((p) => (
        <p key={p.name}>
          <i style={{ background: p.color }} />
          {p.name}{" "}
          <b>
            {p.value}
            {p.unit}
          </b>
        </p>
      ))}
    </div>
  );
}
export function TimeChart({ d, type = "response" }) {
  const isLine = type === "response",
    isChecks = type === "checks";
  const titles = {
    response: "Temps de réponse",
    checks: "Résultats des contrôles",
    incidents: "Incidents dans le temps",
  };
  const Graph = isLine ? AreaChart : BarChart;
  const live = d.services.filter((s) => !s.paused && s.last >= d.start);
  const latest = live.length
    ? Math.round(live.reduce((n, s) => n + s.ms, 0) / live.length)
    : null;
  const data =
    isLine && latest != null
      ? [...d.series.slice(0, -1), { ...d.series.at(-1), ms: latest }]
      : d.series;
  const count = isChecks
    ? d.checks
    : d.series.reduce((n, row) => n + row.incidents, 0);
  const long = d.time - d.start > 86400000;
  return (
    <section className="card panel chart-card">
      <div className="panel-head">
        <h2>{titles[type]}</h2>
        {isLine ? (
          <div className="legend">
            <i className="blue-dot" />
            Moyenne (ms)
          </div>
        ) : (
          <span className="muted">
            {count.toLocaleString("fr-FR")} au total
          </span>
        )}
      </div>
      <div className="chart">
        {!d.checks && (!count || isLine) ? (
          <Empty>Aucun contrôle sur cette période.</Empty>
        ) : (
          <ResponsiveContainer
            width="100%"
            height="100%"
            minWidth={0}
            initialDimension={{ width: 400, height: 190 }}
          >
            <Graph
              data={data}
              margin={{ top: 12, left: 0, right: 18, bottom: 0 }}
            >
              <defs>
                <linearGradient id="areaFill" x1="0" y1="0" x2="0" y2="1">
                  <stop stopColor="#438cff" stopOpacity=".26" />
                  <stop offset="1" stopColor="#438cff" stopOpacity=".02" />
                </linearGradient>
              </defs>
              <CartesianGrid
                vertical={false}
                stroke="var(--line)"
                strokeDasharray="4 4"
              />
              <XAxis
                tick={{ fill: "var(--muted)" }}
                dataKey="time"
                tickFormatter={(t) => tick(t, long)}
                tickMargin={10}
                minTickGap={26}
                axisLine={false}
                tickLine={false}
                interval="preserveStartEnd"
              />
              <YAxis
                tick={{ fill: "var(--muted)" }}
                width={45}
                tickMargin={7}
                axisLine={false}
                tickLine={false}
                allowDecimals={false}
              />
              <Tooltip
                content={<ChartTip />}
                cursor={
                  isLine
                    ? { stroke: "#8fb2fe", strokeDasharray: "3 3" }
                    : { fill: "var(--hover)" }
                }
              />
              {isLine ? (
                <Area
                  type="monotone"
                  dataKey="ms"
                  name="Réponse"
                  unit=" ms"
                  stroke="var(--primary)"
                  fill="url(#areaFill)"
                  strokeWidth={2.5}
                  isAnimationActive={false}
                  dot={(p) =>
                    p.payload.ms != null &&
                    (p.index === data.length - 1 ||
                      (data[p.index - 1]?.ms == null &&
                        data[p.index + 1]?.ms == null)) ? (
                      <circle
                        key={p.index}
                        cx={p.cx}
                        cy={p.cy}
                        r={4}
                        fill="var(--primary)"
                        stroke="var(--card)"
                        strokeWidth={1.5}
                      />
                    ) : (
                      <g key={p.index} />
                    )
                  }
                />
              ) : isChecks ? (
                <>
                  <Bar
                    dataKey="success"
                    name="Réussis"
                    stackId="total"
                    fill={tone.up}
                    isAnimationActive={false}
                  />
                  <Bar
                    dataKey="failures"
                    name="Échecs"
                    stackId="total"
                    fill={tone.down}
                    minPointSize={(value) => (value > 0 ? 2 : 0)}
                    isAnimationActive={false}
                  />
                </>
              ) : (
                <Bar
                  dataKey="incidents"
                  name="Nouveaux incidents"
                  fill="#fa8962"
                  radius={[4, 4, 0, 0]}
                  isAnimationActive={false}
                />
              )}
            </Graph>
          </ResponsiveContainer>
        )}
      </div>
      {!isLine && (
        <div className="legend">
          {isChecks ? (
            <>
              <i className="up" />
              {(d.checks - d.failed).toLocaleString("fr-FR")} réussis
              <i className="down" />
              {d.failed} échecs
            </>
          ) : (
            <>
              <i className="slow" />
              Ouvertures par intervalle
            </>
          )}
        </div>
      )}
    </section>
  );
}

function Distribution({ d }) {
  const items = Object.entries(tone).map(([key, color]) => ({
    key,
    color,
    name: statusNames[key],
    value: d.services.filter((s) => s.status === key).length,
  }));
  const [hover, setHover] = useState(null);
  return (
    <section className="card panel distribution">
      <div className="panel-head">
        <h2>État des services</h2>
        <a
          className="link"
          href="#monitoring"
          aria-label="Afficher les services"
        >
          <ArrowRight />
        </a>
      </div>
      {d.total ? (
        <div className="split">
          <div className="wheel">
            <ResponsiveContainer
              width="100%"
              height="100%"
              initialDimension={{ width: 150, height: 150 }}
            >
              <PieChart>
                <Pie
                  data={items.filter((x) => x.value)}
                  dataKey="value"
                  innerRadius="73%"
                  outerRadius="97%"
                  startAngle={90}
                  endAngle={-270}
                  paddingAngle={2}
                  cornerRadius={4}
                  stroke="none"
                  isAnimationActive={false}
                  onMouseEnter={(r) => setHover(r.payload)}
                  onMouseLeave={() => setHover(null)}
                >
                  {items
                    .filter((x) => x.value)
                    .map((x) => (
                      <Cell key={x.key} fill={x.color} />
                    ))}
                </Pie>
              </PieChart>
            </ResponsiveContainer>
            <div>
              <strong>{hover?.value ?? d.total}</strong>
              <small>{hover?.name || "Services"}</small>
            </div>
          </div>
          <div className="distribution-key">
            {items.map((x) => (
              <a
                key={x.key}
                href={"#monitoring/" + x.key}
                onMouseEnter={() => setHover(x)}
                onMouseLeave={() => setHover(null)}
              >
                <i className={x.key} />
                {x.name}
                <b>{x.value}</b>
              </a>
            ))}
          </div>
        </div>
      ) : (
        <Empty>Aucun service enregistré.</Empty>
      )}
    </section>
  );
}

export function Bars({ s, d, mini = false }) {
  const [tip, setTip] = useState(null);
  const width = (d.time - d.start) / s.bars.length;
  return (
    <div
      className={"uptime " + (mini ? "mini" : "")}
      aria-label={"Historique de " + s.name}
      tabIndex="0"
      onMouseLeave={() => setTip(null)}
      onBlur={() => setTip(null)}
      onKeyDown={(e) => {
        if (["ArrowLeft", "ArrowRight"].includes(e.key))
          setTip(
            Math.max(
              0,
              Math.min(
                s.bars.length - 1,
                (tip ?? s.bars.length) + (e.key === "ArrowLeft" ? -1 : 1),
              ),
            ),
          );
        if (e.key === "Escape") setTip(null);
      }}
    >
      {s.bars.map((k, i) => (
        <i
          className={k}
          key={i}
          onMouseEnter={() => setTip(i)}
          onClick={() => setTip(i)}
        />
      ))}
      <i
        className={"current-bar " + s.status}
        title={"État actuel · " + statusNames[s.status]}
        onMouseEnter={() => setTip(null)}
      />
      {tip != null && (
        <span
          role="tooltip"
          style={{
            left: Math.min(72, Math.max(28, (tip / s.bars.length) * 100)) + "%",
          }}
        >
          {date(d.start + (tip + 1) * width)} · {statusNames[s.bars[tip]]}
        </span>
      )}
    </div>
  );
}
export function BarLegend() {
  return (
    <div className="legend">
      {["up", "slow", "down", "empty"].map((k) => (
        <span key={k}>
          <i className={k} />
          {statusNames[k]}
        </span>
      ))}
    </div>
  );
}
export function History({ d, publicView = false }) {
  return (
    <section className="card panel history">
      <div className="panel-head">
        <h2>Historique de disponibilité</h2>
        {publicView ? (
          <span className="muted">30 jours</span>
        ) : (
          <a className="link" href="#monitoring">
            Tout voir <ArrowRight />
          </a>
        )}
      </div>
      {d.services.map((s, i) => (
        <div className="history-row" key={i}>
          {publicView ? <span>{s.name}</span> : <ServiceLink s={s} />}
          <Bars s={s} d={d} />
          <b>{pct(s.window_uptime)}</b>
        </div>
      ))}
      {!d.services.length && <Empty>Aucun service à afficher.</Empty>}
      <BarLegend />
    </section>
  );
}
export function Recent({ events, compact = false }) {
  return (
    <div className="events">
      {events.slice(0, compact ? 10 : 5).map((e) => (
        <a className="event" key={e.id} href={"#incidents/" + e.id}>
          <span className={"tint " + (e.end ? "green" : "red")}>
            {e.end ? <CheckCircle2 /> : <TriangleAlert />}
          </span>
          <span className="min-w-0">
            <b>{e.name}</b>
            <small>
              {e.end
                ? "Résolu en " + duration(e.duration)
                : "En cours depuis " + duration(e.duration)}
            </small>
          </span>
          <time title={date(e.start)}>
            {Date.now() - e.start > 86400000
              ? tick(e.start, true)
              : shortTime(e.start)}
          </time>
        </a>
      ))}
      {!events.length && <Empty>Aucun incident sur cette période.</Empty>}
    </div>
  );
}
export default function Dashboard() {
  const { d } = useApp();
  return (
    <>
      <Metrics d={d} />
      <div className="board">
        <TimeChart d={d} />
        <Distribution d={d} />
      </div>
      <div className="board">
        <History d={d} />
        <section className="card panel">
          <div className="panel-head">
            <h2>Incidents récents</h2>
            <a className="link" href="#incidents">
              Tout voir <ArrowRight />
            </a>
          </div>
          <Recent events={d.recent} />
        </section>
      </div>
      <div className="two">
        <TimeChart d={d} type="checks" />
        <TimeChart d={d} type="incidents" />
      </div>
    </>
  );
}
