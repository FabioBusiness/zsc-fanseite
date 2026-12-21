// Lädt die JSON-Daten aus /data und füllt die Seite.
const TEAM = "ZSC Lions";
const state = { games: [], players: null, gamesView: "recent", sortKey: "pts", logos: {} };

// Hauptfarben der Clubs (für den geteilten Teamkopf)
const TEAM_COLORS = {
  "ZSC Lions": "#2a6ebb", "SC Bern": "#d0021b", "EV Zug": "#0a4da2", "HC Ambri-Piotta": "#1b3f8b",
  "SCL Tigers": "#f2b705", "Genève-Servette HC": "#8c1d2c", "Lausanne HC": "#0b2d6b", "HC Lugano": "#1a1a1a",
  "HC Ajoie": "#f1c400", "Fribourg-Gottéron": "#2b2b2b", "SC Rapperswil-Jona Lakers": "#00467f",
  "EHC Kloten": "#c8102e", "HC Davos": "#0a3a8a", "EHC Biel-Bienne": "#e30613",
};
function teamColor(team) { return TEAM_COLORS[team] || "#333333"; }
function textOn(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return 0.299 * r + 0.587 * g + 0.114 * b > 160 ? "#111111" : "#ffffff";
}

// Team-Logo als <img>, oder nichts, wenn keins vorhanden ist
function logo(team, cls = "logo") {
  const src = state.logos[team];
  return src ? `<img class="${cls}" src="${esc(src)}" alt="" width="40" height="40" loading="lazy">` : "";
}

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
        <span class="${home ? "is-zsc" : ""}">${logo(next.home, "hero-logo")}${esc(next.home)}</span>
        <span class="matchup__vs">gegen</span>
        <span class="${!home ? "is-zsc" : ""}">${logo(next.guest, "hero-logo")}${esc(next.guest)}</span>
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
  const target = (k) => (["Tabellenrang", "Punkte", "Torverhältnis"].includes(k) ? "#tabelle" : "#stats");
  $("#quick-stats").innerHTML = items.map(([k, v]) => `<a class="kpi-link" href="${target(k)}"><dl><dt>${esc(k)}</dt><dd>${esc(v)}</dd></dl></a>`).join("")
    + (top ? `<a class="kpi-link kpi-top" href="#stats"><dl><dt>Topskorer</dt><dd>${esc(top.name.split(" ").slice(-1)[0])}<span>#${esc(top.nr)} · ${esc(top.pts)} Pkt.</span></dd></dl></a>` : "");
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
  const tag = g.hasDetail ? "a" : "div";
  const href = g.hasDetail ? ` href="#spiel-${esc(g.id)}"` : "";
  return `<li class="game ${r ? "game--" + r : ""} ${g.hasDetail ? "game--link" : ""}"><${tag} class="game__in"${href}>
    <span class="game__date">${esc(dateFmt.format(d))}<br><small>${esc(g.time)}</small></span>
    <span class="game__team game__team--home ${g.home === TEAM ? "is-zsc" : ""}"><span>${esc(g.home)}</span>${logo(g.home)}</span>
    <span class="game__score">${g.played ? `${g.homeScore}:${g.guestScore}<small>${suffix(g)}</small>` : "–:–"}${state.highlights?.[g.id] ? `<span class="game__video" title="Video-Zusammenfassung vorhanden">▶ Video</span>` : ""}</span>
    <span class="game__team ${g.guest === TEAM ? "is-zsc" : ""}">${logo(g.guest)}<span>${esc(g.guest)}</span></span>
  </${tag}></li>`;
}

// ---------- Spiel-Detail ----------

const PERIOD_NAMES = { "1": "1. Drittel", "2": "2. Drittel", "3": "3. Drittel", OT: "Verlängerung" };

async function showGame(id) {
  const g = state.games.find((x) => x.id === id);
  const hero = $("#gd-hero");
  if (!g) { hero.innerHTML = `<div class="wrap"><p>Spiel nicht gefunden.</p></div>`; return; }
  const r = resultFor(g);
  hero.innerHTML = `
    <div class="wrap gd-hero__in">
      <p class="kicker">${esc(longFmt.format(parseDate(g.date)))} · ${esc(g.time)} Uhr · ${esc(g.league === "NL" ? "National League" : g.league)}
        ${r ? `<span class="pill pill--${r}">${r === "win" ? "Sieg" : "Niederlage"}</span>` : ""}</p>
      <div class="gd-score">
        <span class="gd-team ${g.home === TEAM ? "is-zsc" : ""}"><span>${esc(g.home)}</span>${logo(g.home, "gd-logo")}</span>
        <strong>${g.homeScore ?? "–"}:${g.guestScore ?? "–"}<small>${suffix(g)}</small></strong>
        <span class="gd-team ${g.guest === TEAM ? "is-zsc" : ""}">${logo(g.guest, "gd-logo")}<span>${esc(g.guest)}</span></span>
      </div>
      <p class="gd-periods">${esc(g.periods.replace(/ \/ n\.[VP]/, ""))}</p>
      <p class="gd-meta" id="gd-meta"></p>
    </div>
    ${videoBlock(state.highlights?.[g.id])}`;
  $("#gd-verlauf").innerHTML = `<p class="muted">Lade Spieldaten…</p>`;
  $("#gd-statistik").innerHTML = "";
  let d;
  try { d = await load(`games/${id}`); } catch { $("#gd-verlauf").innerHTML = `<p class="muted">Für dieses Spiel gibt es keine Details.</p>`; return; }
  const meta = [d.arena, d.spectators && `${d.spectators} Zuschauer`].filter(Boolean).join(" · ");
  $("#gd-meta").textContent = meta;
  renderTimeline(g, d);
  renderGameStats(g, d);
}

// Video-Zusammenfassung vom YouTube-Kanal der National League
function videoBlock(v) {
  if (!v) return "";
  const url = `https://www.youtube.com/watch?v=${encodeURIComponent(v.videoId)}`;
  return `<div class="wrap gd-video">
    <div class="gd-video__frame">
      <iframe src="https://www.youtube-nocookie.com/embed/${encodeURIComponent(v.videoId)}" title="${esc(v.title)}" loading="lazy"
        allow="accelerometer; encrypted-media; gyroscope; picture-in-picture; fullscreen" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe>
    </div>
    <p class="gd-video__src">Zusammenfassung: <a href="${url}" target="_blank" rel="noopener">${esc(v.title)} ↗</a> · Quelle: National League auf YouTube</p>
  </div>`;
}

function renderTimeline(g, d) {
  const evs = d.events.filter((e) => e.type === "goal" || e.type === "penalty");
  // Neuestes Ereignis zuerst: Spielende oben, Spielbeginn unten
  const periods = [...new Set(evs.map((e) => e.period))].reverse();
  const goals = evs.filter((e) => e.type === "goal");
  const pens = evs.filter((e) => e.type === "penalty");
  const pim = (side) => pens.filter((e) => e.team === side).reduce((a, e) => a + (e.minutes || 0), 0);
  const summary = `
    <div class="gd-summary">
      <div><span>Tore</span><b>${goals.filter((e) => e.team === "home").length} : ${goals.filter((e) => e.team === "guest").length}</b></div>
      ${d.stats?.sog ? `<div><span>Schüsse aufs Tor</span><b>${d.stats.sog[0]} : ${d.stats.sog[1]}</b></div>` : ""}
      <div><span>Strafminuten</span><b>${pim("home")} : ${pim("guest")}</b></div>
      ${d.bestPlayers?.length ? `<div><span>Best Player</span><b class="small">${d.bestPlayers.map((p) => `#${esc(p.nr)} ${esc(p.name)}`).join(", ")}</b></div>` : ""}
    </div>
    ${legend(g)}`;
  const body = periods.map((p) => `
    <h3 class="gd-period">${PERIOD_NAMES[p] || esc(p)}</h3>
    <ol class="timeline">${evs.filter((e) => e.period === p).reverse().map(eventRow).join("")}</ol>`).join("");
  $("#gd-verlauf").innerHTML = summary + (body || `<p class="muted">Keine Ereignisse erfasst.</p>`);
}

