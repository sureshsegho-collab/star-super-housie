import { createClient } from "@supabase/supabase-js";
import { generateTicket } from "./ticket-generator.mjs";
import { getTicketAvailability } from "./ticket-availability.mjs";
import { formatCountdown } from "./countdown.mjs";

const ADMIN_EMAILS = new Set(["sureshsegho@gmail.com", "mamapobo933@gmail.com"]);
const CATEGORIES = [
  ["early_five", "Early Five", "✦"],
  ["top_line", "Top Line", "↑"],
  ["middle_line", "Middle Line", "↔"],
  ["bottom_line", "Bottom Line", "↓"],
  ["full_house", "Full House", "★"],
];
const app = document.querySelector("#app");
const toast = document.querySelector("#toast");
const state = {
  supabase: null,
  route: "home",
  session: null,
  game: null,
  games: [],
  publicGames: [],
  selectedPublicGameId: null,
  availabilityTimer: null,
  countdownTimer: null,
  tickets: [],
  called: [],
  winners: [],
  playerTicket: null,
  channel: null,
  drawTimer: null,
  drawPending: false,
  loading: false,
};

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[char]);
}

function showToast(message, isError = false) {
  toast.textContent = message;
  toast.classList.toggle("error", isError);
  toast.classList.add("show");
  clearTimeout(showToast.timeout);
  showToast.timeout = setTimeout(() => toast.classList.remove("show"), 3200);
}

function isAdmin(session = state.session) {
  return ADMIN_EMAILS.has(session?.user?.email?.toLowerCase() ?? "");
}

function categoryName(category) {
  return CATEGORIES.find(([key]) => key === category)?.[1] ?? category;
}

function setLoading(value) {
  state.loading = value;
  app.querySelectorAll("button[type='submit']").forEach((button) => {
    button.disabled = value;
  });
}

function setPage(title, subtitle, content, action = "") {
  app.innerHTML = `
    <div class="page-title">
      <div><h1>${title}</h1><p>${subtitle}</p></div>
      ${action}
    </div>
    ${content}
  `;
}

function renderHome() {
  state.route = "home";
  const rooms = state.publicGames.length
    ? state.publicGames.map((game) => {
      const selectedRoom = state.selectedPublicGameId === game.id;
      const ticketStatuses = getTicketAvailability(game.ticket_limit, game.sold_ticket_numbers);
      return `<section class="panel public-room ${selectedRoom ? "selected-room" : ""}">
        <div class="section-title">
          <div><h2>${escapeHtml(game.title)}</h2><p class="room-meta">Room ${escapeHtml(game.room_code)} · Starts ${escapeHtml(formatScheduledStart(game.scheduled_at))} · ${game.sold_ticket_numbers.length}/${game.ticket_limit} assigned</p></div>
          ${gameTag(game.status)}
        </div>
        <p class="room-countdown"><span data-countdown="${escapeHtml(game.scheduled_at)}" data-game-status="${escapeHtml(game.status)}"></span></p>
        <div class="ticket-availability" aria-label="Ticket availability for room ${escapeHtml(game.room_code)}">
          ${ticketStatuses.map(({ number, sold }) => {
            return `<span class="availability-cell ${sold ? "sold" : "available"}" aria-label="Ticket ${number}: ${sold ? "assigned" : "available"}">${number}</span>`;
          }).join("")}
        </div>
        <div class="availability-legend"><span><i class="available-key"></i> Available</span><span><i class="sold-key"></i> Sold out</span></div>
        <button class="button ${selectedRoom ? "gold" : "secondary"} select-room-button" type="button" data-action="select-player-room" data-game-id="${escapeHtml(game.id)}">${selectedRoom ? "Selected room" : "Choose this room"}</button>
      </section>`;
    }).join("")
    : `<section class="panel empty-state">No open game rooms right now. Please check again later.</section>`;
  const selectedGame = state.publicGames.find((game) => game.id === state.selectedPublicGameId);
  app.innerHTML = `
    <section class="hero">
      <div class="eyebrow">The classic game, together</div>
      <h1>Ready, set,<br /><span>Housie!</span></h1>
      <p>Join your game, keep an eye on every number, and let the winners reveal themselves.</p>
    </section>
    <section class="panel room-availability-panel">
      <div class="card-heading">
        <div><h2>Choose your game ticket</h2><p class="room-meta">See available and sold-out tickets before joining.</p></div>
        <button class="button secondary" type="button" data-action="refresh-availability">Refresh</button>
      </div>
      <div class="public-room-list">${rooms}</div>
      <form class="form-grid player-join-form" data-form="player-login">
        <div class="selected-ticket-note">${selectedGame
          ? `Selected room: ${escapeHtml(selectedGame.title)} · Room ${escapeHtml(selectedGame.room_code)}`
          : "Choose a room above, then enter your assigned name and ticket number."}</div>
        <input type="hidden" name="game_id" value="${escapeHtml(selectedGame?.id ?? "")}" />
        <div class="field">
          <label for="player-name">Your name</label>
          <input id="player-name" name="player_name" placeholder="Name assigned by the admin" maxlength="60" autocomplete="name" required />
        </div>
        <div class="field">
          <label for="player-ticket-number">Ticket number</label>
          <input id="player-ticket-number" name="ticket_number" type="number" min="1" max="${selectedGame?.ticket_limit ?? 500}" placeholder="Your assigned ticket number" required />
        </div>
        <button class="button primary full" type="submit" ${selectedGame ? "" : "disabled"}>Enter the game <span aria-hidden="true">→</span></button>
      </form>
      <p class="helper-text">Use the exact name and ticket number assigned by your admin. Available tickets must be assigned to you before you can enter.</p>
    </section>
    <div class="feature-row">
      <span><b class="feature-dot">●</b> Live number calls</span>
      <span><b class="feature-dot">●</b> Automatic winners</span>
      <span><b class="feature-dot">●</b> No claim button</span>
    </div>
  `;
  updateCountdowns();
  ensureCountdownTimer();
}

