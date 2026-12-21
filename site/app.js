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
  const played = nl.filter((g) => g.played);
  const last = played[played.length - 1];

  const nextEl = $("#next-game");
  if (next) {
    const d = parseDate(next.date);
    const home = next.home === TEAM;
    nextEl.innerHTML = `
      <p class="kicker">Nächstes Spiel · ${home ? "Heimspiel" : "Auswärts"}</p>
      <h1 class="matchup">
        <span class="${home ? "is-zsc" : ""}">${esc(next.home)}</span>
        <span class="matchup__vs">gegen</span>
        <span class="${!home ? "is-zsc" : ""}">${esc(next.guest)}</span>
      </h1>
      <p class="when">${esc(longFmt.format(d))} · ${esc(next.time)} Uhr${home ? " · Swiss Life Arena" : ""}</p>
      <div class="countdown" data-countdown="${esc(next.date)}"></div>`;
    tickCountdown();
  } else {
    nextEl.innerHTML = `<p class="kicker">Nächstes Spiel</p><h1 class="matchup">Spielpause</h1><p class="when">Zurzeit ist kein Spiel geplant.</p>`;
  }

  if (last) {
    const r = resultFor(last);
    $("#last-game").innerHTML = `
      <p class="kicker">Letztes Resultat <span class="pill pill--${r}">${r === "win" ? "Sieg" : "Niederlage"}</span></p>
      <div class="scoreline">
        <span class="${last.home === TEAM ? "is-zsc" : ""}">${esc(last.home)}</span>
        <strong>${last.homeScore}:${last.guestScore}<small>${suffix(last)}</small></strong>
        <span class="${last.guest === TEAM ? "is-zsc" : ""}">${esc(last.guest)}</span>
      </div>
      <p class="periods">${esc(longFmt.format(parseDate(last.date)))} · ${esc(last.periods.replace(/ \/ n\.[VP]/, ""))}</p>`;
  }

  const recent = played.slice(-5);
  $("#form").innerHTML = `<span class="form__label">Form</span>` + recent.map((g) => {
    const r = resultFor(g);
    const opp = g.home === TEAM ? g.guest : g.home;
    return `<span class="form__dot form__dot--${r}" title="${esc(opp)} ${g.homeScore}:${g.guestScore}">${r === "win" ? "S" : "N"}</span>`;
  }).join("");
}

function tickCountdown() {
  const el = document.querySelector("[data-countdown]");
  if (!el) return;
  const target = new Date(el.dataset.countdown);
  const update = () => {
    const ms = target - new Date();
    if (ms <= 0) { el.innerHTML = `<span class="cd cd--live">Das Spiel läuft oder ist vorbei</span>`; return; }
    const parts = [[Math.floor(ms / 864e5), "Tage"], [Math.floor((ms % 864e5) / 36e5), "Std"], [Math.floor((ms % 36e5) / 6e4), "Min"]];
    el.innerHTML = parts.map(([v, l]) => `<span class="cd"><b>${v}</b>${l}</span>`).join("");
  };
  update();
  setInterval(update, 30000);
}

function renderQuickStats(standings, players) {
  const zsc = standings.find((t) => t.team === TEAM);
  document.querySelectorAll("[data-season]").forEach((s) => (s.textContent = players?.season || ""));
  const team = players?.team || {};
  const top = players?.skaters?.[0];
  const items = [];
  if (zsc) items.push(["Tabellenrang", `${zsc.rank}.`], ["Punkte", zsc.pts], ["Torverhältnis", `${zsc.gf}:${zsc.ga}`]);
  if (team.ppPct) items.push(["Powerplay", team.ppPct]);
  if (team.pkPct) items.push(["Boxplay", team.pkPct]);
  if (top) items.push(["Topskorer", `${top.name.split(" ").slice(-1)[0]} · ${top.pts}`]);
  $("#quick-stats").innerHTML = items.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join("");
}

// ---------- Spiele ----------

function renderGames() {
  const nl = state.games.filter((g) => g.league === "NL");
  let list;
  if (state.gamesView === "recent") list = nl.filter((g) => g.played).slice(-6).reverse();
  else if (state.gamesView === "upcoming") list = nl.filter((g) => !g.played).slice(0, 6);
  else list = nl;

  swap($("#games-list"), list.map(gameRow).join("") || `<li class="empty">Keine Spiele gefunden.</li>`);
}

