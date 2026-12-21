# Züri 1930 · Inoffizielle ZSC-Lions-Fanseite

Tabelle, Resultate, Spielerstatistik und News der ZSC Lions auf einer Seite.

- `site/` ist die Website (HTML, CSS, JavaScript).
- `scripts/update_data.py` holt die Daten von zsclions.ch und speichert sie in `site/data/`.
- `.github/workflows/update-and-deploy.yml` führt das alle 30 Minuten aus und veröffentlicht die Seite auf GitHub Pages.

Lokal testen: `python scripts/update_data.py` und dann `python -m http.server -d site 8000`, danach http://localhost:8000 öffnen.