function renderConfigError() {
  setPage(
    "Almost ready",
    "Connect your free Supabase project to start playing online.",
    `<section class="error-card">
      <h2>Supabase setup needed</h2>
      <p>Put your Supabase project URL and anon/public key in <code>config.js</code>, then reload this page. Follow the setup steps in the repository README. Do not use a service-role key here.</p>
    </section>`,
  );
}

async function refreshPublicGames() {
  const { data, error } = await state.supabase.rpc("public_game_availability");
  if (error) throw error;
  const previousAvailability = JSON.stringify(state.publicGames);
  state.publicGames = data ?? [];
  if (!state.publicGames.some((game) => game.id === state.selectedPublicGameId)) state.selectedPublicGameId = null;
  if (state.route === "home" && previousAvailability !== JSON.stringify(state.publicGames)) {
    const playerName = app.querySelector("#player-name")?.value ?? "";
    const ticketNumber = app.querySelector("#player-ticket-number")?.value ?? "";
    renderHome();
    const nameInput = app.querySelector("#player-name");
    const ticketInput = app.querySelector("#player-ticket-number");
    if (nameInput) nameInput.value = playerName;
    if (ticketInput) ticketInput.value = ticketNumber;
  }
}

function updateCountdowns() {
  app.querySelectorAll("[data-countdown]").forEach((element) => {
    const status = element.dataset.gameStatus;
    const scheduledAt = element.dataset.countdown;
    if (status === "running") {
      element.textContent = "Live now";
      return;
    }
    if (Date.now() >= new Date(scheduledAt).getTime()) {
      element.textContent = "Start time reached · waiting for admin";
      return;
    }
    element.textContent = `Starts in ${formatCountdown(scheduledAt)}`;
  });
}

function ensureCountdownTimer() {
  updateCountdowns();
  if (state.countdownTimer) return;
  state.countdownTimer = setInterval(updateCountdowns, 1000);
}

function startAvailabilityRefresh() {
  clearInterval(state.availabilityTimer);
  state.availabilityTimer = setInterval(() => {
    if (state.route === "home") {
      refreshPublicGames().catch((error) => showToast(error.message, true));
    }
  }, 10000);
}

async function showPlayerHome() {
  clearSubscriptions();
  clearInterval(state.availabilityTimer);
  ensureCountdownTimer();
  state.game = null;
  state.playerTicket = null;
  state.route = "home";
  renderHome();
  try {
    await refreshPublicGames();
  } catch (error) {
    showToast(error.message, true);
  }
  startAvailabilityRefresh();
}

function renderAdminLogin(message = "") {
  state.route = "admin-login";
  app.innerHTML = `
    <div class="page-title">
      <div><h1>Admin access</h1><p>Sign in to create rooms and manage tickets.</p></div>
      <button class="button secondary" type="button" data-action="home">Player home</button>
    </div>
    <div class="admin-layout single">
      <section class="panel" style="max-width:470px">
        <div class="section-title"><h2>Administrator sign in</h2><span class="tag">Email + password</span></div>
        <p class="panel-subtitle">Only the two authorized administrator email addresses can manage games. Sign in with the password configured for your admin account.</p>
        <form class="form-grid" data-form="admin-login">
          <div class="field"><label for="admin-email">Administrator email</label><input id="admin-email" name="email" type="email" placeholder="you@example.com" autocomplete="email" required /></div>
          <div class="field"><label for="admin-password">Password</label><input id="admin-password" name="password" type="password" autocomplete="current-password" required /></div>
          <button class="button primary full" type="submit">Sign in <span aria-hidden="true">→</span></button>
        </form>
        ${message ? `<p class="helper-text">${escapeHtml(message)}</p>` : ""}
      </section>
    </div>
  `;
}

