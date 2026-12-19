# Smart Health Check

Smart Health Check surveille la disponibilité et le temps de réponse des applications web. En cas de panne, il ouvre un incident et le clôt automatiquement dès que le service répond à nouveau.

La démo propose **10 services universitaires fictifs et 30 jours de données simulées**. Après la première installation, vous pouvez présenter le projet sans connexion Internet.

## Démarrage rapide

[Téléchargez le projet](https://github.com/abdo22c/Smart-Health-Check/archive/refs/heads/main.zip), extrayez le ZIP et choisissez une méthode.

### Windows · Démo interactive

1. Installez [Python 3.12](https://www.python.org/downloads/windows/) et [Node.js 24](https://nodejs.org/).
2. Double-cliquez sur **demo-windows.cmd** et laissez la console ouverte.
3. Ouvrez [la page de connexion](http://127.0.0.1:8000/login), choisissez **Administrateur** et saisissez le mot de passe temporaire affiché dans la console.

Le mot de passe change à chaque lancement. Pour arrêter le serveur, appuyez sur **Ctrl+C**.

### Docker · Démarrage en une commande

Lancez Docker Desktop, ouvrez un terminal dans le dossier qui contient `docker-compose.yml` et exécutez la commande suivante.

```sh
docker compose up --build
```

Ouvrez [le tableau de bord](http://127.0.0.1:8000). Par défaut, l’accès invité est en lecture seule.

Pour **activer les simulations**, copiez `.env.example` dans `.env`, choisissez un mot de passe pour `ADMIN_PASSWORD`, puis relancez Docker avec `docker compose up -d --force-recreate`. [Connectez-vous](http://127.0.0.1:8000/login) en tant qu’administrateur. Gardez le fichier `.env` privé.

Pour arrêter l’application, utilisez `docker compose down`. Le volume Docker conserve les données.

## Présenter une panne en deux minutes

1. Dans **Démonstration**, sélectionnez **API étudiants** et cliquez sur **Simuler une panne**.
2. Ouvrez le **Tableau de bord**. Le service passe au rouge et le nombre d’incidents actifs augmente.
3. Dans **Incidents**, ouvrez la chronologie de la panne.
4. Revenez dans **Démonstration**, sélectionnez la même API et cliquez sur **Rétablir le service**.
5. Montrez la durée de l’incident résolu, puis exportez les résultats depuis **Rapports**.

La simulation agit uniquement sur le campus fictif. Pour surveiller un vrai site, ouvrez **Surveillance → Ajouter un service** et choisissez une adresse HTTPS autorisée par l’administrateur.

## Pour aller plus loin

- [Page publique](http://127.0.0.1:8000/status) et [documentation de l’API](http://127.0.0.1:8000/docs) une fois le serveur démarré.
- [Interface React et Vite](frontend/src) et [API FastAPI avec SQLite](backend).
- [Guide technique](GUIDE.md) pour les comptes, les tests, les indicateurs, GitHub Actions, Prometheus et le déploiement sur Azure.