function legend(g) {
  const side = (team, cls) => {
    const c = teamColor(team);
    return `<span class="gd-side ${cls}" style="background:${c};color:${textOn(c)}">${logo(team)}${esc(team)}</span>`;
  };
  return `<div class="gd-legend">${side(g.home, "")}${side(g.guest, "gd-side--r")}</div>`;
}

function eventRow(e) {
  const isGoal = e.type === "goal";
  const detail = isGoal
    ? (e.assists.length ? `Assist: ${e.assists.map(esc).join(", ")}` : "ohne Assist")
    : `${e.minutes ?? ""}' ${esc(e.reason)}`;
  return `<li class="ev ev--${e.team} ev--${e.type}">
    <span class="ev__time">${esc(e.time)}</span>
    <span class="ev__card">
      <span class="ev__icon">${isGoal ? "Tor" : "Strafe"}</span>
      <span class="ev__who"><b>${esc(e.player)}</b><small>${detail}</small></span>
      ${isGoal ? `<span class="ev__score">${esc(e.score)}</span>` : ""}
    </span>
  </li>`;
}

function renderGameStats(g, d) {
  const st = d.stats || {};
  const pct = (v) => (v == null ? "–" : `${Math.round(v)}%`);
  const rows = [
    ["Schüsse aufs Tor", st.sog],
    ["Schüsse neben das Tor", st.missed],
    ["Geblockte Schüsse", st.blocked],
    ["Gewonnene Bullys", st.faceoffs],
    ["Bullys in %", st.foPct, pct],
    ["Strafminuten", st.pim],
    ["Powerplay-Tore", st.ppg],
    ["Powerplay-Chancen", st.ppOpp],
    ["Powerplay in %", st.ppPct, pct],
    ["Boxplay in %", st.pkPct, pct],
  ].filter(([, v]) => Array.isArray(v));
  const bars = rows.map(([label, [h, a], fmt]) => {
    const f = fmt || ((x) => x);
    const total = (+h || 0) + (+a || 0) || 1;
    const hp = ((+h || 0) / total) * 100;
    return `<div class="cmp">
      <div class="cmp__head"><b>${esc(f(h))}</b><span>${esc(label)}</span><b>${esc(f(a))}</b></div>
      <div class="cmp__bar"><span class="cmp__h ${g.home === TEAM ? "is-zsc" : ""}" style="width:${hp}%"></span><span class="cmp__a ${g.guest === TEAM ? "is-zsc" : ""}" style="width:${100 - hp}%"></span></div>
    </div>`;
  }).join("");
  const sp = st.sogByPeriod;
  const periodTable = sp ? `
    <h3>Schüsse pro Drittel</h3>
    <div class="table-scroll"><table>
      <thead><tr><th class="left">Team</th>${sp.labels.map((l) => `<th>${esc(l.replace("P", ". Dr.").replace("OT", "Verl."))}</th>`).join("")}<th>Total</th></tr></thead>
      <tbody>
        <tr><td class="left">${esc(g.home)}</td>${sp.home.map((v) => `<td>${v}</td>`).join("")}<td class="strong">${sp.home.reduce((a, b) => a + b, 0)}</td></tr>
        <tr><td class="left">${esc(g.guest)}</td>${sp.guest.map((v) => `<td>${v}</td>`).join("")}<td class="strong">${sp.guest.reduce((a, b) => a + b, 0)}</td></tr>
      </tbody></table></div>` : "";
  const officials = d.referees ? `<p class="muted gd-officials">Schiedsrichter: ${esc(d.referees)}${d.linesmen ? ` · Linienrichter: ${esc(d.linesmen)}` : ""}</p>` : "";
  $("#gd-statistik").innerHTML = rows.length
    ? `${legend(g)}
       <div class="cmp-list">${bars}</div>${periodTable}${officials}`
    : `<p class="muted">Keine Statistik verfügbar.</p>`;
}

// ---------- Tabelle ----------

function renderStandings(rows) {
  $("#standings tbody").innerHTML = rows.map((t) => `
    <tr class="${t.team === TEAM ? "is-zsc" : ""} ${[6, 10].includes(t.rank) ? "cut" : ""}">
      <td>${t.rank}</td>
      <td class="left"><span class="team-cell">${logo(t.team)}${esc(t.team)}</span></td>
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

const SOURCE_CLASS = { "ZSC Lions": "src--club", "National League": "src--nl", "SRF Sport": "src--srf" };

function newsMeta(n, fmt) {
  const cat = n.category === "Disziplinar" ? `<span class="news__flag">Strafe / Sperre</span>` : "";
  return `<span class="news__meta"><span class="src ${SOURCE_CLASS[n.source] || ""}">${esc(n.source)}</span>${esc(fmt.format(new Date(n.date)))}${cat}</span>`;
}

function newsGroup(dateStr) {
  const d = new Date(dateStr + "T12:00");
  const today = new Date(); today.setHours(12, 0, 0, 0);
  const diff = Math.round((today - d) / 864e5);
  if (diff <= 0) return "Heute";
  if (diff === 1) return "Gestern";
  if (diff < 7) return "Diese Woche";
  return new Intl.DateTimeFormat("de-CH", { month: "long", year: "numeric" }).format(d);
}

function renderNews(items) {
  state.news = items;
  const day = new Intl.DateTimeFormat("de-CH", { weekday: "short", day: "numeric", month: "short" });
  const list = state.newsFilter && state.newsFilter !== "alle" ? items.filter((n) => n.source === state.newsFilter) : items;
  const groups = [];
  for (const n of list) {
    const g = newsGroup(n.date);
    if (!groups.length || groups[groups.length - 1].name !== g) groups.push({ name: g, items: [] });
    groups[groups.length - 1].items.push(n);
  }
  swap($("#news-list"), groups.map((g) => `
    <li class="news-group">
      <h3 class="news-group__title">${esc(g.name)}</h3>
      <ul class="news-rows">${g.items.map((n) => `
        <li><a class="news-row" href="${esc(n.url)}" target="_blank" rel="noopener">
          <span class="news-row__date">${esc(day.format(new Date(n.date + "T12:00")))}</span>
          <span class="src ${SOURCE_CLASS[n.source] || ""}">${esc(n.source)}</span>
          <span class="news-row__title">${esc(n.title)}${n.category === "Disziplinar" ? ` <span class="news__flag">Strafe / Sperre</span>` : ""}</span>
          <span class="news-row__go" aria-hidden="true">↗</span>
        </a></li>`).join("")}
      </ul>
    </li>`).join("") || `<li class="empty">Keine News in dieser Kategorie.</li>`);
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
      <span class="mt__team">${logo(t.team)}${esc(t.team)}</span><span class="mt__gp">${t.gp} Sp.</span><span class="mt__pts">${t.pts}</span></li>`).join("");
  }
  if (players) {
    $("#ov-scorers").innerHTML = players.skaters.slice(0, 5).map((p, i) => `
      <li><span class="sc__rank">${i + 1}</span><span class="sc__name">${esc(p.name)}<small>${p.g} Tore · ${p.a} Assists</small></span><span class="sc__pts">${p.pts}</span></li>`).join("");
  }
  if (news) {
    const fmt = new Intl.DateTimeFormat("de-CH", { day: "numeric", month: "short" });
    $("#ov-news").innerHTML = news.slice(0, 5).map((n) => `
      <li><a href="${esc(n.url)}" target="_blank" rel="noopener">${newsMeta(n, fmt)}
      <span class="ov-news__title">${esc(n.title)}</span></a></li>`).join("");
  }
}

