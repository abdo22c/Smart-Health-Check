# Guide technique de Smart Health Check

[Retour au démarrage rapide](README.md)

Plateforme de supervision en français pour une soutenance de master DevOps. Un seul conteneur sert React et FastAPI. Le campus fictif propose **10 services et 30 jours d’historique simulé**. Après installation, la démonstration fonctionne sans Internet. Les contrôles HTTPS réels utilisent une liste distincte de cibles publiques autorisées.

## Démarrage avec Docker

Installez [Git](https://git-scm.com/) et [Docker Desktop](https://docs.docker.com/desktop/setup/install/windows-install/) avec le moteur Linux et WSL 2 sous Windows. Démarrez Docker Desktop. Depuis PowerShell ou un terminal, exécutez les commandes suivantes.

```sh
git clone https://github.com/abdo22c/Smart-Health-Check.git
cd Smart-Health-Check
docker compose up --build
```

Ouvrez [le tableau de bord](http://127.0.0.1:8000), [la page publique](http://127.0.0.1:8000/status) ou [Swagger](http://127.0.0.1:8000/docs). Au premier lancement, laissez quelques secondes à SQLite pour initialiser le campus. Le mode invité est en lecture seule. **Pour déclencher les pannes, activez le rôle administrateur** comme indiqué ci-dessous.

### Activer les comptes

1. Depuis la racine, copiez `.env.example` dans `.env` une seule fois. Sous PowerShell, utilisez `if (!(Test-Path .env)) { Copy-Item .env.example .env }`.
2. Pour une présentation locale, renseignez `ADMIN_PASSWORD` et, si nécessaire, `OBSERVER_PASSWORD` avec deux mots de passe longs, distincts et aléatoires. Aucun compte n’a de mot de passe par défaut.
3. Relancez avec `docker compose up -d --build --force-recreate`. Ouvrez [Connexion](http://127.0.0.1:8000/login), choisissez le rôle, puis entrez son mot de passe.

Pour conserver uniquement les empreintes Argon2id, lancez `docker compose run --rm --no-deps smart-health-check python -m backend.password` après la construction de l’image. Saisissez 12 à 256 caractères. Copiez la sortie **avec les apostrophes** après `ADMIN_PASSWORD_HASH=` dans `.env` afin de conserver les caractères dollar. Videz `ADMIN_PASSWORD`. Pour l’autre compte, répétez avec `OBSERVER_PASSWORD_HASH`. Les empreintes ont priorité. Recréez le conteneur. En dehors de Compose, injectez l’empreinte brute sans apostrophes via un gestionnaire de secrets.

| Accès | Droits |
| --- | --- |
| Invité | Consulter le campus fictif et ses rapports. Consulter les informations publiées sur /status. |
| Observateur | Consulter aussi les services réels, les incidents, les rapports et l’infrastructure. |
| Administrateur | Accès complet aux journaux, aux réglages, aux scénarios et à la gestion des services. |

Un rôle sans secret est désactivé. Le serveur vérifie les autorisations et limite les tentatives de connexion. Les sessions expirent après huit heures ou au redémarrage. Le navigateur conserve un jeton opaque dans l’onglet. Utilisez HTTPS hors de la machine locale. Gardez les secrets, la base et les fichiers `.env` hors du dépôt.

### Commandes utiles

```sh
docker compose ps
docker compose logs -f
docker compose down
docker compose up -d
```

Compose publie le port 8000 sur la boucle locale. Le volume nommé `monitoring` conserve SQLite après `down`. L’option `down -v` efface les données. L’image écoute sur `0.0.0.0:8000` avec l’UID 10001 et un seul processus Uvicorn. Pour tester l’image seule, libérez le port puis exécutez les commandes suivantes avec un volume séparé.

```sh
docker build -t smart-health-check:local .
docker run --rm -p 127.0.0.1:8000:8000 -v shc-data:/data smart-health-check:local
```

## Windows sans Docker

Installez [Python 3.12](https://www.python.org/downloads/windows/) avec le lanceur py et [Node.js 24](https://nodejs.org/) avec npm. Clonez le dépôt ou extrayez l’archive. Double-cliquez sur **demo-windows.cmd**. Gardez la console ouverte et copiez le mot de passe temporaire dans [Connexion](http://127.0.0.1:8000/login) avec le rôle **Administrateur**. Ce lanceur local génère un nouveau mot de passe à chaque exécution et remplace la configuration administrateur uniquement dans ce processus. Ctrl+C arrête le serveur.

Pour installer manuellement les dépendances ou mettre à jour une ancienne copie, utilisez PowerShell à la racine du projet.

```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r backend\requirements-dev.txt
npm.cmd --prefix frontend ci
npm.cmd --prefix frontend run build
.\.venv\Scripts\python.exe -m backend.local_demo
```

Pour utiliser les comptes de `.env`, remplacez la dernière ligne par `.\.venv\Scripts\python.exe -m uvicorn backend.main:app --host 127.0.0.1 --port 8000 --workers 1`. Pour développer React, lancez aussi `npm.cmd --prefix frontend run dev` dans un second terminal. Le proxy de Vite transmet les requêtes à FastAPI. Relancez le build pour mettre à jour le site servi sur le port 8000.

## Scénario de soutenance en trois minutes

1. Connectez-vous en administrateur. Dans **Campus démo**, montrez les six indicateurs, les cinq graphiques et les bandes de disponibilité. Comparez 1 h, 24 h, 7 j et 30 j. Le paiement démarre en panne et la plateforme des examens est lente.
2. Dans **Simuler**, rétablissez le paiement. Sélectionnez **API étudiants**, simulez une latence élevée et montrez l’état orange. Déclenchez ensuite une erreur HTTP 500. Le service passe au rouge, une notification apparaît et un incident s’ouvre.
3. Dans **Surveillance**, relancez une vérification puis ouvrez la chronologie dans **Incidents**. Le même incident reste ouvert. Dans **Démonstration**, rétablissez l’API. Montrez la durée calculée et le retour au vert.
4. Filtrez les **Journaux**, ouvrez un contrôle et exportez le CSV. Dans **Rapports**, comparez les services et imprimez le bilan. Montrez [la page publique](http://127.0.0.1:8000/status) et **Infrastructure**.
5. **Réinitialiser la démonstration** recrée les dix services fictifs et leur historique. Cette opération conserve les réglages et toutes les données réelles. Faites une répétition après installation avant de passer hors ligne.

## Surveillance réelle et confidentialité

Dans **Surveillance → Ajouter un service**, choisissez une cible autorisée. Le premier contrôle est immédiat. Le sélecteur du menu latéral permet de changer de source. Les contrôles continuent même si personne ne consulte le tableau de bord. La simulation n’effectue aucune requête externe.

| Variable | Comportement |
| --- | --- |
| `APPROVED_TARGETS` | URL exactes séparées par des virgules. Par défaut, https://example.com/ et https://www.iana.org/ sont sélectionnables. Une liste vide désactive les cibles. |
| `PUBLIC_TARGETS` | Sous-ensemble publiable sur [/status?source=real](http://127.0.0.1:8000/status?source=real), vide par défaut. Vérifiez aussi les noms affichés avant publication. |
| `DATABASE_PATH` | Fichier local `data/monitor.db`. Compose impose `/data/monitor.db` dans le volume. Adaptez le chemin et le montage ensemble. |
| `GIT_COMMIT`, `DEPLOYED_AT` | Révision et date facultatives. La CI intègre le SHA au build. Laissez la date vide si elle est inconnue. |

Utilisez seulement des URL que vous avez le droit de contrôler. La sonde vérifie la liste à chaque GET, accepte HTTPS sur le port standard sans identifiants, paramètres ni fragments, valide toutes les réponses DNS et bloque les adresses locales, privées ou de métadonnées. Elle se connecte à une IP validée en conservant le nom TLS et Host. Elle refuse les redirections et ignore les proxys d’environnement. Redémarrez après avoir changé les variables. Changer la cible ou supprimer un service supprime son historique associé.

La page publique diffuse uniquement les noms, états, disponibilités, périodes et incidents résumés. Elle ne transmet aucune URL de sonde, erreur détaillée ou ligne de journal. Le tableau de bord interroge le serveur toutes les 10 secondes et la page publique toutes les 15 secondes. Le thème et les préférences de notification sont locaux au navigateur.

## Comprendre les mesures

- **Fréquence** — APScheduler lance une seule tâche toutes les 60 secondes par défaut. Les paramètres acceptent 30, 60 ou 300 secondes. Le délai maximal vaut 5 s par défaut, réglable de 1 à 15 s. Le seuil de lenteur vaut 1 000 ms, réglable de 300 à 10 000 ms sous le délai maximal.
- **Disponibilité** — chaque HTTP 2xx compte comme un succès, y compris une réponse lente. La disponibilité globale est la moyenne des disponibilités des services mesurés. Le taux de réussite pondère chaque contrôle de façon égale. Ces valeurs peuvent coïncider.
- **Latence** — temps mesuré jusqu’aux en-têtes de réponse ou à l’échec. Le P95 est le premier temps qui couvre au moins 95 % des mesures triées. Les bandes montrent le pire état de chaque période. Le gris indique une absence de mesure.
- **Incidents** — un échec ouvre un incident et le premier succès le clôt. Un index unique empêche deux incidents ouverts par service. Une erreur 500 devient critique après cinq minutes. Les autres interruptions sont critiques immédiatement. Le MTTR est la durée moyenne des incidents résolus. Les interruptions simultanées de services distincts s’additionnent.
- **Historique** — les 500 derniers contrôles détaillés de chaque service restent consultables. Les contrôles plus anciens alimentent des histogrammes de 30 minutes pendant environ 30 jours. Les limites de période sont donc approximatives pour les archives. Les incidents résolus sont purgés après 30 jours. Les comparaisons dépendent de l’historique disponible.
- **Campus** — les archives synthétiques représentent 30 jours par service avec des variations horaires, des pics et des pannes. Le premier démarrage initialise la base automatiquement. Une migration depuis la première version conserve les services réels et complète le campus. Sauvegardez le fichier SQLite à l’arrêt avant une mise à jour.

## Structure et API

| Emplacement | Responsabilité |
| --- | --- |
| [frontend/src](frontend/src) | React, Vite, Tailwind CSS, Axios, Recharts, Lucide et police Inter locale. Les pages partagent la session, les préférences et les composants. |
| [backend/main.py](backend/main.py), [auth.py](backend/auth.py) | Routes FastAPI, validation, sessions, autorisations et tâche planifiée. |
| [probes.py](backend/probes.py), [monitor.py](backend/monitor.py) | HTTPX, écritures des contrôles, transitions d’incidents et rétention. |
| [models.py](backend/models.py), [analytics.py](backend/analytics.py), [demo.py](backend/demo.py) | SQLAlchemy, SQLite, indicateurs, rapports et génération du campus. |
| [operations.py](backend/operations.py), [ops](ops) | Sondes d’exploitation, métriques et exemple de collecte. |
| [backend/tests](backend/tests), [tests](tests), [CI](.github/workflows/ci.yml) | Tests de l’API, du navigateur et de l’image. |

[Swagger](http://127.0.0.1:8000/docs) décrit les schémas. Pour les routes protégées, utilisez `POST /api/login` avec les champs `role` (`admin` ou `observer`) et `password`. Copiez le champ `token` dans **Authorize**. Déconnectez-vous avec `POST /api/logout`.

| Routes | Fonction |
| --- | --- |
| `/api/dashboard?demo=true&hours=24`, `/api/incidents` | Indicateurs, graphiques, détails par service via `service_id` sur le tableau de bord et historique des incidents. |
| `/api/services`, `/api/services/{sid}`, `/api/checks/{sid}` | Liste, création, modification, pause, suppression et contrôle manuel. |
| `/api/logs`, `/api/checks` | Journaux réservés à l’administrateur avec filtres et pagination. |
| `/api/settings`, `/api/session`, `/api/infrastructure` | Configuration, rôle et état du processus. |
| `/api/demo`, `/api/demo/reset`, `/api/status` | Scénarios, remise à zéro et données publiques filtrées. |
| `/health`, `/ready`, `/version`, `/metrics` | Vie du serveur, base et planificateur disponibles, version et métriques Prometheus. |

## Tests et publication GitHub

Après le build local, exécutez les tests depuis la racine.

```powershell
.\.venv\Scripts\python.exe -m pytest -q backend/tests
.\.venv\Scripts\python.exe -m pip install playwright==1.62.0
.\.venv\Scripts\python.exe -m playwright install chromium
.\.venv\Scripts\python.exe tests/browser_smoke.py
```

Le test Chromium démarre un serveur temporaire avec une base isolée et deux secrets aléatoires. Il parcourt les rôles, les scénarios, les filtres, les exports, les thèmes et plusieurs tailles d’écran. Il tente aussi un contrôle de example.com et accepte un état indisponible si le réseau est bloqué.

Pour contribuer, clonez le dépôt, créez une branche avec `git switch -c ma-fonctionnalite`, ajoutez uniquement les fichiers voulus puis exécutez `git commit -m "Ma modification"` et `git push -u origin ma-fonctionnalite`. Ouvrez une pull request vers main. Sur un fork, activez Actions et autorisez la publication de packages.

Le [workflow](.github/workflows/ci.yml) teste Python, compile React, lance Chromium, construit et démarre l’image Linux AMD64 puis contrôle la persistance Compose. Un push réussi sur main publie ensuite le SHA et `latest` dans `ghcr.io/abdo22c/smart-health-check` avec le jeton intégré de GitHub Actions. Préférez un SHA pour une soutenance reproductible. Si le package est privé, authentifiez Docker auprès de GHCR avec un compte autorisé à lire les packages.

## Supervision et évolution

[ops/prometheus.yml](ops/prometheus.yml) configure un Prometheus installé sur la même machine. Ajoutez ce serveur comme source de données Grafana. Les compteurs et histogrammes démarrent avec le processus. Les jauges consultent SQLite. Les séries de surveillance séparent les sources `demo` et `real` sans exposer les URL ni les secrets.

| Panneau Grafana | PromQL |
| --- | --- |
| Requêtes par seconde | `sum(rate(shc_http_requests_total[5m]))` |
| P95 HTTP en secondes | `histogram_quantile(0.95, sum by (le) (rate(shc_http_request_duration_seconds_bucket[5m])))` |
| Contrôles et échecs | `increase(shc_monitoring_checks_total[15m])` et `increase(shc_failed_monitoring_checks_total[15m])` |
| Services et incidents actifs | `shc_monitored_services` et `shc_active_incidents` |
| P95 des sondes par source | `histogram_quantile(0.95, sum by (le, source) (rate(shc_monitoring_latency_seconds_bucket[15m])))` |

**Limites.** Conservez un seul worker et une seule réplique. SQLite et le planificateur intégré conviennent à une petite liste de cibles. Les comptes sont partagés par rôle, les sessions résident en mémoire et les notifications restent dans l’interface. Avant une exposition Internet, prévoyez des sauvegardes, un frontal HTTPS, un filtrage réseau sortant et un accès restreint à Swagger et aux métriques.

**Étapes futures.** Terraform pourra gérer le réseau, la VM et le stockage. Ansible pourra configurer Docker, les secrets et la mise à jour de l’image. Sous Kubernetes, privilégiez une réplique avec stratégie Recreate, un volume persistant inscriptible sur /data, des Secrets et les sondes /health et /ready sur 8000. Avant toute réplication, migrez vers PostgreSQL, externalisez les sessions et confiez les contrôles à un planificateur unique séparé. Le dépôt ne crée aucune infrastructure cloud.

## Déploiement facultatif sur Azure Container Apps avec Azure for Students

Ces étapes créent des ressources facturables sur vos crédits. Vérifiez l’abonnement, la région autorisée et les crédits disponibles dans le portail. Utilisez un groupe réservé au projet. Une réplique active en permanence consomme des ressources, même sans visiteur.

1. Attendez la réussite de la publication dans GitHub Actions. Dans **Packages**, copiez le nom complet de l’image et son tag SHA. L’exemple ci-dessous suppose que l’image est publiquement lisible. Pour une image privée, gardez sa visibilité et suivez la variante juste après les commandes.
2. Installez [Azure CLI](https://learn.microsoft.com/cli/azure/install-azure-cli-windows). Dans PowerShell, adaptez l’abonnement, la région et l’image.

```powershell
az login
az account list --output table
az account set --subscription "ID_ABONNEMENT_ETUDIANT"
az extension add --name containerapp --upgrade
az provider register --namespace Microsoft.App --wait
az provider register --namespace Microsoft.OperationalInsights --wait
$rg = "rg-smart-health-demo"
$region = "francecentral"
$envName = "env-smart-health"
$app = "smart-health-check"
$image = "ghcr.io/abdo22c/smart-health-check:SHA_DU_COMMIT"
az group create --name $rg --location $region
az containerapp env create --name $envName --resource-group $rg --location $region
az containerapp create --name $app --resource-group $rg --environment $envName `
  --image $image --ingress external --target-port 8000 --transport auto `
  --cpu 0.25 --memory 0.5Gi --min-replicas 1 --max-replicas 1 `
  --revisions-mode single --env-vars DATABASE_PATH=/data/monitor.db
$fqdn = az containerapp show -g $rg -n $app --query properties.configuration.ingress.fqdn -o tsv
Invoke-RestMethod "https://$fqdn/health"
Start-Process "https://$fqdn"
```

**Image privée.** Avant la commande de création de l’application, préparez un jeton GitHub classique limité à `read:packages` pour un compte qui a accès à l’image. Dans le portail Azure, créez l’application dans l’environnement préparé, choisissez le registre privé `ghcr.io`, le nom d’utilisateur GitHub et le jeton comme mot de passe du registre. Indiquez le même chemin d’image, le port cible 8000, l’entrée HTTP externe avec HTTPS obligatoire, le mode de révision unique et les limites de répliques 1 et 1. Gardez les jetons hors du code et des captures d’écran.

**Gestion de la démo.** L’application démarre en lecture seule. Pour une présentation interactive, ouvrez l’application dans Azure, créez un secret `admin-password` dans **Secrets**, puis ajoutez la variable `ADMIN_PASSWORD` comme référence à ce secret dans la configuration du conteneur. Enregistrez la nouvelle révision. Vérifiez que seule cette révision est active. Utilisez un mot de passe différent du jeton de registre. Pour une vérification de disponibilité Azure, configurez une sonde HTTP sur `/health` au port 8000.

**Données et coûts.** Le disque local du conteneur est éphémère. Un remplacement de conteneur ou une nouvelle révision peut recréer les exemples et perdre les mesures réelles. Faites une répétition après le déploiement. Conservez les résultats importants ailleurs. Après la présentation, supprimez uniquement le groupe de ressources dédié si vous n’en avez plus besoin, via le portail Azure. Vérifiez son contenu avant la suppression.

Documentation Microsoft sur la [création avec Azure CLI](https://learn.microsoft.com/cli/azure/containerapp#az-containerapp-create), les [répliques](https://learn.microsoft.com/azure/container-apps/scale-app) et le [stockage](https://learn.microsoft.com/azure/container-apps/storage-mounts).