function gameRow(g) {
  const r = resultFor(g);
  const d = parseDate(g.date);
  return `<li class="game ${r ? "game--" + r : ""}">
    <span class="game__date">${esc(dateFmt.format(d))}<br><small>${esc(g.time)}</small></span>
    <span class="game__team game__team--home ${g.home === TEAM ? "is-zsc" : ""}">${esc(g.home)}</span>
    <span class="game__score">${g.played ? `${g.homeScore}:${g.guestScore}<small>${suffix(g)}</small>` : "–:–"}</span>
    <span class="game__team ${g.guest === TEAM ? "is-zsc" : ""}">${esc(g.guest)}</span>
  </li>`;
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
  swap($("#skaters tbody"), rows.map((p, i) => `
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
    </tr>`).join(""));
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

// ---------- Übersicht ----------

function renderOverview(standings, games, players, news) {
  if (games) {
    const played = games.filter((g) => g.league === "NL" && g.played).slice(-4).reverse();
    $("#ov-games").innerHTML = played.map(gameRow).join("");
  }
  if (standings) {
    const zsc = standings.find((t) => t.team === TEAM);
    const rows = standings.slice(0, 6);
    if (zsc && zsc.rank > 6) rows.push(zsc);
    $("#ov-table").innerHTML = rows.map((t) => `
      <li class="${t.team === TEAM ? "is-zsc" : ""}"><span class="mt__rank">${t.rank}</span>
      <span class="mt__team">${esc(t.team)}</span><span class="mt__gp">${t.gp} Sp.</span><span class="mt__pts">${t.pts}</span></li>`).join("");
  }
  if (players) {
    $("#ov-scorers").innerHTML = players.skaters.slice(0, 5).map((p, i) => `
      <li><span class="sc__rank">${i + 1}</span><span class="sc__name">${esc(p.name)}<small>${p.g} Tore · ${p.a} Assists</small></span><span class="sc__pts">${p.pts}</span></li>`).join("");
  }
  if (news) {
    const fmt = new Intl.DateTimeFormat("de-CH", { day: "numeric", month: "short" });
    $("#ov-news").innerHTML = news.slice(0, 4).map((n) => `
      <li><a href="${esc(n.url)}" target="_blank" rel="noopener"><span class="news__meta">${esc(fmt.format(new Date(n.date)))} · ${esc(n.category)}</span>
      <span class="ov-news__title">${esc(n.title)}</span></a></li>`).join("");
  }
}

// ---------- Unterseiten (Navigation über #name) ----------

const VIEWS = ["start", "spiele", "tabelle", "stats", "news", "community"];

let firstView = true;

function applyView(view) {
  document.querySelectorAll(".view").forEach((v) => (v.hidden = v.dataset.view !== view));
  document.querySelectorAll("[data-nav]").forEach((a) => a.setAttribute("aria-current", a.dataset.nav === view ? "page" : "false"));
  window.scrollTo({ top: 0, behavior: "instant" });
}

function showView() {
  const id = location.hash.slice(1);
  const view = VIEWS.includes(id) ? id : "start";
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (firstView || reduce) { firstView = false; applyView(view); return; }
  if (document.startViewTransition) {
    document.startViewTransition(() => applyView(view));
  } else {
    const current = document.querySelector(".view:not([hidden])");
    current?.classList.add("is-leaving");
    setTimeout(() => {
      current?.classList.remove("is-leaving");
      applyView(view);
      const next = document.querySelector(`.view[data-view="${view}"]`);
      next.classList.add("is-entering");
      next.addEventListener("animationend", () => next.classList.remove("is-entering"), { once: true });
    }, 180);
  }
}

// Sanftes Einblenden beim Umschalten von Listen (Tabs)
function swap(el, html) {
  el.classList.remove("is-swapping");
  void el.offsetWidth;
  el.innerHTML = html;
  el.classList.add("is-swapping");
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
  showView();
  addEventListener("hashchange", showView);
  const [standings, games, players, news, meta] = await Promise.all(
    ["standings", "games", "players", "news", "meta"].map((n) => load(n).catch(() => null))
  );
  if (games) { state.games = games; renderHero(games); renderGames(); }
  if (standings) renderStandings(standings);
  if (standings || players) renderQuickStats(standings || [], players);
  if (players) { state.players = players; renderSkaters(); renderGoalies(players.goalies); }
  if (news) renderNews(news);
  renderOverview(standings, games, players, news);
  if (meta?.updated) $("#updated").textContent = new Date(meta.updated).toLocaleString("de-CH", { dateStyle: "medium", timeStyle: "short" });

  setupTabs("[data-games]", "games", (v) => { state.gamesView = v; renderGames(); });
  setupTabs("[data-sort]", "sort", (v) => { state.sortKey = v; renderSkaters(); });
}

main();
