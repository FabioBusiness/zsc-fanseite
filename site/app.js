// Lädt die JSON-Daten aus /data und füllt die Seite.
const TEAM = "ZSC Lions";
const state = { games: [], players: null, gamesView: "recent", sortKey: "pts" };

const $ = (sel) => document.querySelector(sel);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

async function load(name) {
  const res = await fetch(`data/${name}.json`, { cache: "no-cache" });
  if (!res.ok) throw new Error(name);
  return res.json();
}

const dateFmt = new Intl.DateTimeFormat("de-CH", { weekday: "short", day: "2-digit", month: "2-digit", year: "2-digit" });
const longFmt = new Intl.DateTimeFormat("de-CH", { weekday: "long", day: "numeric", month: "long" });

function parseDate(iso) {
  return iso ? new Date(iso) : null;
}

function resultFor(game) {
  if (!game.played) return null;
  const zscHome = game.home === TEAM;
  const own = zscHome ? game.homeScore : game.guestScore;
  const other = zscHome ? game.guestScore : game.homeScore;
  return own > other ? "win" : "loss";
}

function suffix(game) {
  if (game.shootout) return " n.P.";
  if (game.overtime) return " n.V.";
  return "";
}

// ---------- Hero ----------

function renderHero(games) {
  const nl = games.filter((g) => g.league === "NL");
  const next = nl.find((g) => !g.played);
  const last = [...nl].reverse().find((g) => g.played);

  const nextEl = $("#next-game");
  if (next) {
    const d = parseDate(next.date);
    const home = next.home === TEAM;
    nextEl.innerHTML = `
      <p class="eyebrow">Nächstes Spiel · ${home ? "Heim" : "Auswärts"}</p>
      <div class="matchup">
        <span class="team ${home ? "team--zsc" : ""}">${esc(next.home)}</span>
        <span class="vs">vs</span>
        <span class="team ${!home ? "team--zsc" : ""}">${esc(next.guest)}</span>
      </div>
      <p class="when">${esc(longFmt.format(d))}, ${esc(next.time)} Uhr</p>
      <p class="countdown" data-countdown="${esc(next.date)}"></p>`;
    tickCountdown();
  } else {
    nextEl.innerHTML = `<p class="eyebrow">Nächstes Spiel</p><p class="when">Zurzeit kein Spiel geplant.</p>`;
  }

  const lastEl = $("#last-game");
  if (last) {
    const r = resultFor(last);
    lastEl.innerHTML = `
      <p class="eyebrow">Letztes Resultat · <span class="pill pill--${r}">${r === "win" ? "Sieg" : "Niederlage"}</span></p>
      <div class="scoreline">
        <span class="team ${last.home === TEAM ? "team--zsc" : ""}">${esc(last.home)}</span>
        <span class="score">${last.homeScore}:${last.guestScore}<small>${suffix(last)}</small></span>
        <span class="team ${last.guest === TEAM ? "team--zsc" : ""}">${esc(last.guest)}</span>
      </div>
      <p class="when">${esc(longFmt.format(parseDate(last.date)))} · Drittel ${esc(last.periods.replace(/ \/ n\.[VP]/, ""))}</p>`;
  }
}

function tickCountdown() {
  const el = document.querySelector("[data-countdown]");
  if (!el) return;
  const target = new Date(el.dataset.countdown);
  const update = () => {
    const ms = target - new Date();
    if (ms <= 0) { el.textContent = "Das Spiel läuft oder ist vorbei."; return; }
    const d = Math.floor(ms / 864e5), h = Math.floor((ms % 864e5) / 36e5), m = Math.floor((ms % 36e5) / 6e4);
    el.textContent = `Noch ${d > 0 ? d + " T " : ""}${h} Std ${m} Min`;
  };
  update();
  setInterval(update, 30000);
}

function renderQuickStats(standings, players) {
  const zsc = standings.find((t) => t.team === TEAM);
  const el = $("#quick-stats");
  document.querySelectorAll("[data-season]").forEach((s) => (s.textContent = players?.season || ""));
  const team = players?.team || {};
  const top = players?.skaters?.[0];
  el.innerHTML = `
    <p class="eyebrow">Saison ${esc(players?.season || "")}</p>
    <dl class="kpis">
      ${zsc ? `<div><dt>Rang</dt><dd>${zsc.rank}.</dd></div><div><dt>Punkte</dt><dd>${zsc.pts}</dd></div>
      <div><dt>Tore</dt><dd>${zsc.gf}:${zsc.ga}</dd></div>` : ""}
      ${team.ppPct ? `<div><dt>Powerplay</dt><dd>${esc(team.ppPct)}</dd></div>` : ""}
      ${team.pkPct ? `<div><dt>Boxplay</dt><dd>${esc(team.pkPct)}</dd></div>` : ""}
      ${top ? `<div><dt>Topskorer</dt><dd class="small">${esc(top.name)} · ${top.pts}</dd></div>` : ""}
    </dl>`;
}

// ---------- Spiele ----------