// ---------- Unterseiten (Navigation über #name) ----------

const VIEWS = ["start", "spiele", "tabelle", "stats", "news", "community", "club"];

let firstView = true;

function applyView(view) {
  document.querySelectorAll(".view").forEach((v) => (v.hidden = v.dataset.view !== view));
  const navOf = { spiel: "spiele", station: "club" };
  document.querySelectorAll("[data-nav]").forEach((a) => a.setAttribute("aria-current", a.dataset.nav === (navOf[view] || view) ? "page" : "false"));
  if (view === "club") requestAnimationFrame(() => window.dispatchEvent(new Event("roadresize")));
  window.scrollTo({ top: 0, behavior: "instant" });
}

function showView() {
  const id = location.hash.slice(1);
  const isGame = id.startsWith("spiel-");
  const isStation = id.startsWith("zsc-");
  const view = isGame ? "spiel" : isStation ? "station" : VIEWS.includes(id) ? id : "start";
  if (isStation) showStation(+id.slice(4));
  if (isGame && state.games.length) {
    showGame(id.slice(6));
    document.querySelectorAll("[data-gd]").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.gd === "verlauf")));
    $("#gd-verlauf").hidden = false; $("#gd-statistik").hidden = true;
  }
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

// ---------- Ideen-Box (Cusdis) ----------

function setupIdeas() {
  const box = $("#ideas-box");
  const id = window.ZUERI1930?.cusdisAppId;
  if (!id) {
    box.innerHTML = `<p class="soon-note"><span class="badge">Kommt bald</span> Die Ideen-Box wird gerade eingerichtet.</p>`;
    return;
  }
  box.innerHTML = `<div id="cusdis_thread" data-host="https://cusdis.com" data-app-id="${esc(id)}"
    data-page-id="ideen-box" data-page-url="${esc(location.origin + location.pathname)}#community" data-page-title="Ideen-Box" data-theme="auto"></div>`;
  window.CUSDIS_LOCALE = undefined;
  const lang = document.createElement("script");
  lang.src = "https://cusdis.com/js/widget/lang/de.js";
  lang.onload = () => {
    const w = document.createElement("script");
    w.src = "https://cusdis.com/js/cusdis.es.js";
    w.async = true;
    document.body.appendChild(w);
  };
  document.body.appendChild(lang);
}

// ---------- Tabs ----------

function setupTabs(selector, attr, onChange) {
  const buttons = document.querySelectorAll(selector);
  buttons.forEach((b) => b.addEventListener("click", () => {
    buttons.forEach((x) => x.setAttribute("aria-selected", String(x === b)));
    onChange(b.dataset[attr]);
  }));
}


