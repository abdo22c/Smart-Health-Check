import { useEffect, useState } from "react";
import {
  ArrowRight,
  CheckCircle2,
  CircleAlert,
  Eye,
  EyeOff,
  Sun,
  Moon,
  LockKeyhole,
} from "lucide-react";
import { api, responseError } from "./state";
import { Brand, date, time, Badge, Empty, pct, Skeleton } from "./shared";
import { Bars, BarLegend } from "./Dashboard";

export function ThemeButton({ theme, toggleTheme }) {
  const Icon = theme === "dark" ? Sun : Moon;
  return (
    <button
      className="icon"
      title={theme === "dark" ? "Mode clair" : "Mode sombre"}
      aria-label="Changer de thème"
      onClick={toggleTheme}
    >
      <Icon />
    </button>
  );
}
export function Login({ theme, toggleTheme }) {
  const [role, set] = useState("admin"),
    [show, reveal] = useState(false),
    [busy, wait] = useState(false),
    [error, warn] = useState(""),
    [configured, options] = useState([]);
  useEffect(() => {
    api
      .get("/session")
      .then((r) => options(r.data.configured))
      .catch(() => sessionStorage.removeItem("shc-session"));
  }, []);
  async function submit(e) {
    e.preventDefault();
    wait(true);
    warn("");
    try {
      const { data } = await api.post("/login", {
        role,
        password: e.target.password.value,
      });
      sessionStorage.setItem("shc-session", data.token);
      location.replace("/" + (location.hash === "#demo" ? "#demo" : ""));
    } catch (e) {
      warn(responseError(e));
      wait(false);
    }
  }
  return (
    <div className="login">
      <div className="art">
        <Brand />
        <svg viewBox="0 0 620 350" fill="none" aria-hidden="true">
          <defs>
            <pattern
              id="lattice"
              width="26"
              height="26"
              patternUnits="userSpaceOnUse"
            >
              <circle cx="5" cy="5" r="1" fill="#87acff" opacity=".43" />
            </pattern>
          </defs>
          <rect width="620" height="350" fill="url(#lattice)" />
          {Array.from({ length: 13 }, (_, i) => (
            <path
              key={i}
              d={
                "M0 " +
                (190 + i * 4) +
                " Q80 95 151 " +
                (161 + i * 6) +
                " T282 " +
                (120 + i * 9) +
                " T413 " +
                (155 + i * 5) +
                " T570 " +
                (89 + i * 11) +
                " L630 " +
                (112 + i * 10)
              }
              stroke="#578cfa"
              opacity=".38"
            />
          ))}
          <path
            d="M0 173h99l31 -48 48 90 40 -42h54l31 -113 44 210 46 -126 19 29h208"
            stroke="#79dffc"
            strokeWidth="4"
            strokeLinejoin="round"
          />
          {[99, 218, 412, 557].map((x) => (
            <g key={x}>
              <circle cx={x} cy="173" r="14" fill="#3886ff" fillOpacity=".5" />
              <circle cx={x} cy="173" r="6" fill="white" />
            </g>
          ))}
        </svg>
        <div>
          <h1>
            La santé de vos services,
            <br />
            en un coup d’œil.
          </h1>
          <p>
            Surveillez les applications du campus et suivez chaque incident
            jusqu’au rétablissement.
          </p>
        </div>
      </div>
      <div className="login-body">
        <ThemeButton {...{ theme, toggleTheme }} />
        <form className="stack" onSubmit={submit}>
          <Brand />
          <h1>Connexion</h1>
          <p className="muted">Accédez à votre espace de supervision.</p>
          <label>
            Rôle
            <select
              value={role}
              onChange={(e) => {
                set(e.target.value);
                warn("");
              }}
            >
              <option value="admin">Administrateur</option>
              <option value="observer">Observateur</option>
            </select>
          </label>
          <label>
            Mot de passe
            <div className="password">
              <input
                name="password"
                autoComplete="current-password"
                required
                maxLength="256"
                type={show ? "text" : "password"}
                placeholder="Votre mot de passe"
              />
              <button
                type="button"
                aria-label="Afficher ou masquer le mot de passe"
                className="icon"
                onClick={() => reveal(!show)}
              >
                {show ? <EyeOff /> : <Eye />}
              </button>
            </div>
          </label>
          {error && (
            <p role="alert" className="negative">
              {error}
            </p>
          )}
          {!configured.includes(role) && (
            <small>
              Ce rôle est désactivé. Configurez{" "}
              {role === "admin" ? "ADMIN_PASSWORD" : "OBSERVER_PASSWORD"} sur le
              serveur ou consultez la démo.
            </small>
          )}
          <button
            className="primary"
            disabled={busy || !configured.includes(role)}
          >
            <LockKeyhole />
            {busy ? "Connexion…" : "Se connecter"}
          </button>
          <a
            className="secondary"
            href="/"
            onClick={() => sessionStorage.removeItem("shc-session")}
          >
            Explorer la démo en lecture seule
            <ArrowRight />
          </a>
          <a className="link" href="/status">
            Voir la page de statut
          </a>
        </form>
      </div>
    </div>
  );
}