function renderGames() {
  const nl = state.games.filter((g) => g.league === "NL");
  let list;
  if (state.gamesView === "recent") list = nl.filter((g) => g.played).slice(-6).reverse();
  else if (state.gamesView === "upcoming") list = nl.filter((g) => !g.played).slice(0, 6);
  else list = nl;

  $("#games-list").innerHTML = list.map((g) => {
    const r = resultFor(g);
    const d = parseDate(g.date);
    return `<li class="game ${r ? "game--" + r : ""}">
      <span class="game__date">${esc(dateFmt.format(d))}<br><small>${esc(g.time)}</small></span>
      <span class="game__team game__team--home ${g.home === TEAM ? "is-zsc" : ""}">${esc(g.home)}</span>
      <span class="game__score">${g.played ? `${g.homeScore}:${g.guestScore}<small>${suffix(g)}</small>` : "–:–"}</span>
      <span class="game__team ${g.guest === TEAM ? "is-zsc" : ""}">${esc(g.guest)}</span>
      <span class="game__flag">${r === "win" ? "S" : r === "loss" ? "N" : ""}</span>
    </li>`;
  }).join("") || `<li class="empty">Keine Spiele gefunden.</li>`;
}

// ---------- Tabelle ----------

function renderStandings(rows) {
  $("#standings tbody").innerHTML = rows.map((t) => `
    <tr class="${t.team === TEAM ? "is-zsc" : ""} ${[6, 10].includes(t.rank) ? "cut" : ""}">
      <td>${t.rank}</td>
      <td class="left">${esc(t.team)}</td>
      <td>${t.gp}</td>
      <td class="strong">${t.pts}</td>
      <td>${t.diff > 0 ? "+" : ""}${t.diff}</td>
      <td>${t.w}</td>
      <td>${t.otw + t.sow}</td>
      <td>${t.otl + t.sol}</td>
      <td>${t.l}</td>
      <td>${t.gf}:${t.ga}</td>
    </tr>`).join("");
}

// ---------- Spieler ----------

function renderSkaters() {
  const key = state.sortKey;
  const rows = [...state.players.skaters].sort((a, b) => b[key] - a[key] || b.pts - a.pts);
  $("#skaters tbody").innerHTML = rows.map((p, i) => `
    <tr class="${i < 3 ? "top" : ""}">
      <td>${esc(p.nr)}</td>
      <td class="left">${esc(p.name)}</td>
      <td>${p.gp}</td>
      <td class="${key === "g" ? "strong" : ""}">${p.g}</td>
      <td class="${key === "a" ? "strong" : ""}">${p.a}</td>
      <td class="${key === "pts" ? "strong" : ""}">${p.pts}</td>
      <td class="${key === "plusMinus" ? "strong" : ""}">${p.plusMinus > 0 ? "+" : ""}${p.plusMinus}</td>
      <td>${p.pim}</td>
      <td>${esc(p.toi)}</td>
    </tr>`).join("");
}

function renderGoalies(goalies) {
  $("#goalies").innerHTML = goalies.map((g) => `
    <li>
      <span class="goalie__name">#${esc(g.nr)} ${esc(g.name)}</span>
      <span class="goalie__pct">${esc(g.svsPct)}</span>
      <span class="goalie__meta">${g.gp} Spiele · ${g.ga} Gegentore · ${g.svs} Paraden</span>
    </li>`).join("");
}

// ---------- News ----------

function renderNews(items) {
  const fmt = new Intl.DateTimeFormat("de-CH", { day: "numeric", month: "short" });
  $("#news-list").innerHTML = items.map((n) => `
    <li><a href="${esc(n.url)}" target="_blank" rel="noopener">
      <span class="news__meta">${esc(fmt.format(new Date(n.date)))} · ${esc(n.category)}</span>
      <span class="news__title">${esc(n.title)}</span>
    </a></li>`).join("");
}

// ---------- Tabs ----------

function setupTabs(selector, attr, onChange) {
  const buttons = document.querySelectorAll(selector);
  buttons.forEach((b) => b.addEventListener("click", () => {
    buttons.forEach((x) => x.setAttribute("aria-selected", String(x === b)));
    onChange(b.dataset[attr]);
  }));
}

async function main() {
  const [standings, games, players, news, meta] = await Promise.all(
    ["standings", "games", "players", "news", "meta"].map((n) => load(n).catch(() => null))
  );
  if (games) { state.games = games; renderHero(games); renderGames(); }
  if (standings) renderStandings(standings);
  if (standings || players) renderQuickStats(standings || [], players);
  if (players) { state.players = players; renderSkaters(); renderGoalies(players.goalies); }
  if (news) renderNews(news);
  if (meta?.updated) $("#updated").textContent = new Date(meta.updated).toLocaleString("de-CH", { dateStyle: "medium", timeStyle: "short" });

  setupTabs("[data-games]", "games", (v) => { state.gamesView = v; renderGames(); });
  setupTabs("[data-sort]", "sort", (v) => { state.sortKey = v; renderSkaters(); });
}

main();