// ---------- Eis-Spiel: Puck auf dem Feld, Maus ist der Schläger, Tore links und rechts ----------
function setupIce() {
  const hero = $(".hero"), cv = $("#hero-ice"), rinkSvg = $(".hero__rink");
  if (!hero || !cv || !rinkSvg || !matchMedia("(hover: hover) and (pointer: fine)").matches || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  hero.classList.add("hero--game");
  const ctx = cv.getContext("2d");
  const R = 12, FRICTION = 0.986, MAX = 22;
  // Masse im SVG-Spielfeld (viewBox 600 x 300)
  const V = { x0: 6, y0: 6, x1: 594, y1: 294, r: 90, goalL: 50, goalR: 550, mouth: 22, depth: 16 };
  let w = 0, h = 0, raf = 0, inside = false, S = 1, L = 0, T = 0;
  const stick = { x: 0, y: 0, px: 0, py: 0, vx: 0, vy: 0 };
  const puck = { x: 0, y: 0, vx: 0, vy: 0, z: 0, vz: 0, live: false }, trail = [];
  let celebrate = null, resetTimer = 0;
  const X = (vx) => L + vx * S, Y = (vy) => T + vy * S;

  const size = () => {
    const dpr = Math.min(devicePixelRatio || 1, 2);
    const ow = w, oh = h;
    w = hero.clientWidth; h = hero.clientHeight;
    cv.width = w * dpr; cv.height = h * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    // Puck und Spur in Spielfeld-Einheiten merken, damit sie bei neuer Grösse am gleichen Ort bleiben
    const toV = (o) => ({ x: (o.x - L) / S, y: (o.y - T) / S });
    const pv = toV(puck), tv = trail.map(toV);
    const W = Math.max(300, Math.min(w - 60, (h - 30) * 2));
    rinkSvg.style.width = W + "px";
    S = W / 600; L = (w - W) / 2; T = (h - W / 2) / 2;
    if (!ow) drop();
    else if (ow !== w || oh !== h) {
      puck.x = X(pv.x); puck.y = Y(pv.y);
      trail.forEach((t, i) => { t.x = X(tv[i].x); t.y = Y(tv[i].y); });
      keepIn(puck, R);
    }
    draw();
  };
  function drop() {
    puck.x = X(300); puck.y = Y(150); puck.vx = puck.vy = 0;
    puck.z = 140; puck.vz = 0; puck.live = false; trail.length = 0;
    start();
  }
  // Hält einen Kreis innerhalb der Bande (abgerundetes Rechteck); gibt die Normale zurück, falls er anstösst
  function keepIn(o, rad) {
    const x0 = X(V.x0) + rad, x1 = X(V.x1) - rad, y0 = Y(V.y0) + rad, y1 = Y(V.y1) - rad;
    const cr = Math.max(V.r * S - rad, 0);
    const cx = Math.min(Math.max(o.x, x0 + cr), x1 - cr), cy = Math.min(Math.max(o.y, y0 + cr), y1 - cr);
    const inCorner = (o.x < x0 + cr || o.x > x1 - cr) && (o.y < y0 + cr || o.y > y1 - cr);
    if (inCorner) {
      const dx = o.x - cx, dy = o.y - cy, d = Math.hypot(dx, dy);
      if (d > cr) { o.x = cx + (dx / d) * cr; o.y = cy + (dy / d) * cr; return { nx: -dx / d, ny: -dy / d }; }
      return null;
    }
    let n = null;
    if (o.x < x0) { o.x = x0; n = { nx: 1, ny: 0 }; } else if (o.x > x1) { o.x = x1; n = { nx: -1, ny: 0 }; }
    if (o.y < y0) { o.y = y0; n = { nx: 0, ny: 1 }; } else if (o.y > y1) { o.y = y1; n = { nx: 0, ny: -1 }; }
    return n;
  }
  const bounce = (n, k = 0.8) => {
    const dot = puck.vx * n.nx + puck.vy * n.ny;
    if (dot < 0) { puck.vx -= (1 + k) * dot * n.nx; puck.vy -= (1 + k) * dot * n.ny; }
  };
  // Tor als drei Linien (Rückwand und zwei Seiten); die Öffnung zeigt zur Feldmitte
  const goalSegs = (side) => {
    const gx = X(side < 0 ? V.goalL : V.goalR), bx = gx + side * V.depth * S;
    const top = Y(150 - V.mouth), bot = Y(150 + V.mouth);
    return { gx, bx, top, bot, segs: [[gx, top, bx, top], [bx, top, bx, bot], [bx, bot, gx, bot]] };
  };
  function hitSeg(o, rad, [ax, ay, bx, by]) {
    const vx = bx - ax, vy = by - ay, t = Math.max(0, Math.min(1, ((o.x - ax) * vx + (o.y - ay) * vy) / (vx * vx + vy * vy)));
    const qx = ax + vx * t, qy = ay + vy * t, dx = o.x - qx, dy = o.y - qy, d = Math.hypot(dx, dy);
    if (d < rad && d > 0) { o.x = qx + (dx / d) * rad; o.y = qy + (dy / d) * rad; return { nx: dx / d, ny: dy / d }; }
    return null;
  }

  const drawGoal = (side) => {
    const g = goalSegs(side);
    ctx.save();
    // Netz
    ctx.fillStyle = "rgba(255, 255, 255, 0.08)";
    ctx.fillRect(Math.min(g.gx, g.bx), g.top, Math.abs(g.gx - g.bx), g.bot - g.top);
    ctx.strokeStyle = "rgba(255, 255, 255, 0.22)"; ctx.lineWidth = 1;
    for (let y = g.top + 6; y < g.bot; y += 6) { ctx.beginPath(); ctx.moveTo(g.gx, y); ctx.lineTo(g.bx, y); ctx.stroke(); }
    for (let i = 1; i < 3; i++) { const x = g.gx + (g.bx - g.gx) * (i / 3); ctx.beginPath(); ctx.moveTo(x, g.top); ctx.lineTo(x, g.bot); ctx.stroke(); }
    // Rahmen
    ctx.strokeStyle = "#e3242b"; ctx.lineWidth = 4; ctx.lineJoin = "round";
    ctx.beginPath(); ctx.moveTo(g.gx, g.top); ctx.lineTo(g.bx, g.top); ctx.lineTo(g.bx, g.bot); ctx.lineTo(g.gx, g.bot); ctx.stroke();
    // Torraum
    ctx.fillStyle = "rgba(42, 110, 187, 0.18)";
    ctx.beginPath(); ctx.moveTo(g.gx, g.top); ctx.arc(g.gx, Y(150), V.mouth * S, -Math.PI / 2, Math.PI / 2, side > 0); ctx.closePath(); ctx.fill();
    ctx.restore();
  };
  const drawPuck = () => {
    const { x, y, z } = puck, sc = 1 + z / 400;
    ctx.fillStyle = `rgba(0, 0, 0, ${0.45 - Math.min(z, 140) / 500})`;
    ctx.beginPath(); ctx.ellipse(x + 3, y + 7, (R + 1) * (1 - z / 500), 7 * (1 - z / 500), 0, 0, Math.PI * 2); ctx.fill();
    ctx.save(); ctx.translate(x, y - z); ctx.scale(sc, sc);
    ctx.fillStyle = "#050505";
    ctx.fillRect(-R, -3, R * 2, 7);
    ctx.beginPath(); ctx.ellipse(0, 4, R, 5.5, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#1e1e1e";
    ctx.beginPath(); ctx.ellipse(0, -3, R, 5.5, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = "rgba(255, 255, 255, 0.4)"; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.ellipse(0, -3, R - 1, 4.8, 0, Math.PI * 1.05, Math.PI * 1.75); ctx.stroke();
    ctx.restore();
  };
  const drawStick = () => {
    const { x, y } = stick;
    ctx.save(); ctx.lineCap = "round"; ctx.lineJoin = "round";
    ctx.strokeStyle = "#f2f2f2"; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(x + 9, y - 2); ctx.lineTo(x + 44, y - 64); ctx.stroke();
    ctx.strokeStyle = "#e3242b"; ctx.lineWidth = 6;
    ctx.beginPath(); ctx.moveTo(x + 38, y - 54); ctx.lineTo(x + 46, y - 68); ctx.stroke();
    ctx.strokeStyle = "#f2f2f2"; ctx.lineWidth = 7;
    ctx.beginPath(); ctx.moveTo(x + 10, y - 2); ctx.quadraticCurveTo(x - 3, y + 4, x - 18, y + 1); ctx.stroke();
    ctx.strokeStyle = "#2a6ebb"; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(x + 3, y + 1); ctx.quadraticCurveTo(x - 5, y + 4, x - 16, y + 1); ctx.stroke();
    ctx.restore();
  };
  function draw() {
    ctx.clearRect(0, 0, w, h);
    drawGoal(-1); drawGoal(1);
    if (celebrate) {
      const g = goalSegs(celebrate.side), a = celebrate.life;
      const glow = ctx.createRadialGradient(g.gx, Y(150), 0, g.gx, Y(150), 220 * S);
      glow.addColorStop(0, `rgba(227, 36, 43, ${0.45 * a})`); glow.addColorStop(1, "rgba(227, 36, 43, 0)");
      ctx.fillStyle = glow; ctx.fillRect(0, 0, w, h);
    }
    const gl = ctx.createRadialGradient(puck.x, puck.y, 0, puck.x, puck.y, 110);
    gl.addColorStop(0, "rgba(160, 200, 255, 0.13)"); gl.addColorStop(1, "rgba(160, 200, 255, 0)");
    ctx.fillStyle = gl; ctx.fillRect(puck.x - 110, puck.y - 110, 220, 220);
    ctx.lineCap = "round";
    for (let i = 1; i < trail.length; i++) {
      const p0 = trail[i - 1], p1 = trail[i];
      ctx.strokeStyle = `rgba(220, 235, 255, ${p1.life * 0.3})`; ctx.lineWidth = 2 + p1.life * 5;
      ctx.beginPath(); ctx.moveTo(p0.x, p0.y); ctx.lineTo(p1.x, p1.y); ctx.stroke();
    }
    drawPuck();
    if (inside) drawStick();
    if (celebrate) {
      const a = Math.min(0.85, celebrate.life * 1.5);
      ctx.save(); ctx.globalAlpha = a; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.font = `400 ${Math.round(64 * S)}px Anton, Impact, sans-serif`;
      ctx.fillStyle = "#e3242b"; ctx.fillText("TOR!", X(300), Y(150) + 4);
      ctx.fillStyle = "#fff"; ctx.fillText("TOR!", X(300), Y(150));
      ctx.restore();
    }
  }
  function step() {
    stick.vx = stick.x - stick.px; stick.vy = stick.y - stick.py;
    stick.px = stick.x; stick.py = stick.y;
    // Puck fällt beim Laden auf den Mittelpunkt
    if (puck.z > 0 || puck.vz) {
      puck.vz -= 0.9; puck.z += puck.vz;
      if (puck.z <= 0) { puck.z = 0; puck.vz = Math.abs(puck.vz) > 4 ? -puck.vz * 0.35 : 0; if (!puck.vz) puck.live = true; }
    }
    if (puck.live && !celebrate) {
      // Trefferzone = die ganze Schaufel (Linie), nicht nur ein Punkt
      if (inside) {
        const n = hitSeg(puck, R + 5, [stick.x - 20, stick.y + 1, stick.x + 11, stick.y - 1]);
        if (n) {
          // Relativ-Geschwindigkeit zwischen Puck und Schläger: wenig Rückprall, Puck "klebt" leicht an der Schaufel
          const rvx = puck.vx - stick.vx, rvy = puck.vy - stick.vy, vn = rvx * n.nx + rvy * n.ny;
          if (vn < 0) { puck.vx -= 1.25 * vn * n.nx; puck.vy -= 1.25 * vn * n.ny; }
          const tx = -n.ny, ty = n.nx, vt = (puck.vx - stick.vx) * tx + (puck.vy - stick.vy) * ty;
          puck.vx -= vt * 0.3 * tx; puck.vy -= vt * 0.3 * ty;
        }
      }
      const sp = Math.hypot(puck.vx, puck.vy);
      if (sp > MAX) { puck.vx *= MAX / sp; puck.vy *= MAX / sp; }
      const prevX = puck.x;
      puck.x += puck.vx; puck.y += puck.vy;
      puck.vx *= FRICTION; puck.vy *= FRICTION;
      // Tor? Puck überquert die Torlinie zwischen den Pfosten
      for (const side of [-1, 1]) {
        const g = goalSegs(side);
        const crossed = side < 0 ? prevX >= g.gx && puck.x < g.gx : prevX <= g.gx && puck.x > g.gx;
        if (crossed && puck.y > g.top + R * 0.5 && puck.y < g.bot - R * 0.5) {
          celebrate = { side, life: 1 }; puck.vx *= 0.2; puck.vy *= 0.2;
          clearTimeout(resetTimer); resetTimer = setTimeout(() => { celebrate = null; drop(); }, 1600);
        }
        for (const seg of g.segs) { const n = hitSeg(puck, R, seg); if (n) bounce(n, 0.6); }
      }
      const n = keepIn(puck, R); if (n) bounce(n);
    } else if (celebrate) {
      puck.x += puck.vx; puck.y += puck.vy; puck.vx *= 0.9; puck.vy *= 0.9;
      celebrate.life = Math.max(0, celebrate.life - 0.012);
    }
    const moving = Math.hypot(puck.vx, puck.vy) > 0.05;
    if (!moving) { puck.vx = 0; puck.vy = 0; }
    if (moving) trail.push({ x: puck.x, y: puck.y, life: 1 });
    trail.forEach((t) => (t.life -= 0.035));
    while (trail.length && trail[0].life <= 0) trail.shift();
    draw();
    raf = inside || moving || trail.length || celebrate || puck.z > 0 || puck.vz ? requestAnimationFrame(step) : 0;
  }
  function start() { if (!raf) raf = requestAnimationFrame(step); }
  const onRink = (x, y) => { const o = { x, y }; keepIn(o, 0); return Math.hypot(o.x - x, o.y - y) < 1; };
  hero.addEventListener("pointermove", (e) => {
    const r = hero.getBoundingClientRect();
    const mx = e.clientX - r.left, my = e.clientY - r.top;
    const now = onRink(mx, my);
    stick.x = mx; stick.y = my; keepIn(stick, 8);
    // Der Schläger bleibt an der Bande, auch wenn die Maus das Feld verlässt
    if (!inside) { stick.px = stick.x; stick.py = stick.y; }
    inside = true; hero.classList.toggle("is-skating", now);
    start();
  });
  hero.addEventListener("pointerleave", () => { inside = false; hero.classList.remove("is-skating"); start(); });
  new ResizeObserver(size).observe(hero);
  size();
}


// ---------- Über den ZSC: Zeitstrahl ----------
// kind: title = Meistertitel, cup = internationaler Titel, arena = Stadion, club = Vereinsgeschichte
const HISTORY = [
  { year: "1930", img: "dolder1930", cap: "Die Freiluft-Kunsteisbahn Dolder in den 1930er-Jahren", kind: "club", title: "Gründung", short: "Der Zürcher Schlittschuh-Club wird am 15. Oktober gegründet.",
    text: "Am 15. Oktober 1930 wird in Zürich der Zürcher Schlittschuh-Club gegründet, kurz ZSC. Gespielt wird unter freiem Himmel auf der Kunsteisbahn Dolder hoch über der Stadt. Das Gründungsjahr steckt bis heute im Namen dieser Fanseite." },
  { year: "1936", img: "dolder1933", cap: "Die Kunsteisbahn Dolder aus der Luft, 1933", kind: "title", title: "Erster Meistertitel", short: "Nur sechs Jahre nach der Gründung ist der ZSC Schweizer Meister.",
    text: "Schon 1936 holt der junge Club seinen ersten Schweizer Meistertitel. Der ZSC gehört damit früh zu den grossen Namen im Schweizer Eishockey." },
  { year: "1944", img: "spengler", cap: "Der Spengler Cup (Pokal)", kind: "cup", title: "Spengler Cup", short: "Zwei Siege in Davos: 1944 und 1945.",
    text: "1944 und 1945 gewinnt der ZSC den Spengler Cup in Davos, das traditionsreichste Klubturnier im Eishockey." },
  { year: "1949", kind: "title", title: "Zweiter Titel", short: "Meistertitel Nummer zwei.",
    text: "1949 wird der ZSC zum zweiten Mal Schweizer Meister. Es ist der letzte Titel der Dolder-Zeit." },
  { year: "1950", img: "hallen1966", cap: "Das Hallenstadion im Jahr 1966", kind: "arena", title: "Hallenstadion", short: "Umzug ins Hallenstadion in Oerlikon.",
    text: "1950 zieht der ZSC ins Hallenstadion in Zürich-Oerlikon. Für mehr als 70 Jahre wird die Halle zur Heimat des Clubs und zu einem der bekanntesten Eishockey-Tempel der Schweiz." },
  { year: "1961", kind: "title", title: "Dritter Titel", short: "Meister im Hallenstadion.",
    text: "1961 folgt der dritte Meistertitel. Danach beginnt eine lange Durststrecke von fast 40 Jahren ohne Titel." },
  { year: "1981", kind: "club", title: "Lift-Jahre", short: "Ein ständiges Auf und Ab zwischen NLA und NLB.",
    text: "Die 1980er-Jahre sind schwierig: Zwischen 1981 und 1989 steigt der ZSC mehrmals auf und wieder ab. Erst mit dem Aufstieg 1989 setzt sich der Club wieder dauerhaft in der höchsten Liga fest." },
  { year: "1997", img: "fusion1997", cap: "Aus GC und ZSC werden die ZSC Lions", kind: "club", title: "Fusion: ZSC Lions", short: "Fusion mit der Eishockey-Abteilung des GC. Neuer Name: ZSC Lions.",
    text: "1997 fusioniert der ZSC mit der Eishockey-Abteilung der Grasshoppers. Der neue Club heisst ZSC Lions. Der ursprünglich geplante Name «Zürich Lions» scheitert am Widerstand der Fans, das «ZSC» bleibt. Aus dem GC-Teil entstehen die GCK Lions als Farmteam." },
  { year: "2000", kind: "title", title: "Titel nach 39 Jahren", short: "Das Ende der langen Durststrecke.",
    text: "Im Jahr 2000 ist es endlich wieder so weit: Die ZSC Lions schlagen im Final den HC Lugano und holen den ersten Meistertitel seit 1961." },
  { year: "2001", kind: "title", title: "Titelverteidigung", short: "Erneut Meister gegen Lugano, dazu der Continental Cup.",
    text: "2001 verteidigen die Lions den Titel, wieder im Final gegen Lugano. Dazu kommen 2001 und 2002 zwei Siege im europäischen Continental Cup." },
  { year: "2008", img: "fans2008", cap: "ZSC-Fans im Hallenstadion, Dezember 2008", kind: "title", title: "Sechster Titel", short: "Meister gegen Genève-Servette.",
    text: "2008 gewinnen die ZSC Lions im Final gegen Genève-Servette ihren sechsten Meistertitel." },
  { year: "2009", img: "lineup2010", cap: "Die Lions im Hallenstadion (2010)", kind: "cup", title: "Champions League & Victoria Cup", short: "Erster Sieger der Champions Hockey League, dann Sieg gegen die Chicago Blackhawks.",
    text: "2009 gewinnen die ZSC Lions als erstes Team überhaupt die Champions Hockey League, im Final gegen Metallurg Magnitogorsk. Im September schlagen sie im Victoria Cup sogar das NHL-Team Chicago Blackhawks mit 2:1." },
  { year: "2012", kind: "title", title: "Das Wunder von Bern", short: "Meister in letzter Sekunde gegen den SC Bern.",
    text: "2012 drehen die Lions im Final gegen den SC Bern einen 1:3-Rückstand in der Serie. Im entscheidenden siebten Spiel in Bern fällt das Siegtor wenige Sekunden vor Schluss. Einer der berühmtesten Momente der Clubgeschichte." },
  { year: "2014", img: "zsc2014c", cap: "ZSC Lions gegen Genève-Servette, Oktober 2014", kind: "title", title: "Achter Titel", short: "Meister gegen den EHC Kloten.",
    text: "2014 holen die ZSC Lions im Zürcher Final gegen den EHC Kloten den achten Meistertitel." },
  { year: "2018", kind: "title", title: "Neunter Titel", short: "Meister gegen Lugano, nach einer schwierigen Qualifikation.",
    text: "2018 starten die Lions nur als Siebte in die Playoffs und werden trotzdem Meister, im Final gegen den HC Lugano." },
  { year: "2022", img: "sla2022", cap: "Die Gegentribüne der Swiss Life Arena (2022)", kind: "arena", title: "Swiss Life Arena", short: "Neue eigene Heimat in Zürich-Altstetten.",
    text: "Im Oktober 2022 bezieht der ZSC die Swiss Life Arena in Zürich-Altstetten, das erste eigene Stadion der Clubgeschichte. Der Abschied aus dem Hallenstadion nach 72 Jahren ist emotional." },
  { year: "2024", img: "sla2026c", cap: "Bully in der Swiss Life Arena", kind: "title", title: "Zehnter Titel", short: "Meister in Spiel 7 gegen Lausanne, der erste Titel in der neuen Arena.",
    text: "2024 gewinnen die ZSC Lions den Final gegen Lausanne mit 4:3 Siegen und feiern Meistertitel Nummer zehn, den ersten in der Swiss Life Arena." },
  { year: "2025", img: "chl2024c", cap: "Champions-League-Viertelfinal in Berlin, Dezember 2024", kind: "cup", title: "Doppel-Triumph", short: "Champions Hockey League und elfter Meistertitel.",
    text: "Im Februar 2025 gewinnen die Lions zum zweiten Mal die Champions Hockey League, 2:1 im Final gegen Färjestad. Im April folgt die Titelverteidigung in der Meisterschaft, wieder gegen Lausanne: Meistertitel Nummer elf." },
  { year: "2026", img: "sla2026b", cap: "Swiss Life Arena, Januar 2026", kind: "club", title: "Halbfinal", short: "Der Titel-Hattrick scheitert im Halbfinal an Davos.",
    text: "2026 wollen die Lions als erstes Team seit Langem den dritten Titel in Serie holen. Im Halbfinal ist gegen den HC Davos aber Schluss." },
  { year: "Heute", img: "sla2026a", cap: "Das ZSC-Logo in der Swiss Life Arena", kind: "now", title: "Saison 2026/27", short: "Die aktuelle Saison: Tabelle, Spiele und Stats auf dieser Seite.",
    text: "Die Geschichte geht weiter. Wie es in der aktuellen Saison läuft, siehst du in der Tabelle, bei den Spielen und in den Stats.", link: ["#tabelle", "Zur Tabelle"] },
];
let IMG_CREDITS = {};
fetch("img/geschichte/credits.json").then((r) => r.json()).then((c) => (IMG_CREDITS = c)).catch(() => {});
const imgSrc = (e) => (e.img ? `img/geschichte/${e.img}.jpg` : "");
const creditLine = (e) => {
  const c = IMG_CREDITS[e.img];
  if (!c) return "";
  return `${esc(c.label || "Foto")}: ${esc(c.artist || "Unbekannt")} · <a href="${esc(c.page)}" target="_blank" rel="noopener">${esc(c.license)}${c.noCommons ? "" : ", Wikimedia Commons"}</a>`;
};
const KIND_LABEL = { title: "Meistertitel", cup: "Internationaler Titel", arena: "Stadion", club: "Club", now: "Heute" };

const TROPHY = `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M7 3h10v2h3v3a4 4 0 0 1-4 4h-.3A5 5 0 0 1 13 14.9V17h3v2H8v-2h3v-2.1A5 5 0 0 1 8.3 12H8a4 4 0 0 1-4-4V5h3V3Zm0 4H6v1a2 2 0 0 0 1.2 1.8A5 5 0 0 1 7 9V7Zm10 0v2c0 .3 0 .5-.1.8A2 2 0 0 0 18 8V7h-1ZM6 20h12v2H6v-2Z"/></svg>`;
const isTrophy = (e) => e.kind === "title" || e.kind === "cup";
// Mini-Versionen der Schweizer Meisterpokale je nach Epoche (vereinfachte Nachzeichnungen)
const CUP_SILVER = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5.5 3.5h13V7a6.5 6.5 0 0 1-13 0Z" fill="#dfe3e8" stroke="#8d96a1" stroke-width=".8"/><path d="M5.6 5H3.8a2.6 2.6 0 0 0 2.6 4.2M18.4 5h1.8a2.6 2.6 0 0 1-2.6 4.2" fill="none" stroke="#dfe3e8" stroke-width="1.3"/><path d="M10.8 13.4h2.4v3.2h-2.4z" fill="#b9c0c8"/><path d="M8 16.6h8v1.8H8zM6.8 18.4h10.4V21H6.8z" fill="#dfe3e8" stroke="#8d96a1" stroke-width=".6"/><path d="M8 5.2c.3 2.6 1.4 4.4 3 5" fill="none" stroke="#fff" stroke-width=".8" opacity=".8"/></svg>`;
const CUP_CONE = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 3h15l-5.6 13.5h-3.8Z" fill="#2a6ebb" stroke="#9cc3f0" stroke-width=".7"/><path d="M6 6.5H3.6M18 6.5h2.4" stroke="#c9d1db" stroke-width="1.4" stroke-linecap="round"/><path d="M8.5 16.5h7v1.7h-7zM7 18.2h10V21H7z" fill="#c9d1db"/><path d="M7.5 4.6l3.6 9" stroke="#fff" stroke-width=".8" opacity=".6"/></svg>`;
const CUP_CRYSTAL = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 1.8 17.4 7l-1.6 9.4H8.2L6.6 7Z" fill="#f2cf1d" stroke="#a88a00" stroke-width=".7"/><path d="M12 1.8 10.4 7.6 12 16.4l1.6-8.8Z" fill="#ffe873"/><path d="M6.6 7l3.8.6M17.4 7l-3.8.6M10.4 7.6 8.2 16.4M13.6 7.6l2.2 8.8" stroke="#a88a00" stroke-width=".5" fill="none"/><path d="M9.2 16.4h5.6v1.6H9.2zM7.4 18h9.2v3H7.4z" fill="#3a3d44"/></svg>`;
function trophyFor(e) {
  if (e.kind === "cup") return TROPHY;
  const y = parseInt(e.year, 10);
  return y < 1992 ? CUP_SILVER : y < 2008 ? CUP_CONE : CUP_CRYSTAL;
}

// Geschwungene Strasse mit Lichtstrahl, der beim Scrollen nach unten wandert
function renderHistory() {
  const road = $("#road"), stops = $("#history-line"), tip = $("#road-tip");
  if (!road || !stops) return;
  const svg = $("#road-svg"), spot = $("#spot-c");
  const haze = $("#fog-haze"), glow = $("#fog-lit"), beam = $("#fog-core"), flow = $("#fog-flow"), hot = $("#fog-hot"), hotcore = $("#fog-hotcore");
  // Unregelmässige Ausschläge (-1 = ganz links, 1 = ganz rechts), damit die Welle natürlich wirkt
  const SWAY = [0.05, 0.62, -0.38, 0.18, -0.74, 0.46, -0.12, 0.8, -0.55, 0.3, -0.85, 0.08, 0.7, -0.42, 0.52, -0.68, 0.25, -0.3, 0.6, 0.0];
  const GAP = 170, TOP = 90;
  stops.innerHTML = HISTORY.map((e, i) => `
    <li class="stop stop--${e.kind} ${i % 2 ? "stop--r" : "stop--l"}" data-i="${i}">
      <a class="stop__node" href="#zsc-${i}" aria-label="${esc(e.year)}: ${esc(e.title)}">${isTrophy(e) ? `<span class="stop__cup">${trophyFor(e)}</span>` : `<span class="stop__dot"></span>`}</a>
      <a class="stop__label" href="#zsc-${i}" tabindex="-1"><span class="stop__year">${esc(e.year)}</span><span class="stop__title">${esc(e.title)}</span></a>
    </li>`).join("");
  let pts = [], len = 0;
  const layout = () => {
    const w = road.clientWidth;
    if (!w) return;
    // Auf schmalen Bildschirmen schlängelt sich die Strasse am linken Rand, die Texte stehen rechts
    const narrow = w < 700;
    road.classList.toggle("road--narrow", narrow);
    const amp = narrow ? 22 : Math.min(w * 0.36, 420), cx = narrow ? 52 : w / 2;
    pts = HISTORY.map((_, i) => ({ x: cx + SWAY[i % SWAY.length] * amp, y: TOP + i * GAP + (narrow ? 0 : Math.sin(i * 1.7) * 18) }));
    const h = TOP * 2 + (HISTORY.length - 1) * GAP;
    road.style.height = h + "px";
    svg.setAttribute("viewBox", `0 0 ${w} ${h}`); svg.setAttribute("width", w); svg.setAttribute("height", h);
    $("#beam-grad").setAttribute("y2", h);
    // Filterbereich über die ganze Fläche, sonst wird der Nebel an der Kurve abgeschnitten
    svg.querySelectorAll(".fog-filter").forEach((f) => { f.setAttribute("x", -200); f.setAttribute("y", -200); f.setAttribute("width", w + 400); f.setAttribute("height", h + 400); });
    // Catmull-Rom-Kurve durch alle Stationen: weicher, natürlicher Fluss
    const all = [{ x: cx, y: -40 }, ...pts, { x: cx, y: h + 40 }];
    let d = `M ${all[0].x} ${all[0].y}`;
    for (let i = 0; i < all.length - 1; i++) {
      const p0 = all[i - 1] || all[i], p1 = all[i], p2 = all[i + 1], p3 = all[i + 2] || p2, t = 0.5 / 3 * 2;
      d += ` C ${p1.x + (p2.x - p0.x) * t / 2} ${p1.y + (p2.y - p0.y) * t / 2}, ${p2.x - (p3.x - p1.x) * t / 2} ${p2.y - (p3.y - p1.y) * t / 2}, ${p2.x} ${p2.y}`;
    }
    [haze, glow, beam, flow, hot, hotcore].forEach((p) => p.setAttribute("d", d));
    len = beam.getTotalLength();
    [glow, beam].forEach((p) => { p.style.strokeDasharray = `${len} ${len}`; });
    stops.querySelectorAll(".stop").forEach((li, i) => {
      const left = pts[i].x < cx - 10 && !narrow;
      li.classList.toggle("stop--l", left); li.classList.toggle("stop--r", !left);
    });
    stops.querySelectorAll(".stop").forEach((li, i) => { li.style.left = pts[i].x + "px"; li.style.top = pts[i].y + "px"; });
    placeEras(w, narrow);
    onScroll();
  };
  // Logo der jeweiligen Ära, ausgegraut im Hintergrund neben dem Zeitstrahl
  const eras = document.createElement("div");
  eras.className = "road__eras"; eras.setAttribute("aria-hidden", "true");
  road.prepend(eras);
  // Logos aus der Club-Geschichte (Quelle: zsclions.ch/club/geschichte/logos), jeweils ab dem genannten Jahr
  const ERAS = [1930, 1946, 1964, 1980, 1998, 2021];
  function placeEras(w, narrow) {
    eras.innerHTML = "";
    if (narrow) return;
    const SIZE = 240, LABEL = 240;
    const yr = HISTORY.map((e) => (e.year === "Heute" ? new Date().getFullYear() : +e.year));
    let lastY = -1e9;
    ERAS.forEach((era) => {
      // Position auf dem Zeitstrahl, an der die Ära beginnt (zwischen zwei Stationen interpoliert)
      let k = yr.findIndex((y) => y >= era);
      if (k < 0) return;
      let y = pts[k].y;
      if (k > 0 && yr[k] > era) y = pts[k - 1].y + (era - yr[k - 1]) / (yr[k] - yr[k - 1]) * (pts[k].y - pts[k - 1].y);
      y = Math.max(y, lastY + SIZE + 60);
      // Freie Seite neben der Linie suchen (Stationen in der Nähe samt Beschriftung meiden)
      let lo = Infinity, hi = -Infinity;
      pts.forEach((p, n) => {
        if (Math.abs(p.y - y) > GAP * 1.2) return;
        const left = p.x < w / 2 - 10;
        lo = Math.min(lo, p.x - (left ? LABEL : 40));
        hi = Math.max(hi, p.x + (left ? 40 : LABEL));
      });
      if (lo === Infinity) { lo = w / 2; hi = w / 2; }
      const m = Math.max(0, (document.documentElement.clientWidth - w) / 2);
      const freeL = lo + m, freeR = w + m - hi;
      if (Math.max(freeL, freeR) < SIZE) return;
      const x = Math.max(-m + SIZE / 2 + 10, Math.min(w + m - SIZE / 2 - 10, freeL > freeR ? lo - freeL / 2 : hi + freeR / 2));
      const el = document.createElement("div");
      // Logo dreht sich in 3D Richtung Zeitstrahl
      el.className = `road__era ${freeL > freeR ? "road__era--l" : "road__era--r"}`;
      el.style.left = x + "px"; el.style.top = y + "px";
      el.innerHTML = `<img class="era era--logo" src="img/era/zsc-${era}.png" alt=""><small class="era__year">Logo ab ${era}</small>`;
      eras.append(el);
      lastY = y;
    });
  }
  // Wie weit der Strahl reicht: bis zur Bildschirmmitte
  const lenAtY = (y) => { let lo = 0, hi = len; for (let k = 0; k < 18; k++) { const m = (lo + hi) / 2; if (beam.getPointAtLength(m).y < y) lo = m; else hi = m; } return lo; };
  // Die helle Linie reicht bis zum Mauszeiger (ohne Maus, z.B. auf dem Handy: bis zur Bildschirmmitte)
  let cursorY = null;
  function onScroll() {
    if (!len || road.closest(".view").hidden) return;
    const r = road.getBoundingClientRect();
    const target = cursorY != null ? cursorY : innerHeight * 0.6;
    const y = Math.max(0, Math.min(r.height, target - r.top));
    const l = lenAtY(y);
    [glow, beam].forEach((p) => { p.style.strokeDashoffset = len - l; });
    stops.querySelectorAll(".stop").forEach((li, i) => li.classList.toggle("is-lit", pts[i] && pts[i].y <= y + 4));
  }
  addEventListener("scroll", onScroll, { passive: true });
  // Der Nebel schimmert dort heller, wo die Maus ist
  road.addEventListener("pointermove", (ev) => {
    if (ev.pointerType !== "mouse") return;
    const r = road.getBoundingClientRect();
    spot.setAttribute("cx", ev.clientX - r.left); spot.setAttribute("cy", ev.clientY - r.top); spot.setAttribute("r", 260);
    cursorY = ev.clientY; onScroll();
  });
  road.addEventListener("pointerleave", () => spot.setAttribute("r", 0));
  // Ära-Logos leuchten auf, wenn die Maus in der Nähe ist (wie der Lichtstrahl)
  addEventListener("pointermove", (ev) => {
    if (ev.pointerType !== "mouse" || road.closest(".view").hidden) return;
    eras.querySelectorAll(".road__era").forEach((el) => {
      const r = el.getBoundingClientRect();
      const d = Math.hypot(ev.clientX - (r.left + r.width / 2), ev.clientY - (r.top + r.height / 2));
      el.style.setProperty("--g", Math.max(0, 1 - d / 260).toFixed(3));
    });
  }, { passive: true });
  addEventListener("roadresize", layout);
  new ResizeObserver(layout).observe(road);
  layout();
  // Vorschau beim Darüberfahren
  const showTip = (li) => {
    const e = HISTORY[+li.dataset.i];
    tip.innerHTML = `${e.img ? `<div class="road__pic" style="--bg:url('${imgSrc(e)}')"><img class="road__img" src="${imgSrc(e)}" alt="${esc(e.cap)}"></div>` : ""}
      <div class="road__tipbody"><p class="kicker">${esc(KIND_LABEL[e.kind])} · ${esc(e.year)}</p><b>${esc(e.title)}</b><p>${esc(e.text)}</p>
      ${e.img ? `<small class="road__credit">${esc(e.cap)}. ${creditLine(e)}</small>` : ""}
      <span class="road__more">Klick für die Detailseite →</span></div>`;
    tip.className = `road__tip tip--${e.kind} ${li.classList.contains("stop--r") ? "tip--l" : "tip--r"}`;
    tip.style.left = li.style.left; tip.style.top = li.style.top;
    tip.hidden = false;
    // nicht über den Bildschirmrand hinaus
    const r = tip.getBoundingClientRect(), shift = Math.max(0, 80 - r.top) - Math.max(0, r.bottom - innerHeight + 12);
    tip.style.top = `${parseFloat(li.style.top) + shift}px`;
  };
  stops.addEventListener("pointerover", (ev) => { const li = ev.target.closest(".stop"); if (li && ev.pointerType === "mouse") showTip(li); });
  stops.addEventListener("pointerout", (ev) => { const li = ev.target.closest(".stop"); if (li && !li.contains(ev.relatedTarget)) tip.hidden = true; });
  stops.addEventListener("focusin", (ev) => { const li = ev.target.closest(".stop"); if (li) showTip(li); });
  stops.addEventListener("focusout", () => (tip.hidden = true));
}

// Detailseite einer Station
function showStation(i) {
  const e = HISTORY[i];
  if (!e) { location.hash = "#club"; return; }
  const prev = HISTORY[i - 1], next = HISTORY[i + 1];
  $("#station-hero").className = `club-hero station-hero station--${e.kind} ${e.img ? "has-img" : ""}`;
  $("#station-hero").style.backgroundImage = e.img ? `linear-gradient(90deg, rgba(14,15,18,.95) 0%, rgba(14,15,18,.75) 45%, rgba(14,15,18,.35) 100%), url(${imgSrc(e)})` : "";
  $("#station-hero").innerHTML = `
    <div class="wrap station-hero__in">
      ${isTrophy(e) ? `<span class="station-hero__cup">${trophyFor(e)}</span>` : ""}
      <p class="kicker">${esc(KIND_LABEL[e.kind])}</p>
      <p class="station-hero__year">${esc(e.year)}</p>
      <h2>${esc(e.title)}</h2>
      <p class="club-hero__lead">${esc(e.short)}</p>
    </div>`;
  $("#station-body").innerHTML = `
    <a class="gd-back" href="#club">Zum Zeitstrahl</a>
    <p class="station-text">${esc(e.text)}</p>
    ${e.img ? `<figure class="station-fig"><img src="${imgSrc(e)}" alt="${esc(e.cap)}" loading="lazy"><figcaption>${esc(e.cap)}. ${creditLine(e)}</figcaption></figure>` : ""}
    ${e.link ? `<a class="tl__link" href="${e.link[0]}">${esc(e.link[1])} →</a>` : ""}
    <nav class="station-nav" aria-label="Weitere Stationen">
      ${prev ? `<a class="station-nav__card" href="#zsc-${i - 1}"><span>‹ Früher</span><b>${esc(prev.year)} · ${esc(prev.title)}</b></a>` : "<span></span>"}
      ${next ? `<a class="station-nav__card station-nav__card--next" href="#zsc-${i + 1}"><span>Später ›</span><b>${esc(next.year)} · ${esc(next.title)}</b></a>` : ""}
    </nav>`;
}

async function main() {
  const h0 = location.hash.slice(1);
  if (h0.startsWith("zsc-")) showStation(+h0.slice(4));
  applyView(h0.startsWith("spiel-") ? "spiel" : h0.startsWith("zsc-") ? "station" : VIEWS.includes(h0) ? h0 : "start");
  firstView = false;
  addEventListener("hashchange", showView);
  setupIce();
  renderHistory();
  const [standings, games, players, news, meta, logos, highlights] = await Promise.all(
    ["standings", "games", "players", "news", "meta", "logos", "highlights"].map((n) => load(n).catch(() => null))
  );
  state.logos = logos || {};
  state.highlights = highlights || {};
  if (games) { state.games = games; renderHero(games); renderGames(); }
  if (standings) renderStandings(standings);
  if (standings || players) renderQuickStats(standings || [], players);
  if (players) { state.players = players; renderSkaters(); renderGoalies(players.goalies); }
  if (news) renderNews(news);
  renderOverview(standings, games, players, news);
  if (meta?.updated) $("#updated").textContent = new Date(meta.updated).toLocaleString("de-CH", { dateStyle: "medium", timeStyle: "short" });

  setupTabs("[data-games]", "games", (v) => { state.gamesView = v; renderGames(); });
  setupTabs("[data-news]", "news", (v) => { state.newsFilter = v; renderNews(state.news || []); });
  setupTabs("[data-sort]", "sort", (v) => { state.sortKey = v; renderSkaters(); });
  setupTabs("[data-gd]", "gd", (v) => {
    $("#gd-verlauf").hidden = v !== "verlauf";
    $("#gd-statistik").hidden = v !== "statistik";
    swap($(`#gd-${v}`), $(`#gd-${v}`).innerHTML);
  });
  setupIdeas();
  if (location.hash.startsWith("#spiel-")) showGame(location.hash.slice(7));
}

main();
