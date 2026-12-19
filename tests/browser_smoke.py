"""End-to-end test against the built app with an isolated temporary database.
Run from the repository root, after installing Playwright and building frontend.
"""

import os
import secrets
import shutil
import socket
import subprocess
import sys
import tempfile
import time
import urllib.request
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

ADMIN = secrets.token_urlsafe()
OBSERVER = secrets.token_urlsafe()
save = os.getenv("SCREEN_DIR")


def run(p, base):
    errors = []
    p.on("pageerror", lambda e: errors.append(str(e)))
    p.on(
        "console",
        lambda msg: (
            errors.append(msg.text) if msg.type in ("error", "warning") else None
        ),
    )
    p.set_default_timeout(7000)
    p.set_viewport_size({"width": 1440, "height": 980})

    def button(label):
        return p.get_by_role("button", name=label, exact=True).first

    def click(label):
        button(label).click()

    def see(text):
        expect(p.get_by_text(text, exact=True).first).to_be_visible()

    def nav(key, marker):
        p.locator('nav a[href="#' + key + '"]').click()
        p.locator(marker).first.wait_for()

    def shot(name):
        if save:
            p.screenshot(path=save + "/" + name + ".png", full_page=True)

    def login(role, pwd):
        p.goto(base + "/login", wait_until="networkidle")
        p.locator("select").select_option(role)
        p.locator("[name=password]").fill(pwd)
        click("Se connecter")
        p.locator(".metrics").wait_for()

    def modal(label):
        p.locator("dialog").get_by_role("button", name=label, exact=True).click()

    def simulate(target, action):
        click("Simuler")
        p.locator("dialog select").select_option(label=target)
        p.locator("dialog .scenario").filter(has_text=action).click()
        p.locator("dialog").wait_for(state="detached")
        p.get_by_role("status").first.wait_for()
        p.wait_for_timeout(450)

    p.goto(base, wait_until="networkidle")
    see("Invité")
    assert p.locator('nav a[href="#logs"]').count() == 0
    click("Simuler")
    see("Connexion administrateur")
    assert p.locator("fieldset:disabled").count() == 1
    p.get_by_text("Connexion administrateur").click()
    p.get_by_text("Explorer la démo en lecture seule").click()
    p.locator(".metrics").wait_for()
    login("observer", OBSERVER)
    see("Observateur")
    nav("monitoring", "table")
    assert button("Ajouter un service").count() == 0
    nav("reports", ".summary")
    nav("infrastructure", ".service-grid")
    click("Profil")
    click("Se déconnecter")
    see("Invité")
    print("Guest, observer, logout OK", flush=True)
    login("admin", ADMIN)
    p.locator(".wheel .recharts-sector").first.wait_for()
    assert p.locator(".recharts-surface").count() == 4
    p.locator(".wheel .recharts-sector").first.hover(force=True)
    p.locator(".chart").first.hover()
    p.locator(".chart-tip").wait_for()
    p.locator(".history .uptime i").first.hover()
    p.get_by_role("tooltip").first.wait_for()
    for label in ["1 h", "7 j", "30 j", "24 h"]:
        with p.expect_response(lambda r: "/api/dashboard?" in r.url) as res:
            click(label)
        assert res.value.ok
        p.wait_for_timeout(300)
    click("Changer de thème")
    expect(p.locator("html")).to_have_attribute("data-theme", "dark")
    click("Menu")
    click("Menu")
    click("Changer de thème")
    click("Actualiser")
    click("Notifications")
    p.locator('[title="Tout marquer comme lu"]').click()
    click("Notifications")
    click("Recherche globale")
    p.locator("dialog input").fill("moodle")
    p.locator(".finder a").first.click()
    see("P95")
    shot("details")
    p.locator('a[href="#monitoring"]').last.click()
    nav("dashboard", ".metrics")
    p.locator(".distribution-key a").first.click()
    p.locator("tbody .badge.up").first.wait_for()
    nav("dashboard", ".metrics")
    simulate("Service de paiement", "Rétablir")
    expect(p.locator(".metric").nth(3).locator("strong")).to_have_text("0")
    simulate("Portail universitaire", "Simuler une panne")
    expect(p.locator(".metric").nth(3).locator("strong")).to_have_text("1")
    p.locator(".event").first.click()
    see("Échec détecté")
    modal("Fermer")
    nav("dashboard", ".metrics")
    simulate("Portail universitaire", "Simuler une erreur")
    simulate("Portail universitaire", "Simuler une latence")
    expect(p.locator(".metric").nth(5).locator("strong")).to_have_text("2")
    simulate("Portail universitaire", "Rétablir")
    expect(p.locator(".metric").nth(3).locator("strong")).to_have_text("0")
    print("Dashboard, tooltips, themes, outage/500/latency/recovery OK", flush=True)
    nav("demo", ".scenarios")
    p.locator(".scenarios button").first.click()
    see("Indisponible")
    click("Réinitialiser la démonstration")
    modal("Réinitialiser")
    see("Démonstration réinitialisée")
    nav("monitoring", "table")
    shot("services")
    click("Suivant")
    click("Précédent")
    click("Vue grille")
    p.locator(".service-grid .service").filter(
        has_text="Portail universitaire"
    ).wait_for()
    shot("grid")
    p.get_by_label("Tri", exact=True).select_option("ms")
    p.get_by_label("Statut", exact=True).select_option("slow")
    assert p.locator(".service-grid>.card").count() == 1
    p.get_by_label("Statut", exact=True).select_option("")
    p.locator("input[type=search]").fill("portail")
    click("Vue tableau")
    click("Mettre en pause")
    p.locator("tbody .badge.paused").wait_for()
    click("Reprendre")
    p.locator("tbody .badge.up").wait_for()
    click("Vérifier maintenant")
    see("Contrôle effectué")
    click("Modifier")
    p.locator("[name=service]").fill("Portail spécial")
    modal("Enregistrer")
    p.locator("tbody .service").filter(has_text="Portail spécial").wait_for()
    click("Supprimer")
    modal("Confirmer la suppression")
    see("Service supprimé")
    click("Ajouter un service")
    p.locator("[name=service]").fill("Exemple")
    p.locator("dialog select").select_option("https://example.com/")
    modal("Ajouter et vérifier")
    p.locator("tbody .service").filter(has_text="Exemple").wait_for(timeout=15000)
    print("Real target row:", p.locator("tbody").inner_text()[:150], flush=True)
    expect(p.locator(".source-label")).to_contain_text("Données réelles")
    click("Source des données")
    click("Retour à la démo")
    p.locator("tbody .service").first.wait_for()
    nav("incidents", "table")
    p.get_by_label("Type d’incident").select_option("critical")
    p.locator("input[type=date]").first.fill("2020-01-01")
    click("Effacer les filtres")
    click("Suivant")
    click("Précédent")
    p.locator("tbody .icon").first.click()
    see("Incident ouvert")
    modal("Fermer")
    shot("incidents")
    print("Service lifecycle, views, sources, incident timeline OK", flush=True)
    nav("logs", "tbody tr")
    click("Suivant")
    see("Page 2")
    click("Précédent")
    p.get_by_label("Actualisation auto.").uncheck()
    p.locator("input[type=search]").fill("paiement")
    p.get_by_label("Résultat", exact=True).select_option("down")
    p.locator("tbody .badge.down").first.wait_for()
    p.locator("tbody .icon").first.click()
    see_log = p.locator("tr.logdetail")
    expect(see_log).to_contain_text("Simulation interne")
    shot("logs")
    with p.expect_download() as export:
        click("Exporter CSV")
    data = export.value.path().read_text("utf-8-sig")
    assert "Service de paiement" in data and "503" in data and "Moodle" not in data
    nav("reports", ".summary")
    with p.expect_download() as export:
        click("Exporter CSV")
    assert "Disponibilité" in export.value.path().read_text("utf-8-sig")
    p.evaluate('window.print=()=>document.documentElement.dataset.printed="yes"')
    click("Imprimer")
    expect(p.locator("html")).to_have_attribute("data-printed", "yes")
    pdf = p.pdf(format="A4", landscape=True)
    assert len(pdf) > 10000
    shot("reports")
    nav("settings", "form")
    p.locator("[name=interval]").select_option("30")
    p.locator("[name=timeout]").fill("4")
    p.locator("[name=threshold]").fill("880")
    click("Enregistrer")
    see("Configuration enregistrée")
    p.locator(".check input").first.uncheck()
    p.locator(".check input").first.check()
    p.locator(".settings select").last.select_option("dark")
    click("Réinitialiser la démonstration")
    modal("Réinitialiser")
    see("Démonstration réinitialisée")
    nav("infrastructure", ".service-grid")
    see("Base SQLite")
    for path in ("docs", "metrics", "ready", "health", "version", "openapi.json"):
        assert p.request.get(base + "/" + path).ok
    print("Logs, export, print, settings and infrastructure OK", flush=True)
    for w in [375, 768, 1280]:
        p.set_viewport_size({"width": w, "height": 840})
        for page in [
            "dashboard",
            "monitoring",
            "incidents",
            "logs",
            "reports",
            "settings",
            "infrastructure",
            "demo",
            "service/1",
        ]:
            if w < 1040:
                click("Menu")
            if page == "service/1":
                if w < 1040:
                    click("Fermer le menu")
                p.locator('main a[href^="#service/"]').first.click()
                see("P95")
            else:
                nav(
                    page,
                    {
                        "dashboard": ".metrics",
                        "monitoring": ".service-grid" if w < 700 else "table",
                        "incidents": ".summary",
                        "logs": "table",
                        "reports": ".summary",
                        "settings": "form",
                        "infrastructure": ".service-grid",
                        "demo": ".scenarios",
                    }[page],
                )
            p.wait_for_timeout(200)
            if w == 375 and page in ("monitoring", "demo", "service/1"):
                shot("mobile" + page.replace("/", ""))
            assert p.evaluate("document.body.scrollWidth") <= w + 1, (page, w)
    p.locator(".aside-bottom>a").click()
    p.locator(".public-row").first.wait_for()
    assert p.locator(".public-row").count() == 10
    p.get_by_label("Source", exact=True).select_option("false")
    see("Aucun service publié")
    assert not errors, errors[:6]
    print("Responsive navigation, public status and clean console OK", flush=True)


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as tmp, socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
        sock.close()
        base = "http://127.0.0.1:" + str(port)
        env = dict(
            os.environ,
            ADMIN_PASSWORD=ADMIN,
            OBSERVER_PASSWORD=OBSERVER,
            ADMIN_PASSWORD_HASH="",
            OBSERVER_PASSWORD_HASH="",
            PUBLIC_TARGETS="",
            APPROVED_TARGETS="https://example.com/",
            DATABASE_PATH=str(Path(tmp) / "smoke.db"),
        )
        proc = subprocess.Popen(
            [
                os.environ.get("BACKEND_PYTHON", sys.executable),
                "-m",
                "uvicorn",
                "backend.main:app",
                "--port",
                str(port),
                "--log-level",
                "warning",
            ],
            env=env,
        )
        try:
            for _ in range(100):
                try:
                    if (
                        urllib.request.build_opener(urllib.request.ProxyHandler({}))
                        .open(base + "/ready", timeout=1)
                        .status
                        == 200
                    ):
                        break
                except OSError:
                    time.sleep(0.1)
            with sync_playwright() as pw:
                b = pw.chromium.launch(
                    executable_path=os.getenv("CHROME_PATH")
                    or shutil.which("google-chrome")
                )
                run(b.new_page(), base)
                b.close()
        finally:
            proc.terminate()
            proc.wait(timeout=10)