function gameTag(status) {
  const classes = { waiting: "waiting", running: "live", finished: "finished" };
  const labels = { waiting: "Waiting", running: "Live", finished: "Finished" };
  return `<span class="tag ${classes[status] ?? ""}">${labels[status] ?? escapeHtml(status)}</span>`;
}

function formatScheduledStart(value) {
  if (!value) return "Start time not set";
  return new Date(value).toLocaleString([], {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

function toLocalDateTimeValue(value) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

async function loadAdminGames() {
  const { data, error } = await state.supabase
    .from("games")
    .select("id, room_code, title, status, ticket_limit, scheduled_at, draw_interval_seconds, created_at")
    .eq("created_by", state.session.user.id)
    .order("created_at", { ascending: false });
  if (error) throw error;
  state.games = data ?? [];
}

function renderAdminHome() {
  state.route = "admin-home";
  const localStartMinimum = new Date(Date.now() - new Date().getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 16);
  const rows = state.games.length
    ? state.games.map((game) => `
      <div class="data-row">
        <div><strong>${escapeHtml(game.title)}</strong><small>Room ${escapeHtml(game.room_code)} · Starts ${escapeHtml(formatScheduledStart(game.scheduled_at))} · ${game.ticket_limit} tickets</small></div>
        <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">${gameTag(game.status)}<button class="button secondary" type="button" data-action="open-game" data-id="${escapeHtml(game.id)}">Manage</button>${game.status === "finished" ? `<button class="button danger" type="button" data-action="delete-game" data-id="${escapeHtml(game.id)}" data-title="${escapeHtml(game.title)}">Delete history</button>` : ""}</div>
      </div>`).join("")
    : `<div class="empty-state">No games yet. Create your first room to get started.</div>`;
  setPage(
    "Game control",
    `Signed in as ${escapeHtml(state.session.user.email)}.`,
    `<div class="admin-layout">
      <section class="panel">
        <div class="section-title"><h2>Create a game room</h2><span class="mini-icon" aria-hidden="true">＋</span></div>
        <p class="panel-subtitle">Create a room, assign each player a ticket, and start automatic number calling when you're ready.</p>
        <form class="form-grid" data-form="create-game">
          <div class="field"><label for="game-title">Game name</label><input id="game-title" name="title" maxlength="60" value="Super Housie" required /></div>
          <div class="field"><label for="ticket-limit">Total tickets</label><input id="ticket-limit" name="ticket_limit" type="number" min="1" max="500" value="20" required /></div>
          <div class="field"><label for="scheduled-at">Game start date and time</label><input id="scheduled-at" name="scheduled_at" type="datetime-local" min="${localStartMinimum}" required /></div>
          <div class="field"><label for="draw-interval">Automatic call interval</label><select id="draw-interval" name="interval"><option value="5">Every 5 seconds</option><option value="8" selected>Every 8 seconds</option><option value="12">Every 12 seconds</option><option value="20">Every 20 seconds</option></select></div>
          <button class="button gold full" type="submit">Create room <span aria-hidden="true">→</span></button>
        </form>
      </section>
      <section class="panel">
        <div class="section-title"><h2>Your rooms</h2><span class="tag">${state.games.length} game${state.games.length === 1 ? "" : "s"}</span></div>
        <div class="data-list">${rows}</div>
        <div class="divider"></div>
        <button class="text-button" type="button" data-action="sign-out">Sign out</button>
      </section>
    </div>`,
    `<button class="button secondary" type="button" data-action="sign-out">Sign out</button>`,
  );
}

function formatTime(dateString) {
  return new Date(dateString).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function numberBoard(called) {
  const calledSet = new Set(called.map((item) => item.number));
  const latest = called.at(-1)?.number;
  return Array.from({ length: 90 }, (_, index) => {
    const number = index + 1;
    const classes = ["number-cell"];
    if (calledSet.has(number)) classes.push("called");
    if (number === latest) classes.push("latest");
    return `<span class="${classes.join(" ")}">${number}</span>`;
  }).join("");
}

function winnersMarkup(winners, playerTicketId = null) {
  return CATEGORIES.map(([key, label, icon]) => {
    const winner = winners.find((item) => item.category === key);
    const mine = winner && winner.ticket_id === playerTicketId;
    return `<div class="winner-card ${mine ? "won-by-you" : ""}">
      <div class="winner-label"><span class="winner-icon" aria-hidden="true">${icon}</span><div><strong>${label}</strong><small>${winner ? `Ticket #${escapeHtml(winner.ticket_number)} · ${escapeHtml(winner.winner_name)}` : "Waiting for a winner"}</small></div></div>
      <span class="winner-status">${mine ? "You won!" : winner ? "Winner" : "In play"}</span>
    </div>`;
  }).join("");
}

function ticketMarkup(ticket, called) {
  const calledSet = new Set(called.map((item) => item.number));
  const grid = ticket.numbers.flat().map((number) => {
    if (number == null) return `<span class="ticket-cell" aria-hidden="true"></span>`;
    const marked = calledSet.has(Number(number));
    return `<span class="ticket-cell has-number ${marked ? "marked" : ""}">${Number(number)}</span>`;
  }).join("");
  return `<section class="ticket-card">
    <div class="ticket-head"><div><h2>${escapeHtml(ticket.player_name)}'s ticket</h2><p>Ticket #${escapeHtml(ticket.ticket_number)}</p></div><span class="tag">${calledSet.size} marked</span></div>
    <div class="ticket-grid">${grid}</div>
    <p class="ticket-note">Numbers are marked automatically as they are called.</p>
  </section>`;
}

function renderPlayerGame() {
  const ticket = state.playerTicket;
  if (!ticket || !state.game) return renderHome();
  const latest = state.called.at(-1);
  const currentLabel = state.game.status === "running" ? "Number called" : state.game.status === "finished" ? "Game complete" : "Game is waiting";
  const currentText = state.game.status === "running"
    ? "Keep your ticket close — the next number is on its way."
    : state.game.status === "finished" ? "All numbers have been called. Thanks for playing!" : "The admin will start automatic calling soon.";
  setPage(
    escapeHtml(state.game.title),
    `Room ${escapeHtml(state.game.room_code)} · Welcome, ${escapeHtml(ticket.player_name)}.`,
    `<div class="game-layout">
      <div class="game-main">
        <section class="current-call">
          <div><small>${currentLabel}</small><h2>${state.game.status === "running" ? "Eyes on the board!" : state.game.status === "finished" ? "That's a wrap!" : "Get ready to play"}</h2><p>${currentText}</p>${state.game.status === "waiting" ? `<p class="room-countdown"><span data-countdown="${escapeHtml(state.game.scheduled_at)}" data-game-status="${escapeHtml(state.game.status)}"></span></p>` : ""}</div>
          <div class="ball ${latest ? "" : "empty"}">${latest ? latest.number : "—"}</div>
        </section>
        ${ticketMarkup(ticket, state.called)}
        <section class="panel">
          <div class="section-title"><h2>Number board</h2><span class="tag">${state.called.length} of 90 called</span></div>
          <div class="number-board">${numberBoard(state.called)}</div>
        </section>
      </div>
      <aside class="game-main">
        <section class="panel">
          <div class="section-title"><h2>Winners</h2>${gameTag(state.game.status)}</div>
          <p class="panel-subtitle">Winners are verified automatically — no claim needed.</p>
          <div class="winner-list">${winnersMarkup(state.winners, ticket.id)}</div>
        </section>
        <section class="panel">
          <div class="section-title"><h2>Recent calls</h2><span class="tag">${state.called.length ? "Live" : "Ready"}</span></div>
          <div class="recent-calls">${state.called.slice(-15).reverse().map(({ number }) => `<span class="call-chip">${number}</span>`).join("") || `<span class="winner-info">Numbers will appear here as they are called.</span>`}</div>
          <div class="divider"></div>
          <button class="text-button" type="button" data-action="leave-game">Leave game</button>
        </section>
      </aside>
    </div>`,
    `<button class="button secondary" type="button" data-action="leave-game">Leave game</button>`,
  );
  ensureCountdownTimer();
}

function adminTicketRows() {
  if (!state.tickets.length) return `<div class="empty-state">No tickets assigned yet. Add your first player above.</div>`;
  return state.tickets.map((ticket) => `
    <div class="data-row">
      <div><strong>${escapeHtml(ticket.player_name)}</strong><small>Ticket #${escapeHtml(ticket.ticket_number)}</small></div>
      <button class="text-button" type="button" data-action="copy-player-login" data-name="${escapeHtml(ticket.player_name)}" data-ticket="${escapeHtml(ticket.ticket_number)}" data-room="${escapeHtml(state.game.room_code)}">Copy login</button>
    </div>
  `).join("");
}

function renderAdminGame() {
  if (!state.game) return renderAdminHome();
  const game = state.game;
  const localStartMinimum = toLocalDateTimeValue(new Date());
  const latest = state.called.at(-1);
  const scheduleEditor = game.status === "waiting"
    ? `<div class="divider"></div>
       <form class="form-grid schedule-editor" data-form="update-schedule">
         <div class="field"><label for="updated-scheduled-at">Scheduled start time</label><input id="updated-scheduled-at" name="scheduled_at" type="datetime-local" min="${localStartMinimum}" value="${toLocalDateTimeValue(game.scheduled_at)}" required /></div>
         <button class="button secondary" type="submit">Update start time</button>
       </form>`
    : `<p class="helper-text">Start time can only be changed before the game starts.</p>`;
  const startControls = game.status === "running"
    ? `<button class="button danger" type="button" data-action="pause-game">Pause calling</button>`
    : game.status === "waiting"
      ? `<button class="button gold" type="button" data-action="start-game">Start automatic calling</button>`
      : `<span class="tag finished">All 90 numbers called</span><button class="button danger" type="button" data-action="delete-game" data-id="${escapeHtml(game.id)}" data-title="${escapeHtml(game.title)}">Delete history</button>`;
  const ticketForm = game.status === "finished"
    ? ""
    : `<form class="ticket-entry" data-form="assign-ticket">
        <div class="field"><label for="new-ticket-number">Ticket #</label><input id="new-ticket-number" name="ticket_number" type="number" min="1" max="${game.ticket_limit}" placeholder="1" required /></div>
        <div class="field"><label for="new-player-name">Player name</label><input id="new-player-name" name="player_name" maxlength="60" placeholder="Player name" required /></div>
        <button class="button primary" type="submit">Assign ticket</button>
      </form>`;
  setPage(
    escapeHtml(game.title),
    `Admin controls · Room ${escapeHtml(game.room_code)} · Starts ${escapeHtml(formatScheduledStart(game.scheduled_at))} · ${state.session.user.email}`,
    `<div class="stat-grid">
      <div class="stat-card"><small>Tickets assigned</small><strong>${state.tickets.length}<span class="muted">/${game.ticket_limit}</span></strong></div>
      <div class="stat-card"><small>Numbers called</small><strong>${state.called.length}<span class="muted">/90</span></strong></div>
      <div class="stat-card"><small>Winners confirmed</small><strong>${state.winners.length}<span class="muted">/5</span></strong></div>
    </div>
    <div class="room-banner"><div><small>Share this room code with players</small><span class="room-code">${escapeHtml(game.room_code)} <button type="button" data-action="copy-room" aria-label="Copy room code">Copy</button></span></div>${gameTag(game.status)}</div>
    <div class="admin-layout">
      <section class="panel">
        <div class="section-title"><h2>Assign player tickets</h2><span class="tag">${state.tickets.length} assigned</span></div>
        <p class="panel-subtitle">Enter a unique ticket number and the player's name. A random 15-number Tambola ticket is generated for them.</p>
        ${ticketForm}
        <div class="divider"></div>
        <div class="data-list">${adminTicketRows()}</div>
      </section>
      <section class="panel">
        <div class="section-title"><h2>Live game control</h2>${gameTag(game.status)}</div>
        <p class="panel-subtitle">Numbers are drawn without repeats. Keep this page open while automatic calling is active.</p>
        ${scheduleEditor}
        <div class="admin-controls"><div class="field"><label>Call interval</label><div class="stat-card"><strong>${game.draw_interval_seconds}s</strong></div></div>${startControls}</div>
        <div class="divider"></div>
        <div class="current-call" style="min-height:120px;padding:15px">
          <div><small>${game.status === "running" ? "Latest number" : "Game status"}</small><h2>${latest ? `${latest.number} called` : game.status === "finished" ? "Game complete" : game.status === "waiting" ? "Ready when you are" : "Drawing…"}</h2><p>${latest ? `Called at ${formatTime(latest.drawn_at)}` : `${state.called.length} numbers called so far`}</p></div>
          <div class="ball ${latest ? "" : "empty"}" style="width:82px;height:82px;font-size:30px">${latest ? latest.number : "—"}</div>
        </div>
        <div class="recent-calls">${state.called.slice(-12).reverse().map(({ number }) => `<span class="call-chip">${number}</span>`).join("") || `<span class="winner-info">The called numbers will appear here.</span>`}</div>
      </section>
      <section class="panel" style="grid-column:1/-1">
        <div class="section-title"><h2>Automatic winners</h2><span class="tag">${state.winners.length} / 5</span></div>
        <div class="winner-list">${winnersMarkup(state.winners)}</div>
      </section>
    </div>`,
    `<button class="button secondary" type="button" data-action="admin-home">All rooms</button>`,
  );
  ensureDrawTimer();
}

function ensureDrawTimer() {
  const shouldDraw = state.route === "admin-game" && state.game?.status === "running";
  if (!shouldDraw && state.drawTimer) {
    clearInterval(state.drawTimer);
    state.drawTimer = null;
  }
  if (shouldDraw && !state.drawTimer) {
    state.drawTimer = setInterval(async () => {
      if (state.drawPending || state.game?.status !== "running") return;
      state.drawPending = true;
      const { data, error } = await state.supabase.rpc("draw_next_number", { p_game_id: state.game.id });
      state.drawPending = false;
      if (error) {
        showToast(error.message, true);
        return;
      }
      if (data?.finished) showToast("All 90 numbers have been called.");
    }, 1000);
  }
}

async function loadGameData() {
  if (!state.game) return;
  const gameId = state.game.id;
  const [gameResult, callsResult, winnersResult] = await Promise.all([
    state.supabase.from("games").select("*").eq("id", gameId).single(),
    state.supabase.from("called_numbers").select("number, order_index, drawn_at").eq("game_id", gameId).order("order_index"),
    state.supabase.from("winners").select("category, ticket_id, winner_name, ticket_number, called_at_order").eq("game_id", gameId).order("created_at"),
  ]);
  if (gameResult.error?.code === "PGRST116" && state.route === "player-game") {
    clearSubscriptions();
    state.game = null;
    state.playerTicket = null;
    renderHome();
    showToast("This game has been deleted by the admin.");
    return;
  }
  if (gameResult.error) throw gameResult.error;
  if (callsResult.error) throw callsResult.error;
  if (winnersResult.error) throw winnersResult.error;
  state.game = gameResult.data;
  state.called = callsResult.data ?? [];
  state.winners = winnersResult.data ?? [];
  if (state.route === "admin-game") {
    const { data, error } = await state.supabase.from("tickets").select("id, ticket_number, player_name").eq("game_id", gameId).order("ticket_number");
    if (error) throw error;
    state.tickets = data ?? [];
    renderAdminGame();
  } else if (state.route === "player-game") {
    renderPlayerGame();
  }
}

async function openGame(game, route) {
  clearInterval(state.availabilityTimer);
  if (route !== "player-game") {
    clearInterval(state.countdownTimer);
    state.countdownTimer = null;
  }
  clearSubscriptions();
  state.game = game;
  state.route = route;
  state.called = [];
  state.winners = [];
  state.tickets = [];
  app.innerHTML = `<section class="loading-card"><span class="spinner"></span><p>Opening game room…</p></section>`;
  try {
    await loadGameData();
    subscribeToGame();
  } catch (error) {
    showToast(error.message, true);
    route === "admin-game" ? renderAdminHome() : renderHome();
  }
}

function subscribeToGame() {
  if (!state.game) return;
  const gameId = state.game.id;
  const channel = state.supabase.channel(`game-${gameId}-${Math.random().toString(36).slice(2, 8)}`);
  for (const table of ["games", "called_numbers", "winners"]) {
    channel.on("postgres_changes", {
      event: "*",
      schema: "public",
      table,
      filter: `${table === "games" ? "id" : "game_id"}=eq.${gameId}`,
    }, () => {
      loadGameData().catch((error) => showToast(error.message, true));
    });
  }
  if (state.route === "admin-game") {
    channel.on("postgres_changes", {
      event: "*",
      schema: "public",
      table: "tickets",
      filter: `game_id=eq.${gameId}`,
    }, () => {
      loadGameData().catch((error) => showToast(error.message, true));
    });
  }
  state.channel = channel.subscribe();
}

function clearSubscriptions() {
  if (state.drawTimer) clearInterval(state.drawTimer);
  state.drawTimer = null;
  state.drawPending = false;
  if (state.channel) state.supabase.removeChannel(state.channel);
  state.channel = null;
}

function makeRoomCode() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  return `SH${Array.from({ length: 4 }, () => alphabet[Math.floor(Math.random() * alphabet.length)]).join("")}`;
}

async function handleSubmit(event) {
  const form = event.target.closest("form[data-form]");
  if (!form) return;
  event.preventDefault();
  if (state.loading) return;
  const formData = new FormData(form);
  const values = Object.fromEntries(formData.entries());
  setLoading(true);
  try {
    if (form.dataset.form === "player-login") {
      const selectedRoom = state.publicGames.find((game) => game.id === values.game_id);
      const ticketNumber = Number(values.ticket_number);
      if (!selectedRoom) throw new Error("Choose an open game room first.");
      if (!Number.isInteger(ticketNumber) || ticketNumber < 1 || ticketNumber > selectedRoom.ticket_limit) {
        throw new Error(`Ticket number must be between 1 and ${selectedRoom.ticket_limit}.`);
      }
      if (!selectedRoom.sold_ticket_numbers.includes(ticketNumber)) {
        throw new Error("This ticket is still available. Ask the admin to assign it to your name first.");
      }
      const { data, error } = await state.supabase.rpc("player_ticket", {
        p_game_id: values.game_id,
        p_player_name: values.player_name.trim(),
        p_ticket_number: ticketNumber,
      });
      if (error) throw error;
      state.playerTicket = data.ticket;
      await openGame(data.game, "player-game");
    }
    if (form.dataset.form === "admin-login") {
      const email = values.email.trim().toLowerCase();
      if (!ADMIN_EMAILS.has(email)) throw new Error("This email is not on the administrator allowlist.");
      const { data, error } = await state.supabase.auth.signInWithPassword({
        email,
        password: values.password,
      });
      if (error) throw error;
      state.session = data.session;
      if (!isAdmin(data.session)) {
        await state.supabase.auth.signOut();
        state.session = null;
        throw new Error("This account does not have administrator access.");
      }
      await loadAdminGames();
      renderAdminHome();
    }
    if (form.dataset.form === "create-game") {
      const scheduledAt = new Date(values.scheduled_at);
      if (Number.isNaN(scheduledAt.getTime()) || scheduledAt <= new Date()) {
        throw new Error("Choose a future date and time for the game.");
      }
      const { data, error } = await state.supabase.from("games").insert({
        room_code: makeRoomCode(),
        title: values.title.trim(),
        status: "waiting",
        ticket_limit: Number(values.ticket_limit),
        scheduled_at: scheduledAt.toISOString(),
        draw_interval_seconds: Number(values.interval),
        created_by: state.session.user.id,
      }).select("*").single();
      if (error) throw error;
      await openGame(data, "admin-game");
      showToast(`Room ${data.room_code} is ready.`);
    }
    if (form.dataset.form === "update-schedule") {
      if (!state.game || state.game.status !== "waiting") {
        throw new Error("The start time can only be changed before the game starts.");
      }
      const scheduledAt = new Date(values.scheduled_at);
      if (Number.isNaN(scheduledAt.getTime()) || scheduledAt <= new Date()) {
        throw new Error("Choose a future date and time for the game.");
      }
      const { error } = await state.supabase
        .from("games")
        .update({ scheduled_at: scheduledAt.toISOString() })
        .eq("id", state.game.id);
      if (error) throw error;
      await loadGameData();
      showToast("Game start time updated. Players' countdown will refresh shortly.");
    }
    if (form.dataset.form === "assign-ticket") {
      const ticket = {
        ticket_number: Number(values.ticket_number),
        player_name: values.player_name.trim(),
        numbers: generateTicket(),
      };
      const { data, error } = await state.supabase.rpc("assign_housie_ticket", {
        p_game_id: state.game.id,
        p_ticket_number: ticket.ticket_number,
        p_player_name: ticket.player_name,
        p_numbers: ticket.numbers,
      });
      if (error) throw error;
      if (!data?.id) throw new Error("The ticket was not created. Please verify the Supabase repair script is installed.");
      await loadGameData();
      showToast(`Ticket #${ticket.ticket_number} assigned to ${ticket.player_name}.`);
    }
  } catch (error) {
    showToast(error.message || "Something went wrong. Please try again.", true);
  } finally {
    setLoading(false);
  }
}

async function handleAction(button) {
  const action = button.dataset.action;
  try {
    if (action === "home" || action === "leave-game") {
      await showPlayerHome();
    }
    if (action === "admin-home") {
      clearSubscriptions();
      state.game = null;
      await loadAdminGames();
      renderAdminHome();
    }
    if (action === "open-game") {
      const game = state.games.find((item) => item.id === button.dataset.id);
      if (!game) throw new Error("That game could not be found.");
      await openGame(game, "admin-game");
    }
    if (action === "delete-game") {
      const game = state.games.find((item) => item.id === button.dataset.id) ?? state.game;
      if (!game || game.status !== "finished") {
        throw new Error("Only completed games can be deleted.");
      }
      const confirmed = window.confirm(
        `Permanently delete "${game.title}" and its tickets, called numbers, and winners? Players will no longer be able to enter this game.`,
      );
      if (!confirmed) return;
      const { data, error } = await state.supabase
        .from("games")
        .delete()
        .eq("id", game.id)
        .select("id");
      if (error) throw error;
      if (!data?.length) throw new Error("Game history was not deleted. Confirm the game is completed and you are signed in as its admin.");
      if (state.game?.id === game.id) {
        clearSubscriptions();
        state.game = null;
      }
      await loadAdminGames();
      renderAdminHome();
      showToast("Completed game history deleted.");
    }
    if (action === "sign-out") {
      clearSubscriptions();
      const { error } = await state.supabase.auth.signOut();
      if (error) throw error;
      state.session = null;
      state.game = null;
      await showPlayerHome();
    }
    if (action === "start-game" || action === "pause-game") {
      if (action === "start-game" && state.tickets.length === 0) {
        throw new Error("Assign at least one ticket before starting the game.");
      }
      const status = action === "start-game" ? "running" : "waiting";
      const { error } = await state.supabase.from("games").update({ status }).eq("id", state.game.id);
      if (error) throw error;
      await loadGameData();
      showToast(status === "running" ? "Automatic calling has started." : "Number calling paused.");
    }
    if (action === "copy-room") {
      await navigator.clipboard.writeText(state.game.room_code);
      showToast("Room code copied.");
    }
    if (action === "select-player-room") {
      const playerName = app.querySelector("#player-name")?.value ?? "";
      const playerTicketNumber = app.querySelector("#player-ticket-number")?.value ?? "";
      state.selectedPublicGameId = button.dataset.gameId;
      renderHome();
      const nameInput = app.querySelector("#player-name");
      const ticketInput = app.querySelector("#player-ticket-number");
      if (nameInput) nameInput.value = playerName;
      if (ticketInput) ticketInput.value = playerTicketNumber;
    }
    if (action === "refresh-availability") {
      await refreshPublicGames();
      showToast("Ticket availability updated.");
    }
    if (action === "copy-player-login") {
      const text = `Room: ${button.dataset.room}\nName: ${button.dataset.name}\nTicket: ${button.dataset.ticket}`;
      await navigator.clipboard.writeText(text);
      showToast("Player login details copied.");
    }
  } catch (error) {
    showToast(error.message || "Action failed. Please try again.", true);
  }
}

async function initialize() {
  const config = window.SUPER_HOUSIE_CONFIG ?? {};
  if (!config.supabaseUrl || !config.supabaseAnonKey || config.supabaseUrl.includes("YOUR_PROJECT_ID") || config.supabaseAnonKey.includes("YOUR_SUPABASE")) {
    renderConfigError();
    return;
  }
  state.supabase = createClient(config.supabaseUrl, config.supabaseAnonKey);
  const { data, error } = await state.supabase.auth.getSession();
  if (error) throw error;
  state.session = data.session;
  state.supabase.auth.onAuthStateChange((_event, session) => {
    state.session = session;
    if (session && !isAdmin(session)) {
      state.supabase.auth.signOut().catch((error) => showToast(error.message, true));
      renderAdminLogin("That account does not have administrator access.");
    } else if (session && (state.route === "admin-login" || state.route === "home")) {
      loadAdminGames().then(renderAdminHome).catch((error) => showToast(error.message, true));
    }
  });
  if (state.session && !isAdmin()) {
    await state.supabase.auth.signOut();
    state.session = null;
  }
  if (state.session && isAdmin()) {
    await loadAdminGames();
    renderAdminHome();
  } else {
    await showPlayerHome();
  }
}

document.querySelector("#admin-entry").addEventListener("click", async () => {
  if (state.session && isAdmin()) {
    try {
      await loadAdminGames();
      renderAdminHome();
    } catch (error) {
      showToast(error.message, true);
    }
  } else if (state.supabase) {
    renderAdminLogin();
  } else {
    renderConfigError();
  }
});
app.addEventListener("submit", (event) => {
  handleSubmit(event).catch((error) => showToast(error.message, true));
});
app.addEventListener("click", (event) => {
  const button = event.target.closest("button[data-action]");
  if (button) handleAction(button);
});

initialize().catch((error) => {
  setPage("Could not connect", "Check your Supabase settings and reload the page.", `<section class="error-card"><h2>Connection failed</h2><p>${escapeHtml(error.message)}</p></section>`);
});