export function PublicStatus({ theme, toggleTheme }) {
  const [demo, setDemo] = useState(
      new URLSearchParams(location.search).get("source") !== "real",
    ),
    [info, set] = useState(null),
    [error, warn] = useState(false);
  useEffect(() => {
    let alive = true;
    async function load() {
      try {
        const { data } = await api.get("/status", { params: { demo } });
        if (alive) {
          set(data);
          warn(false);
        }
      } catch {
        if (alive) warn(true);
      }
    }
    load();
    const poll = setInterval(load, 15000);
    return () => {
      alive = false;
      clearInterval(poll);
    };
  }, [demo]);
  const down = info?.services.some((s) => s.status === "down"),
    slow = info?.services.some((s) => s.status === "slow");
  const ok =
    info?.services.length && info.services.every((s) => s.status === "up");
  const Icon = ok ? CheckCircle2 : CircleAlert;
  return (
    <main className="public">
      <div className="toolbar">
        <Brand />
        <div className="ml-auto" />
        <ThemeButton {...{ theme, toggleTheme }} />
      </div>
      <div className="toolbar">
        <h1>État des services</h1>
        <select
          aria-label="Source"
          value={String(demo)}
          onChange={(e) => {
            set(null);
            setDemo(e.target.value === "true");
          }}
        >
          <option value="true">Données simulées</option>
          <option value="false">Données réelles</option>
        </select>
      </div>
      {error && (
        <p role="alert" className="negative">
          Mise à jour impossible. Nouvelle tentative dans 15 secondes.
        </p>
      )}
      {!info && !error && <Skeleton />}
      {info && (
        <>
          <div className={"banner " + (ok ? "green" : down ? "red" : "orange")}>
            <Icon size={26} />
            <div>
              <h2>
                {ok
                  ? "Tous les services sont opérationnels"
                  : down
                    ? "Interruption partielle des services"
                    : slow
                      ? "Performances dégradées"
                      : info.services.length
                        ? "Surveillance partielle"
                        : "Aucun service publié"}
              </h2>
              <small>
                {demo ? "Simulation universitaire" : "Mesures réelles"} · Mise à
                jour à {time(info.time)}
              </small>
            </div>
          </div>
          {!!info.services.length && (
            <div className="card panel stack">
              <div className="between">
                <h2>Disponibilité</h2>
                <small>30 derniers jours</small>
              </div>
              {info.services.map((s, i) => (
                <div className="public-row" key={i}>
                  <div className="between">
                    <b>{s.name}</b>
                    <Badge status={s.status} />
                  </div>
                  <Bars d={info} s={s} />
                  <div className="between">
                    <small>Il y a 30 jours</small>
                    <small>{pct(s.window_uptime)}</small>
                    <small>Maintenant</small>
                  </div>
                </div>
              ))}
              <BarLegend />
            </div>
          )}
          <section className="card panel stack">
            <h2>Incidents récents</h2>
            {info.recent.map((e, i) => (
              <div className="between" key={i}>
                <div>
                  <b>{e.name}</b>
                  <small>
                    {date(e.start)}
                    {e.end ? " – " + date(e.end) : ""}
                  </small>
                </div>
                <Badge status={e.status} />
              </div>
            ))}
            {!info.recent.length && <Empty>Aucun incident publié.</Empty>}
          </section>
        </>
      )}
      <a className="link" href="/">
        Accéder au tableau de bord <ArrowRight />
      </a>
    </main>
  );
}
