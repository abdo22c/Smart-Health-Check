import { useState } from "react";
import { CircleOff, Timer, CheckCircle2, LockKeyhole } from "lucide-react";
import { Modal, Badge, date, ms, pct } from "./shared";

const titles = {
  add: "Ajouter un service réel",
  edit: "Modifier le service",
  delete: "Supprimer le service",
  simulate: "Simulateur",
  reset: "Réinitialiser la démo",
  login: "Accès administrateur",
  detail: "Détails du service",
};

export default function Dialogs({
  modal,
  close,
  save,
  config,
  services,
  manage,
  error,
  busy,
}) {
  const { type, item: s } = modal;
  const [url, setURL] = useState(s?.url || "");
  const choices = services.filter((r) => r.demo && !r.paused);
  const [sid, setSid] = useState(
    s?.id || choices.find((r) => r.status === "down")?.id || choices[0]?.id,
  );
  const action = (method, path, data, msg, real = false) =>
    save(method, path, data, msg, real);
  const adding = type === "add";
  const warning = error && (
    <p role="alert" className="text-red-600 mt-3">
      {error}
    </p>
  );
  return (
    <Modal title={titles[type]} close={close}>
      <fieldset className="space-y-4" disabled={busy}>
        {type === "login" &&
          (config.admin_configured ? (
            <form
              className="space-y-4"
              onSubmit={(e) => {
                e.preventDefault();
                save("login", null, e.target.password.value);
              }}
            >
              <p className="muted">
                Saisissez le mot de passe du serveur pour gérer la surveillance.
                L’accès expire au rechargement de la page.
              </p>
              <label>
                Mot de passe
                <input
                  autoFocus
                  name="password"
                  type="password"
                  autoComplete="current-password"
                  required
                />
              </label>
              <button className="primary w-full">
                <LockKeyhole />
                Se connecter
              </button>
            </form>
          ) : (
            <div className="space-y-3">
              <b>Mode lecture seule</b>
              <p className="muted">
                Pour activer les commandes, définissez ADMIN_PASSWORD dans le
                fichier .env puis redémarrez le serveur. Sous Windows, le
                lanceur de démonstration génère un mot de passe temporaire.
              </p>
              <button className="secondary" onClick={close}>
                Compris
              </button>
            </div>
          ))}
        {type === "simulate" && (
          <>
            <p className="muted">
              Seules les données simulées sont modifiées. Le scénario reste
              actif jusqu’au prochain changement.
            </p>
            {choices.length ? (
              <>
                <label>
                  Service à simuler
                  <select
                    value={sid}
                    onChange={(e) => setSid(Number(e.target.value))}
                  >
                    {choices.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name}
                      </option>
                    ))}
                  </select>
                </label>
                {[
                  ["down", "Simuler une panne", CircleOff, "red"],
                  ["slow", "Simuler une réponse lente", Timer, "orange"],
                  ["restore", "Rétablir le service", CheckCircle2, "green"],
                ].map(([key, text, Icon, color]) => (
                  <button
                    key={key}
                    className="scenario"
                    onClick={() =>
                      action(
                        "post",
                        "/demo",
                        { service_id: sid, action: key },
                        "Simulation mise à jour",
                      )
                    }
                  >
                    <span className={"iconbox " + color}>
                      <Icon size={18} />
                    </span>
                    {text}
                  </button>
                ))}
              </>
            ) : (
              <p>
                Reprenez la surveillance ou réinitialisez la démo dans les
                paramètres.
              </p>
            )}
          </>
        )}
        {(adding || type === "edit") && (
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              action(
                adding ? "post" : "patch",
                adding ? "/services" : "/services/" + s.id,
                { name: e.target.service.value.trim(), url },
                adding ? "Cible ajoutée à la vue réelle" : "Service modifié",
                adding,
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
                  {config.targets.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {!adding && s.url !== url && (
              <p className="text-red-600">
                Changer de cible effacera l’historique de ce service.
              </p>
            )}
            {adding && (
              <p className="muted">
                Un premier contrôle HTTP réel sera lancé immédiatement.
              </p>
            )}
            <button
              className="primary w-full"
              disabled={adding && !config.targets.length}
            >
              {adding ? "Ajouter et vérifier" : "Enregistrer"}
            </button>
          </form>
        )}
        {type === "detail" && (
          <>
            <h3 className="font-semibold break-words">{s.name}</h3>
            <Badge status={s.status} />
            <p className="muted break-all">{s.url}</p>
            <p>Dernier contrôle · {date(s.last)}</p>
            <p>
              HTTP {s.code ?? "—"} · {ms(s.ms)} · {pct(s.uptime)} de
              disponibilité
            </p>
            {s.demo && !s.paused && (
              <button className="primary" onClick={() => manage("simulate", s)}>
                Simuler un événement
              </button>
            )}
          </>
        )}
        {type === "delete" && (
          <>
            <p>
              Supprimer « {s.name} » et tout son historique de contrôles et
              d’incidents ? Cette action est irréversible.
            </p>
            <button
              className="danger"
              onClick={() =>
                action("delete", "/services/" + s.id, null, "Service supprimé")
              }
            >
              Confirmer la suppression
            </button>
          </>
        )}
        {type === "reset" && (
          <>
            <p>
              Remplacer tous les services simulés par la démonstration initiale
              ? Les contrôles réels seront conservés.
            </p>
            <button
              className="danger"
              onClick={() =>
                action(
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
        {busy && <p className="muted">Opération en cours…</p>}
        {warning}
      </fieldset>
    </Modal>
  );
}
