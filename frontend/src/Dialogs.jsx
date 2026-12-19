import { useState } from "react";
import {
  CircleOff,
  Timer,
  CheckCircle2,
  FileWarning,
  RotateCcw,
  LockKeyhole,
  ChevronRight,
} from "lucide-react";
import {
  Modal,
  ServiceIcon,
  Badge,
  date,
  duration,
  SearchField,
  Empty,
} from "./shared";
import { useApp, matches } from "./state";

export function Simulator({ initial }) {
  const { d, admin, mutate, open, busy } = useApp();
  const choices = d.services.filter((s) => s.demo && !s.paused);
  const [sid, setSid] = useState(
    initial?.id ||
      Number(sessionStorage.getItem("sim-service")) ||
      choices.find((s) => s.status === "down")?.id ||
      choices[0]?.id,
  );
  const selected = choices.find((s) => s.id === sid) || choices[0];
  return (
    <div className="stack">
      <p className="muted">
        Données simulées uniquement. Le scénario reste actif jusqu’au prochain
        changement.
      </p>
      {selected ? (
        <>
          <label>
            Service du campus
            <select
              value={selected.id}
              onChange={(e) => {
                setSid(+e.target.value);
                sessionStorage.setItem("sim-service", e.target.value);
              }}
            >
              {choices.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
          <div className="between">
            <span>État actuel</span>
            <Badge status={selected.status} />
          </div>
          <fieldset className="scenarios" disabled={!admin || busy}>
            {[
              [
                "down",
                "Simuler une panne",
                CircleOff,
                "red",
                "Service indisponible · 503",
              ],
              [
                "slow",
                "Simuler une latence élevée",
                Timer,
                "orange",
                "Temps de réponse au-dessus du seuil",
              ],
              [
                "http500",
                "Simuler une erreur HTTP 500",
                FileWarning,
                "violet",
                "Erreur interne du serveur",
              ],
              [
                "restore",
                "Rétablir le service",
                CheckCircle2,
                "green",
                "Réponse normale · 200",
              ],
            ].map(([k, title, Icon, color, desc]) => (
              <button
                key={k}
                className="scenario"
                onClick={() =>
                  mutate(
                    "post",
                    "/demo",
                    { service_id: selected.id, action: k },
                    selected.name + " · " + desc,
                    false,
                    k === "restore" ? "up" : k === "slow" ? "slow" : "down",
                  )
                }
              >
                <span className={"tint " + color}>
                  <Icon />
                </span>
                <span>
                  {title}
                  <small>{desc}</small>
                </span>
                <ChevronRight size={15} />
              </button>
            ))}
          </fieldset>
        </>
      ) : (
        <Empty>
          Reprenez la surveillance ou réinitialisez la démonstration.
        </Empty>
      )}
      {admin ? (
        <button className="link self-center" onClick={() => open("reset")}>
          <RotateCcw />
          Réinitialiser la démonstration
        </button>
      ) : (
        <a className="primary" href="/login#demo">
          <LockKeyhole />
          Connexion administrateur
        </a>
      )}
    </div>
  );
}

export function Demo() {
  const { d } = useApp();
  return (
    <div className="two">
      <section className="card panel stack">
        <h2>Simulateur du campus</h2>
        <Simulator />
      </section>
      <section className="card panel stack">
        <h2>État en direct</h2>
        {d.services.map((s) => (
          <a key={s.id} href={"#service/" + s.id} className="between">
            <span className="flex items-center gap-2">
              <ServiceIcon service={s} />
              {s.name}
            </span>
            <Badge status={s.status} />
          </a>
        ))}
      </section>
    </div>
  );
}

function Find() {
  const { d, nav, close, open, events } = useApp();
  const [q, set] = useState("");
  const pages = Object.entries(nav).filter(([k, [name]]) => matches(name, q));
  const services = d.services.filter((s) => matches(s.name + " " + s.url, q));
  const incidents = q
    ? events.filter((e) => matches(e.name + " " + e.error, q)).slice(0, 5)
    : [];
  return (
    <div className="stack">
      <SearchField
        value={q}
        onChange={set}
        placeholder="Rechercher une page, un service, un incident"
      />
      <div className="finder">
        {!!services.length && <small>Services</small>}
        {services.map((s) => (
          <a
            className="between"
            key={s.id}
            href={"#service/" + s.id}
            onClick={close}
          >
            {s.name}
            <Badge status={s.status} />
          </a>
        ))}
        {!!pages.length && <small>Navigation</small>}
        {pages.map(([key, [name, Icon]]) => (
          <a key={key} href={"#" + key} onClick={close}>
            <Icon size={16} />
            {name}
          </a>
        ))}
        {!!incidents.length && <small>Incidents</small>}
        {incidents.map((e) => (
          <button type="button" key={e.id} onClick={() => open("incident", e)}>
            {e.name} · {date(e.start)}
          </button>
        ))}
        {!services.length && !pages.length && !incidents.length && (
          <Empty>Aucun résultat.</Empty>
        )}
      </div>
    </div>
  );
}
export function Dialogs() {
  const { modal, settings, close, mutate, busy, formError, events } = useApp();
  const { type, item: s } = modal;
  const [url, setURL] = useState(s?.url || "");
  const add = type === "add";
  const event = events.find((e) => e.id === s?.id) || s;
  const titles = {
    add: "Ajouter un service réel",
    edit: "Modifier le service",
    delete: "Supprimer le service",
    simulate: "Simuler un événement",
    reset: "Réinitialiser la démonstration",
    incident: "Chronologie de l’incident",
    search: "Recherche globale",
  };
  return (
    <Modal title={titles[type]} close={close}>
      <div className="stack">
        {type === "search" && <Find />}
        {type === "simulate" && <Simulator initial={s} />}
        {type === "incident" && (
          <>
            <div className="between">
              <h3>{event.name}</h3>
              <Badge status={event.status} />
            </div>
            <p>
              {event.title} · Gravité{" "}
              {event.severity === "critical" ? "critique" : "majeure"}
            </p>
            <div className="timeline">
              <div>
                <b>Échec détecté</b>
                <small>{date(event.start)}</small>
                <p>{event.error}</p>
              </div>
              <div>
                <b>Incident ouvert</b>
                <small>{date(event.start)}</small>
              </div>
              <div className={event.end ? "ok" : ""}>
                <b>
                  {event.end
                    ? "Service rétabli"
                    : "En attente de rétablissement"}
                </b>
                <small>
                  {event.end && date(event.end) + " · "}Durée{" "}
                  {duration(event.duration)}
                </small>
              </div>
            </div>
            <a
              className="secondary"
              href={"#service/" + event.service_id}
              onClick={close}
            >
              Consulter le service
            </a>
          </>
        )}
        {(add || type === "edit") && (
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault();
              mutate(
                add ? "post" : "patch",
                add ? "/services" : "/services/" + s.id,
                { name: e.target.service.value.trim(), url },
                add ? "Service ajouté à la vue réelle" : "Service modifié",
                add,
              );
            }}
          >
            <label>
              Nom du service
              <input
                autoFocus
                name="service"
                defaultValue={s?.name}
                required
                maxLength={70}
                pattern=".*\S.*"
              />
            </label>
            {!s?.demo && (
              <label>
                Cible autorisée
                <select
                  required
                  value={url}
                  onChange={(e) => setURL(e.target.value)}
                >
                  <option value="">Choisir une adresse HTTPS</option>
                  {settings.targets.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {!add && s.url !== url && (
              <p className="negative">
                Changer de cible effacera l’historique du service.
              </p>
            )}
            {add && (
              <p className="muted">
                {settings.targets.length
                  ? "Un premier contrôle HTTPS réel sera lancé immédiatement."
                  : "Aucune cible autorisée sur le serveur."}
              </p>
            )}
            <button
              className="primary"
              disabled={busy || (add && !settings.targets.length)}
            >
              {add ? "Ajouter et vérifier" : "Enregistrer"}
            </button>
          </form>
        )}
        {type === "delete" && (
          <>
            <p>
              Supprimer « {s.name} » et tout son historique de contrôles et
              d’incidents ? Cette action est irréversible.
            </p>
            <button
              className="danger"
              disabled={busy}
              onClick={() =>
                mutate("delete", "/services/" + s.id, null, "Service supprimé")
              }
            >
              Confirmer la suppression
            </button>
          </>
        )}
        {type === "reset" && (
          <>
            <p>
              Remplacer les données simulées par les dix services et leurs 30
              jours d’historique ? Les données réelles seront conservées.
            </p>
            <button
              disabled={busy}
              className="danger"
              onClick={() =>
                mutate(
                  "post",
                  "/demo/reset",
                  null,
                  "Démonstration réinitialisée",
                )
              }
            >
              Réinitialiser
            </button>
          </>
        )}
        {busy && <small>Opération en cours…</small>}
        {formError && (
          <p role="alert" className="negative">
            {formError}
          </p>
        )}
      </div>
    </Modal>
  );
}
