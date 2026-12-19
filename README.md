# Smart Health Check

Tableau de bord de supervision pour une soutenance de master DevOps. Un seul conteneur sert l’interface française et l’API. Cinq services simulés fonctionnent même sans réseau après installation. Les contrôles HTTPS réels sont séparés et nécessitent l’ajout d’une cible approuvée.

## Lancer la démonstration sous Windows

1. Installez [Python 3.12](https://www.python.org/downloads/windows/) avec le lanceur `py` et [Node.js 24](https://nodejs.org/) avec npm. Rouvrez le terminal après installation.
2. Extrayez l’archive dans un dossier accessible en écriture. Ouvrez le dossier qui contient ce fichier et double-cliquez sur **demo-windows.cmd**. Le premier démarrage télécharge les dépendances, puis Vite compile React.
3. Gardez la console ouverte. Copiez le mot de passe temporaire affiché. Ouvrez [le tableau de bord](http://127.0.0.1:8000), cliquez sur **Visiteur** et saisissez ce mot de passe. Le lanceur limite le serveur à cet ordinateur et génère un nouveau mot de passe à chaque lancement.
4. Arrêtez avec Ctrl+C. La base locale reste dans `data/monitor.db`. Pour repartir avec les exemples d’origine, utilisez **Paramètres → Réinitialiser la démo**.

Pour une soutenance hors connexion, effectuez un premier démarrage avec Internet avant le cours et conservez les dossiers de dépendances. Les polices, les icônes et les graphiques sont fournis par le build. Si vous changez les dépendances, refaites l’installation manuelle.

### Installation manuelle dans PowerShell

Depuis la racine du projet, lancez les commandes suivantes. L’activation du virtualenv est facultative.

```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r backend\requirements-dev.txt
Copy-Item .env.example .env
npm.cmd --prefix frontend ci
npm.cmd --prefix frontend run build
.\.venv\Scripts\python.exe -m uvicorn backend.main:app --host 127.0.0.1 --port 8000 --workers 1
```

Copiez l’exemple une seule fois pour conserver vos modifications. Par défaut cette installation est en lecture seule. Pour activer les actions, définissez `ADMIN_PASSWORD` dans `.env` puis redémarrez le processus. Générez par exemple une valeur aléatoire avec `py -3.12 -c "import secrets; print(secrets.token_urlsafe(32))"`. Utilisez une valeur ASCII sans espaces. Ne l’ajoutez jamais au dépôt.

Pendant le développement, conservez le backend sur le port 8000 et lancez `npm.cmd --prefix frontend run dev` dans un second terminal. Ouvrez l’adresse donnée par Vite. Le proxy transmet les appels relatifs au backend. Pour servir une interface mise à jour sur le port 8000, relancez le build et redémarrez FastAPI.

## Démonstration en deux minutes

1. Dans **Données simulées**, montrez les cinq services et le paiement en panne. Les exemples couvrent près de 24 h avec une mesure toutes les cinq minutes avant le démarrage.
2. Ouvrez **Simulateur**, sélectionnez **Service de paiement**, puis **Rétablir le service**. Les cinq services passent en ligne. L’incident affiche sa durée et son heure de clôture.
3. Sélectionnez **API étudiants** et déclenchez **Simuler une réponse lente**. Le dernier point de la courbe monte et le statut devient orange. Le service répond toujours.
4. Déclenchez **Simuler une panne** sur cette API. Dans **Surveillance**, lancez une vérification manuelle. Ouvrez **Incidents** et constatez qu’un seul incident reste ouvert pour cette panne.
5. Rétablissez l’API. Dans **Journaux**, cherchez « API » et filtrez sur **Hors ligne** pour retrouver les codes 503.
6. Choisissez **30 secondes** dans **Paramètres** pour observer une nouvelle mesure automatique. Revenez ensuite à 60 secondes. La réinitialisation de la démo conserve cet intervalle et toutes les données réelles.

Avec accès Internet, ouvrez **Surveillance → Ajouter un service**, nommez la cible et choisissez une adresse autorisée. Le premier GET est immédiat et l’interface passe sur **Données réelles**. Le sélecteur du bandeau supérieur permet de revenir aux simulations. Ajouter un service réel active sa surveillance, même quand la vue simulée est affichée.

## Docker

Installez [Docker Desktop pour Windows](https://docs.docker.com/desktop/setup/install/windows-install/) avec le moteur Linux et WSL 2. Lancez Docker Desktop et vérifiez `docker version` et `docker compose version`.

```powershell
# Depuis la racine. Ignorez la copie si .env existe déjà.
if (!(Test-Path .env)) { Copy-Item .env.example .env }
# Facultatif : définissez ADMIN_PASSWORD dans .env avant le démarrage.
docker compose up -d --build
docker compose ps
docker compose logs -f
```

Ouvrez [l’application](http://127.0.0.1:8000) et [le contrôle de santé](http://127.0.0.1:8000/health). Ctrl+C quitte le suivi des journaux. `docker compose down` arrête le service en conservant le volume. Après modification de `.env`, relancez `docker compose up -d --force-recreate`.

Pour exécuter directement l’image, arrêtez d’abord Compose pour libérer le port.

```powershell
docker build -t smart-health-check:local .
docker run --rm --name smart-health-check -p 127.0.0.1:8000:8000 --env-file .env -e DATABASE_PATH=/data/monitor.db -v shc-data:/data smart-health-check:local
```

Le conteneur s’exécute avec un utilisateur non privilégié. Le répertoire de la base doit être accessible en écriture à l’UID 10001. Compose utilise son propre volume nommé, distinct de celui de la commande directe.

## Configuration et comportement

| Variable | Valeur par défaut | Usage |
| --- | --- | --- |
| `ADMIN_PASSWORD` | vide | Les requêtes de modification sont refusées si la valeur est vide. |
| `DATABASE_PATH` | `data/monitor.db` en local, `/data/monitor.db` dans l’image | Chemin du fichier SQLite. Dans Compose, modifiez aussi le montage si vous déplacez la base. |
| `APPROVED_TARGETS` | `https://example.com/,https://www.iana.org/` | Liste exacte, séparée par des virgules. Une valeur vide désactive les nouvelles cibles réelles. |

Choisissez des URL publiques que vous êtes autorisé à surveiller. Acceptez uniquement des adresses sans secret, car les URL, les journaux et les paramètres de lecture sont publics. L’API vérifie l’appartenance exacte à la liste avant chaque contrôle. Elle accepte HTTPS sur le port standard et exclut les identifiants dans l’URL, les paramètres de requête et les fragments. Elle valide toutes les adresses DNS, rejette les réseaux privés, locaux et de métadonnées, puis utilise une IP validée en conservant le nom TLS et l’en-tête Host. Toutes les redirections sont rejetées. Aucun proxy d’environnement n’est utilisé. Un retrait de la liste empêche les requêtes ultérieures vers cette cible. Redémarrez après chaque modification de configuration.

Le navigateur conserve le mot de passe en mémoire jusqu’à la déconnexion ou au rechargement de la page. Les actions utilisent l’en-tête `Authorization: Bearer <mot-de-passe>`. Déployez uniquement en HTTPS en dehors de la machine locale. Les scénarios et la remise à zéro sont soumis aux mêmes contrôles que la gestion des services.

### D’où viennent les chiffres ?

- **Disponibilité** = contrôles HTTP 2xx réussis ÷ contrôles enregistrés × 100. Les réponses lentes comptent comme disponibles. Le tableau de bord utilise la période choisie, la page Surveillance les 500 dernières mesures au maximum.
- **Temps de réponse** = temps écoulé jusqu’aux en-têtes HTTP, DNS et TLS compris. Le délai total maximal est de cinq secondes. Un succès à partir de 1 000 ms devient orange. Le KPI est la moyenne des dernières mesures des services actifs sur la période, erreurs comprises.
- **Historique** = 60 intervalles. La courbe indique la moyenne par intervalle. Les barres indiquent le pire état observé. Le dernier point et la dernière barre reflètent les mesures les plus récentes pour suivre la simulation en direct. Le gris désigne une absence de mesure.
- **Incidents** = incidents ayant chevauché la période. Une erreur ouvre un incident, les erreurs suivantes le laissent ouvert et le premier succès le clôture. Une contrainte unique SQLite empêche deux incidents ouverts pour le même service.
- Le planificateur contrôle les services actifs toutes les 60 secondes par défaut. La pause conserve l’historique et laisse les incidents ouverts. La reprise déclenche un contrôle. Le navigateur relit les données toutes les dix secondes et après une action. **Actualiser** relit les résultats. Le bouton radio de **Surveillance** lance un contrôle individuel.
- Un changement d’URL recrée le service et efface son historique. Un changement de nom le conserve. La suppression d’un service supprime ses contrôles et ses incidents.

## API et tests

[Swagger UI](http://127.0.0.1:8000/docs) et [OpenAPI JSON](http://127.0.0.1:8000/openapi.json) sont générés par FastAPI. Dans Swagger, utilisez **Authorize** avec le mot de passe seul. Les lectures acceptant `demo` affichent les exemples par défaut. Passez `demo=false` pour les données réelles.

| Chemin | Méthode et rôle |
| --- | --- |
| `/health`, `/version` | GET, état du serveur et version |
| `/api/admin` | POST, vérifier le mot de passe |
| `/api/dashboard` | GET, résumé avec `hours=1`, `6` ou `24` |
| `/api/services`, `/api/services/{sid}` | GET et POST sur la collection, PATCH et DELETE par identifiant |
| `/api/checks/{sid}` | POST, vérification manuelle |
| `/api/checks`, `/api/logs` | GET, même historique filtrable par `service_id`, `q`, `status`, `limit`, `offset` |
| `/api/incidents` | GET, historique des interruptions et durées |
| `/api/settings` | GET et PUT, par exemple `{"interval":30}` |
| `/api/demo`, `/api/demo/reset` | GET des scénarios, POST avec `service_id` et `action` parmi `down`, `slow`, `restore`, POST sur reset pour réinitialiser |

Les dates de l’API sont en millisecondes Unix UTC. L’interface affiche l’heure locale. Exécutez les tests après l’installation manuelle.

```powershell
.\.venv\Scripts\python.exe -m pytest -q backend/tests
npm.cmd --prefix frontend run build
```

Les tests utilisent une base temporaire et des réponses réseau contrôlées. Ils couvrent les droits, les incidents, la rétention, le planificateur, la persistance des réglages et les restrictions réseau.

## Publication sur GitHub

Créez un dépôt vide sur GitHub ou utilisez un dépôt vide existant. Installez [Git pour Windows](https://git-scm.com/download/win). Dans le dossier extrait, remplacez les deux éléments en majuscules par les noms réels.

```powershell
git init -b main
git add .
git status
git commit -m "Smart Health Check - demo DevOps"
git remote add origin https://github.com/PROPRIETAIRE/DEPOT.git
git push -u origin main
```

Connectez-vous à GitHub dans la fenêtre ouverte par Git. Pour un dépôt contenant déjà des fichiers, clonez-le d’abord, créez une branche avec `git switch -c smart-health-check`, copiez le contenu du projet à la racine en vérifiant les conflits, puis poussez cette branche et ouvrez une pull request. Préservez les fichiers existants. Vérifiez que `.env`, la base et les dépendances sont absents du commit.

Dans **Actions**, vérifiez les étapes de `.github/workflows/ci.yml`. Les pull requests exécutent les tests, le build Vite, le build Docker et le démarrage de contrôle. Un push réussi sur `main` publie aussi `ghcr.io/proprietaire/depot:latest` et une image identifiée par le SHA complet du commit. Les noms d’image sont en minuscules. Le workflow utilise le jeton intégré avec `packages: write`. Si un paquet du même nom existe déjà, autorisez ce dépôt à y écrire dans les paramètres du paquet. [Guide GitHub Container Registry](https://docs.github.com/en/actions/tutorials/publish-packages/publish-docker-images).

## Azure Container Apps avec Azure for Students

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
$image = "ghcr.io/proprietaire/depot:SHA_DU_COMMIT"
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

## Organisation et limites connues

- `backend/main.py` branche les routes et APScheduler. `models.py` décrit les tables, `monitor.py` calcule les indicateurs et `probes.py` gère le réseau. Les composants React sont dans `frontend/src`. Vite, Tailwind CSS, Recharts, Lucide et Axios composent le client.
- Utilisez un seul worker Uvicorn et une seule réplique. Chaque processus démarrerait son propre planificateur. Cette version convient à une petite liste de services.
- À 60 secondes, 500 mesures couvrent environ 8 h 20 par service après remplacement des exemples. Les vérifications manuelles réduisent cette durée. Les incidents sont conservés séparément jusqu’à suppression du service ou réinitialisation de la démo.
- Il s’agit d’un contrôle de disponibilité HTTP depuis un seul emplacement. Le corps des réponses et les parcours utilisateurs ne sont pas testés. Un réseau imposant un proxy peut bloquer les contrôles. Les graphiques ne créent aucune mesure pendant l’arrêt du programme.
- Le mot de passe partagé convient à une démonstration limitée. Il n’y a ni comptes individuels, ni limitation des tentatives, ni alertes externes. Utilisez uniquement des données publiques. L’interface Swagger peut nécessiter Internet pour ses ressources externes.
