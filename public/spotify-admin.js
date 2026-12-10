// public/spotify-admin.js - Dedicated Spotify Studio & Theme Previews (ESM)
const socket = io("/admin");

const badgeSpotifyStatus = document.getElementById("badgeSpotifyStatus");
const btnCopySpotifyObsUrl = document.getElementById("btnCopySpotifyObsUrl");
const spotifyUserAvatarWrap = document.getElementById("spotifyUserAvatarWrap");
const spotifyUserName = document.getElementById("spotifyUserName");
const btnSpotifyLogin = document.getElementById("btnSpotifyLogin");
const btnSpotifyDisconnect = document.getElementById("btnSpotifyDisconnect");
const spotifyConfigHint = document.getElementById("spotifyConfigHint");
const checkSpotifyEnabled = document.getElementById("checkSpotifyEnabled");
const spotifyLiveNowPlaying = document.getElementById("spotifyLiveNowPlaying");
const btnSpotifySkip = document.getElementById("btnSpotifySkip");
const btnSpotifyClearQueue = document.getElementById("btnSpotifyClearQueue");

const spLivePreviewFrame = document.getElementById("spLivePreviewFrame");
const spPreviewSkinTag = document.getElementById("spPreviewSkinTag");
const btnPreviewMock = document.getElementById("btnPreviewMock");
const btnPreviewLive = document.getElementById("btnPreviewLive");
const btnReloadPreview = document.getElementById("btnReloadPreview");
const spThemeCardsGrid = document.getElementById("spThemeCardsGrid");

const checkSpotifyCleanFirst = document.getElementById("checkSpotifyCleanFirst");
const checkSpotifyAllowExplicit = document.getElementById("checkSpotifyAllowExplicit");
const checkSpotifyAllowSkip = document.getElementById("checkSpotifyAllowSkip");
const inputSpotifyMaxQueue = document.getElementById("inputSpotifyMaxQueue");
const inputSpotifyMaxQueueUser = document.getElementById("inputSpotifyMaxQueueUser");
const btnSaveSpotifyRules = document.getElementById("btnSaveSpotifyRules");

const inputSpotifyTestSong = document.getElementById("inputSpotifyTestSong");
const btnSpotifyTestQueue = document.getElementById("btnSpotifyTestQueue");
const spotifyQueueList = document.getElementById("spotifyQueueList");

const inputBlacklistUser = document.getElementById("inputBlacklistUser");
const btnAddBlacklist = document.getElementById("btnAddBlacklist");
const spotifyBlacklistWrap = document.getElementById("spotifyBlacklistWrap");
const toast = document.getElementById("toast");

const checkAutoPromoteMods = document.getElementById("checkAutoPromoteMods");
const inputStaffUsername = document.getElementById("inputStaffUsername");
const selectStaffRole = document.getElementById("selectStaffRole");
const btnAddStaffUser = document.getElementById("btnAddStaffUser");
const spStaffTableBody = document.getElementById("spStaffTableBody");

const spRoleTabs = document.getElementById("spRoleTabs");
const permAllowExplicit = document.getElementById("permAllowExplicit");
const permCanSkip = document.getElementById("permCanSkip");
const permCanRevokeOthers = document.getElementById("permCanRevokeOthers");
const permCanPlayNext = document.getElementById("permCanPlayNext");
const permCanClearQueue = document.getElementById("permCanClearQueue");
const permBypassOverallLimit = document.getElementById("permBypassOverallLimit");
const permMaxQueueUser = document.getElementById("permMaxQueueUser");
const spRoleLabelMax = document.getElementById("spRoleLabelMax");
const btnSaveRolePermissions = document.getElementById("btnSaveRolePermissions");

const THEMES = [
  { id: "mini-winamp", name: "Minimal Winamp Bar", desc: "Ultra-clean compact bar: live green EQ, song title & play bar", kind: "mini-winamp" },
  { id: "mini-ipod-silver", name: "Minimal Silver Wheel", desc: "Ultra-clean compact silver bar: mini wheel, song title & blue play bar", kind: "mini-ipod-silver" },
  { id: "mini-ipod-dark", name: "Minimal Dark & Red", desc: "Ultra-clean obsidian bar: crimson wheel, song title & red play bar", kind: "mini-ipod-dark" },
  { id: "mini-wmp-xp", name: "Minimal XP Metallic", desc: "Ultra-clean silver-blue bar: live EQ, song title & lime play bar", kind: "mini-wmp-xp" },
  { id: "mini-wmp-aero", name: "Minimal Aero Glass", desc: "Ultra-clean dark glass bar: album cover, song title & sapphire play bar", kind: "mini-wmp-aero" },
  { id: "mini-walkman", name: "Minimal Walkman Cassette", desc: "Ultra-clean retro bar: spinning tape reels, song title & amber play bar", kind: "mini-walkman" },

  { id: "winamp", name: "Winamp Classic", desc: "Classic green Winamp chassis with equalizer & playlist", kind: "winamp", color: "#29f24d", bar: "#1d4ed8" },
  { id: "winamp-blue", name: "Winamp Electric Blue", desc: "Deep navy Winamp chassis with ice-blue LCD & glow", kind: "winamp", color: "#38bdf8", bar: "#0369a1" },
  { id: "winamp-purple", name: "Winamp Cyber Purple", desc: "Dark violet Winamp chassis with neon purple LCD", kind: "winamp", color: "#c084fc", bar: "#6d28d9" },
  { id: "winamp-amber", name: "Winamp Gold Amber", desc: "Warm charcoal Winamp chassis with retro amber LCD", kind: "winamp", color: "#fbbf24", bar: "#b45309" },
  { id: "winamp-pink", name: "Winamp Synth Pink", desc: "Dark plum Winamp chassis with hot pink LCD & glow", kind: "winamp", color: "#ff4da6", bar: "#be185d" },
  { id: "winamp-red", name: "Winamp Crimson", desc: "Obsidian Winamp chassis with crimson-red LCD & glow", kind: "winamp", color: "#fb7185", bar: "#991b1b" },

  { id: "ipod-dock", name: "iPod Classic Dock (Silver)", desc: "Anodized silver iPod Classic with Universal Request Dock", kind: "ipod-dock", body: "linear-gradient(180deg,#e2e8f0,#94a3b8)", wheel: "#f8fafc", center: "#cbd5e1", dock: "#1e293b", dockFg: "#f8fafc" },
  { id: "ipod-dock-white", name: "iPod Classic Dock (White)", desc: "Glossy pearl-white iPod Classic with Universal Request Dock", kind: "ipod-dock", body: "linear-gradient(180deg,#ffffff,#e2e8f0)", wheel: "#e2e8f0", center: "#ffffff", dock: "#f8fafc", dockFg: "#0f172a" },
  { id: "ipod-dock-u2", name: "iPod Classic Dock (U2)", desc: "Obsidian black iPod with red Click Wheel & dark queue dock", kind: "ipod-dock", body: "linear-gradient(180deg,#1f2937,#090d16)", wheel: "#dc2626", center: "#111827", dock: "#090d16", dockFg: "#fca5a5" },

  { id: "ipod-bar", name: "iPod Split-Screen (Silver)", desc: "Landscape iPod bar with split-screen Now Playing & Up Next", kind: "ipod-bar", body: "linear-gradient(180deg,#e2e8f0,#94a3b8)", wheel: "#f8fafc", center: "#cbd5e1" },
  { id: "ipod-bar-white", name: "iPod Split-Screen (White)", desc: "Pearl-white horizontal split-screen iPod streamer bar", kind: "ipod-bar", body: "linear-gradient(180deg,#ffffff,#e2e8f0)", wheel: "#e2e8f0", center: "#ffffff" },
  { id: "ipod-bar-u2", name: "iPod Split-Screen (U2)", desc: "Black & red Click Wheel horizontal split-screen iPod bar", kind: "ipod-bar", body: "linear-gradient(180deg,#1f2937,#090d16)", wheel: "#dc2626", center: "#111827" },

  { id: "wmp-xp", name: "WMP 9 / XP Metallic", desc: "Curved Windows XP silver-blue skin with live spectrum & slide tray", kind: "wmp-xp" },
  { id: "wmp-aero", name: "WMP 11 / Aero Glass", desc: "Obsidian Vista/Win7 black glass mini-player with sapphire glow", kind: "wmp-aero" },
  { id: "walkman-blue", name: "Walkman TPS-L2 Cassette", desc: "1979 metallic blue cassette Walkman with spinning reels & J-Card", kind: "walkman-blue" },
  { id: "walkman-pro", name: "Walkman 90s Hi-Fi Deck", desc: "Smoked-glass gunmetal cassette bar with spinning hubs & EL LCD", kind: "walkman-pro" }
];

let activeSkin = "winamp";
let previewMode = "preview"; // 'preview' (mock) or 'live' (idle=show)
let blacklistedUsers = [];
let staffUsers = [];
let activeRoleTab = "admin";
let roleSettings = {
  autoPromoteTikTokMods: true,
  admin: { allowExplicit: true, canSkip: true, canRevokeOthers: true, canPlayNext: true, canClearQueue: true, canBlacklist: true, bypassOverallLimit: true, maxQueueUser: 10 },
  mod: { allowExplicit: true, canSkip: true, canRevokeOthers: true, canPlayNext: true, canClearQueue: false, canBlacklist: true, bypassOverallLimit: false, maxQueueUser: 5 },
  viewer: { allowExplicit: false, canSkip: false, canRevokeOthers: false, canPlayNext: false, canClearQueue: false, canBlacklist: false, bypassOverallLimit: false, maxQueueUser: 2 }
};
let toastTimer = null;

function esc(s) {
  return String(s || "").replace(/[&<>"']/g, (m) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[m]));
}

function showToast(msg) {
  if (!toast) return;
  toast.textContent = msg;
  toast.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("show"), 2400);
}

function buildMiniPreview(t) {
  if (t.kind === "mini-winamp") {
    return `
      <div style="width:100%;max-width:196px;background:#181c24;border:1.5px solid #4b5563;border-radius:6px;padding:7px 9px;display:flex;align-items:center;gap:8px;font-family:monospace">
        <div class="mini-eq" style="background:#090d14;padding:3px;border-radius:4px"><span style="height:7px;background:#29f24d"></span><span style="height:13px;background:#29f24d"></span><span style="height:9px;background:#29f24d"></span></div>
        <div style="flex:1;min-width:0">
          <div style="font-size:9px;font-weight:800;color:#29f24d">BLINDING LIGHTS</div>
          <div style="height:4px;background:#090d14;border-radius:4px;margin-top:5px;overflow:hidden"><div style="width:65%;height:100%;background:#29f24d"></div></div>
        </div>
      </div>`;
  }
  if (t.kind === "mini-ipod-silver" || t.kind === "mini-ipod-dark") {
    const dark = t.kind === "mini-ipod-dark";
    return `
      <div style="width:100%;max-width:196px;background:${dark ? "linear-gradient(180deg,#1f2937,#09090b)" : "linear-gradient(180deg,#f1f5f9,#cbd5e1)"};border:1.5px solid ${dark ? "#3f3f46" : "#94a3b8"};border-radius:12px;padding:7px 9px;display:flex;align-items:center;gap:8px">
        <div style="width:26px;height:26px;border-radius:50%;background:${dark ? "#dc2626" : "#fff"};display:flex;align-items:center;justify-content:center;flex-shrink:0"><div style="width:9px;height:9px;border-radius:50%;background:${dark ? "#18181b" : "#cbd5e1"}"></div></div>
        <div style="flex:1;min-width:0">
          <div style="font-size:9px;font-weight:800;color:${dark ? "#fff" : "#0f172a"}">Blinding Lights</div>
          <div style="height:4px;background:${dark ? "#27272a" : "#94a3b8"};border-radius:4px;margin-top:5px;overflow:hidden"><div style="width:65%;height:100%;background:${dark ? "#ef4444" : "#2563eb"}"></div></div>
        </div>
      </div>`;
  }
  if (t.kind === "mini-wmp-xp") {
    return `
      <div style="width:100%;max-width:196px;background:linear-gradient(180deg,#eef2f7,#94a3b8);border:1.5px solid #475569;border-radius:14px;padding:7px 9px;display:flex;align-items:center;gap:8px">
        <div class="mini-eq" style="background:#071426;padding:3px;border-radius:4px"><span style="height:8px;background:#a3e635"></span><span style="height:13px;background:#38bdf8"></span><span style="height:10px;background:#a3e635"></span></div>
        <div style="flex:1;min-width:0">
          <div style="font-size:9px;font-weight:800;color:#0f172a">Blinding Lights</div>
          <div style="height:4px;background:#0f172a;border-radius:4px;margin-top:5px;overflow:hidden"><div style="width:65%;height:100%;background:linear-gradient(90deg,#2563eb,#a3e635)"></div></div>
        </div>
      </div>`;
  }
  if (t.kind === "mini-wmp-aero") {
    return `
      <div style="width:100%;max-width:196px;background:linear-gradient(135deg,#0b162a,#030712);border:1.5px solid rgba(56,189,248,0.5);border-radius:10px;padding:7px 9px;display:flex;align-items:center;gap:8px">
        <div style="width:28px;height:28px;border-radius:6px;background:linear-gradient(135deg,#0ea5e9,#1d4ed8);flex-shrink:0"></div>
        <div style="flex:1;min-width:0">
          <div style="font-size:9px;font-weight:800;color:#fff">Blinding Lights</div>
          <div style="height:4px;background:rgba(56,189,248,0.2);border-radius:4px;margin-top:5px;overflow:hidden"><div style="width:65%;height:100%;background:#38bdf8"></div></div>
        </div>
      </div>`;
  }
  if (t.kind === "mini-walkman") {
    return `
      <div style="width:100%;max-width:196px;background:linear-gradient(135deg,#1d3b66,#0f2138);border:1.5px solid #47688d;border-radius:8px;padding:7px 9px;display:flex;align-items:center;gap:8px">
        <div style="display:flex;gap:3px;background:#091322;padding:4px;border-radius:5px"><div class="mini-reel" style="width:12px;height:12px"></div><div class="mini-reel" style="width:12px;height:12px"></div></div>
        <div style="flex:1;min-width:0">
          <div style="font-size:9px;font-weight:800;color:#fff">Blinding Lights</div>
          <div style="height:4px;background:#091322;border-radius:4px;margin-top:5px;overflow:hidden"><div style="width:65%;height:100%;background:#f97316"></div></div>
        </div>
      </div>`;
  }
  if (t.kind === "winamp") {
    return `
      <div class="mini-winamp">
        <div class="mini-winamp-bar" style="background:linear-gradient(90deg,${t.bar},#1e293b)"></div>
        <div class="mini-winamp-lcd" style="color:${t.color}">
          <span>▶ BLINDING LIGHTS</span>
          <div class="mini-eq">
            <span style="height:6px;background:${t.color}"></span>
            <span style="height:12px;background:${t.color}"></span>
            <span style="height:9px;background:${t.color}"></span>
            <span style="height:14px;background:${t.color}"></span>
          </div>
        </div>
      </div>`;
  }
  if (t.kind === "ipod-dock") {
    return `
      <div class="mini-ipod-dock">
        <div class="mini-ipod-body" style="background:${t.body};border:1px solid #64748b">
          <div class="mini-ipod-screen">▶ Blinding<br><span style="opacity:.65">The Weeknd</span></div>
          <div class="mini-ipod-wheel" style="background:${t.wheel}">
            <div class="mini-ipod-wheel-center" style="background:${t.center}"></div>
          </div>
        </div>
        <div class="mini-ipod-queue" style="background:${t.dock};color:${t.dockFg};border:1px solid #475569">
          <div style="font-weight:800;opacity:.7">UP NEXT</div>
          <div>1. Save Your Tears</div>
          <div>2. Starboy</div>
        </div>
      </div>`;
  }
  if (t.kind === "ipod-bar") {
    return `
      <div class="mini-ipod-bar" style="background:${t.body};border:1px solid #64748b">
        <div class="mini-ipod-wheel" style="background:${t.wheel};flex-shrink:0">
          <div class="mini-ipod-wheel-center" style="background:${t.center}"></div>
        </div>
        <div class="mini-ipod-bar-screen">
          <div style="padding:4px;font-size:7px;font-weight:800;color:#0f172a;border-right:1px solid #cbd5e1">▶ Now Playing<br><span style="color:#2563eb">Blinding Lights</span></div>
          <div style="padding:4px;font-size:7px;color:#334155">1. Save Tears<br>2. Starboy</div>
        </div>
      </div>`;
  }
  if (t.kind === "wmp-xp") {
    return `
      <div class="mini-wmp-xp">
        <div style="display:flex;justify-content:space-between;align-items:center;font-size:8px;font-weight:800;color:#1e293b">
          <span>🪟 Windows Media</span>
          <span style="color:#1d4ed8">▶ 2:18</span>
        </div>
        <div style="background:#0f172a;border-radius:4px;padding:4px 6px;display:flex;justify-content:space-between;align-items:center">
          <span style="font-size:8px;color:#a3e635;font-weight:700">Blinding Lights</span>
          <div class="mini-eq">
            <span style="height:8px;background:#a3e635"></span>
            <span style="height:13px;background:#38bdf8"></span>
            <span style="height:10px;background:#a3e635"></span>
          </div>
        </div>
      </div>`;
  }
  if (t.kind === "wmp-aero") {
    return `
      <div class="mini-wmp-aero">
        <div style="width:36px;height:36px;border-radius:6px;background:linear-gradient(135deg,#0ea5e9,#1d4ed8);border:1px solid rgba(255,255,255,0.4);flex-shrink:0"></div>
        <div style="min-width:0;flex:1">
          <div style="font-size:9px;font-weight:800;color:#fff">Blinding Lights</div>
          <div style="font-size:8px;color:#7dd3fc">The Weeknd • Aero</div>
          <div style="height:4px;background:rgba(56,189,248,0.25);border-radius:4px;margin-top:5px;overflow:hidden">
            <div style="width:65%;height:100%;background:#38bdf8"></div>
          </div>
        </div>
      </div>`;
  }
  if (t.kind === "walkman-blue") {
    return `
      <div class="mini-walkman-blue">
        <div style="display:flex;gap:4px;background:#0f172a;padding:6px;border-radius:6px;border:1px solid #93c5fd">
          <div class="mini-reel"></div>
          <div class="mini-reel"></div>
        </div>
        <div style="flex:1;min-width:0">
          <div style="font-size:8px;font-weight:800;color:#fed7aa">TPS-L2 CASSETTE</div>
          <div style="font-size:9px;font-weight:800;color:#fff">Blinding Lights</div>
        </div>
      </div>`;
  }
  return `
    <div class="mini-walkman-pro">
      <div style="display:flex;gap:4px;background:#020617;padding:6px;border-radius:6px;border:1px solid #334155">
        <div class="mini-reel" style="border-color:#22d3ee"></div>
        <div class="mini-reel" style="border-color:#22d3ee"></div>
      </div>
      <div style="flex:1;min-width:0">
        <div style="font-size:8px;font-weight:800;color:#22d3ee">HI-FI EL DECK</div>
        <div style="font-size:9px;font-weight:800;color:#e2e8f0">Blinding Lights</div>
      </div>
    </div>`;
}

function updateLivePreviewFrame(skin) {
  const clean = skin || activeSkin || "winamp";
  if (spPreviewSkinTag) spPreviewSkinTag.textContent = clean;
  if (!spLivePreviewFrame) return;
  const param = previewMode === "live" ? "idle=show" : "preview=true";
  spLivePreviewFrame.src = `/spotify?${param}&skin=${encodeURIComponent(clean)}`;
}

function renderThemeCards(selectedSkin) {
  activeSkin = selectedSkin || "winamp";
  if (!spThemeCardsGrid) return;
  spThemeCardsGrid.innerHTML = THEMES.map((t) => {
    const isActive = t.id === activeSkin;
    return `
      <button type="button" class="sp-theme-card ${isActive ? "active" : ""}" data-skin="${esc(t.id)}">
        <span class="sp-theme-active-pill">ACTIVE</span>
        <div class="sp-mini-stage">${buildMiniPreview(t)}</div>
        <div class="sp-theme-meta">
          <span class="sp-theme-name">${esc(t.name)}</span>
        </div>
        <div class="sp-theme-desc">${esc(t.desc)}</div>
      </button>`;
  }).join("");

  spThemeCardsGrid.querySelectorAll(".sp-theme-card").forEach((card) => {
    card.addEventListener("click", () => {
      const skin = card.getAttribute("data-skin");
      if (!skin) return;
      renderThemeCards(skin);
      updateLivePreviewFrame(skin);
      socket.emit("spotify_action", { action: "set_skin", skin });
      showToast(`🎨 Switched theme to ${skin}`);
    });
  });
}

function renderBlacklist() {
  if (!spotifyBlacklistWrap) return;
  if (!blacklistedUsers.length) {
    spotifyBlacklistWrap.innerHTML = `<span style="font-size:11px;color:var(--fg-muted)">No blocked users</span>`;
    return;
  }
  spotifyBlacklistWrap.innerHTML = blacklistedUsers.map((u) => `
    <span class="sp-blacklist-chip">
      @${esc(u)}
      <button type="button" data-unblock="${esc(u)}" title="Unblock">✕</button>
    </span>
  `).join("");
  spotifyBlacklistWrap.querySelectorAll("[data-unblock]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const target = btn.getAttribute("data-unblock");
      blacklistedUsers = blacklistedUsers.filter((u) => u !== target);
      await saveSettings({ blacklistedUsers });
      renderBlacklist();
      showToast(`Unblocked @${target}`);
    });
  });
}

function renderPlayback(track, queue, isPlaying) {
  if (spotifyLiveNowPlaying) {
    if (track?.name) {
      const imgHtml = track.image ? `<img src="${esc(track.image)}" alt="Art">` : "";
      const reqText = track.requestedBy ? ` • Req: @${esc(track.requestedBy)}` : "";
      spotifyLiveNowPlaying.innerHTML = `
        ${imgHtml}
        <div style="min-width:0;flex:1">
          <div style="font-weight:700;font-size:13px;color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">
            ${isPlaying ? "▶️" : "⏸️"} ${esc(track.name)}
          </div>
          <div style="font-size:11px;color:var(--fg-muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis">
            ${esc(track.artist || "")}${reqText}
          </div>
        </div>`;
    } else {
      spotifyLiveNowPlaying.innerHTML = `<div style="font-size:12px;color:var(--fg-muted)">No active Spotify playback detected</div>`;
    }
  }

  if (spotifyQueueList) {
    const items = Array.isArray(queue) ? queue : [];
    if (!items.length) {
      spotifyQueueList.innerHTML = `<div style="font-size:12px;color:var(--fg-muted);text-align:center;padding:8px">Queue is empty</div>`;
    } else {
      spotifyQueueList.innerHTML = items.map((item, idx) => `
        <div class="spotify-queue-item">
          <div style="min-width:0;flex:1">
            <span style="color:var(--fg-muted);font-weight:700;margin-right:6px">${idx + 1}.</span>
            <strong style="color:#fff">${esc(item.name)}</strong>
            <span style="color:var(--fg-muted)"> - ${esc(item.artist)}</span>
            <span style="color:var(--sunflower-cream);margin-left:6px">@${esc(item.requestedBy || "Viewer")}</span>
          </div>
          <button type="button" class="btn-secondary spotify-remove-btn" data-id="${esc(item.id)}" style="padding:3px 8px;font-size:11px">✕</button>
        </div>`).join("");
      spotifyQueueList.querySelectorAll(".spotify-remove-btn").forEach((btn) => {
        btn.addEventListener("click", () => {
          const id = btn.getAttribute("data-id");
          if (id) socket.emit("spotify_action", { action: "remove", id });
        });
      });
    }
  }
}

function renderStatus(status) {
  if (!status) return;
  if (spotifyConfigHint) spotifyConfigHint.style.display = status.configured ? "none" : "block";

  if (status.connected) {
    if (badgeSpotifyStatus) { badgeSpotifyStatus.textContent = "Connected"; badgeSpotifyStatus.className = "status-pill connected"; }
    if (spotifyUserName) spotifyUserName.textContent = status.userProfile?.displayName || "Spotify Connected";
    if (spotifyUserAvatarWrap) {
      if (status.userProfile?.avatar) {
        spotifyUserAvatarWrap.innerHTML = `<img src="${esc(status.userProfile.avatar)}" alt="Spotify" style="width:22px;height:22px;border-radius:50%;object-fit:cover">`;
        spotifyUserAvatarWrap.style.display = "inline-flex";
      } else {
        spotifyUserAvatarWrap.style.display = "none";
      }
    }
    if (btnSpotifyLogin) btnSpotifyLogin.style.display = "none";
    if (btnSpotifyDisconnect) btnSpotifyDisconnect.style.display = "inline-flex";
  } else {
    if (badgeSpotifyStatus) { badgeSpotifyStatus.textContent = "Disconnected"; badgeSpotifyStatus.className = "status-pill"; }
    if (spotifyUserName) spotifyUserName.textContent = "Not logged into Spotify";
    if (spotifyUserAvatarWrap) spotifyUserAvatarWrap.style.display = "none";
    if (btnSpotifyLogin) btnSpotifyLogin.style.display = "inline-flex";
    if (btnSpotifyDisconnect) btnSpotifyDisconnect.style.display = "none";
  }

  if (checkSpotifyEnabled) checkSpotifyEnabled.checked = status.enabled !== false;
  if (status.rules) {
    if (checkSpotifyCleanFirst) checkSpotifyCleanFirst.checked = status.rules.cleanFirst !== false;
    if (checkSpotifyAllowExplicit) checkSpotifyAllowExplicit.checked = !!status.rules.allowExplicit;
    if (checkSpotifyAllowSkip) checkSpotifyAllowSkip.checked = !!status.rules.allowSkipRequested;
    if (inputSpotifyMaxQueue && document.activeElement !== inputSpotifyMaxQueue) {
      inputSpotifyMaxQueue.value = status.rules.maxQueueOverall ?? 7;
    }
    if (inputSpotifyMaxQueueUser && document.activeElement !== inputSpotifyMaxQueueUser) {
      inputSpotifyMaxQueueUser.value = status.rules.maxQueueUser ?? 2;
    }
  }
  if (Array.isArray(status.blacklistedUsers)) {
    blacklistedUsers = status.blacklistedUsers;
    renderBlacklist();
  }
  if (Array.isArray(status.users)) {
    staffUsers = status.users;
    renderStaffUsers();
  }
  if (status.roleSettings) {
    roleSettings = {
      autoPromoteTikTokMods: status.roleSettings.autoPromoteTikTokMods !== false,
      admin: { ...roleSettings.admin, ...(status.roleSettings.admin || {}) },
      mod: { ...roleSettings.mod, ...(status.roleSettings.mod || {}) },
      viewer: { ...roleSettings.viewer, ...(status.roleSettings.viewer || {}) }
    };
    renderRolePermissions();
  }
  if (status.skin && status.skin !== activeSkin) {
    renderThemeCards(status.skin);
    updateLivePreviewFrame(status.skin);
  }
  renderPlayback(status.currentTrack, status.queue, status.is_playing);
}

async function saveSettings(payload) {
  const res = await fetch("/api/spotify/settings", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  });
  const data = await res.json();
  if (data?.status) renderStatus(data.status);
}

async function fetchStatus() {
  try {
    const res = await fetch("/api/spotify/status");
    const data = await res.json();
    if (data?.ok) renderStatus(data);
  } catch {}
}

btnCopySpotifyObsUrl?.addEventListener("click", () => {
  const url = `${window.location.origin}/spotify`;
  navigator.clipboard.writeText(url).then(() => showToast("📋 Copied Spotify Overlay URL!")).catch(() => showToast(url));
});

btnPreviewMock?.addEventListener("click", () => { previewMode = "preview"; updateLivePreviewFrame(activeSkin); });
btnPreviewLive?.addEventListener("click", () => { previewMode = "live"; updateLivePreviewFrame(activeSkin); });
btnReloadPreview?.addEventListener("click", () => updateLivePreviewFrame(activeSkin));

btnSpotifyLogin?.addEventListener("click", () => {
  window.open("/api/spotify/login", "spotifyLogin", "width=520,height=720");
});

btnSpotifyDisconnect?.addEventListener("click", async () => {
  await fetch("/api/spotify/disconnect", { method: "POST" });
  fetchStatus();
  showToast("Spotify disconnected");
});

checkSpotifyEnabled?.addEventListener("change", async () => {
  await saveSettings({ enabled: checkSpotifyEnabled.checked });
  showToast(checkSpotifyEnabled.checked ? "🎵 Song requests enabled" : "🔇 Song requests paused");
});

btnSaveSpotifyRules?.addEventListener("click", async () => {
  await saveSettings({
    rules: {
      cleanFirst: !!checkSpotifyCleanFirst?.checked,
      allowExplicit: !!checkSpotifyAllowExplicit?.checked,
      allowSkipRequested: !!checkSpotifyAllowSkip?.checked,
      maxQueueOverall: parseInt(inputSpotifyMaxQueue?.value || "7", 10),
      maxQueueUser: parseInt(inputSpotifyMaxQueueUser?.value || "2", 10)
    }
  });
  showToast("💾 Spotify rules saved");
});

const queueManual = () => {
  const q = inputSpotifyTestSong?.value?.trim();
  if (!q) return;
  socket.emit("spotify_action", { action: "test_request", query: q, username: "Host" });
  if (inputSpotifyTestSong) inputSpotifyTestSong.value = "";
  showToast(`🎶 Queuing "${q}"...`);
};
btnSpotifyTestQueue?.addEventListener("click", queueManual);
inputSpotifyTestSong?.addEventListener("keydown", (e) => { if (e.key === "Enter") queueManual(); });

btnSpotifySkip?.addEventListener("click", () => { socket.emit("spotify_action", { action: "skip" }); showToast("⏭ Skipped track"); });
btnSpotifyClearQueue?.addEventListener("click", () => {
  if (confirm("Clear all queued songs?")) {
    socket.emit("spotify_action", { action: "clear_queue" });
    showToast("🗑️ Queue cleared");
  }
});

btnAddBlacklist?.addEventListener("click", async () => {
  const user = (inputBlacklistUser?.value || "").trim().replace(/^@/, "").toLowerCase();
  if (!user) return;
  if (!blacklistedUsers.includes(user)) blacklistedUsers.push(user);
  if (inputBlacklistUser) inputBlacklistUser.value = "";
  await saveSettings({ blacklistedUsers });
  renderBlacklist();
  showToast(`🚫 Blocked @${user}`);
});

window.addEventListener("message", (event) => {
  if (event.data?.type === "spotify_auth_success") {
    fetchStatus();
    showToast("🎧 Spotify connected!");
  }
});

socket.on("spotifyStatus", renderStatus);
socket.on("spotify_sync", (data) => {
  if (data) renderPlayback(data.currentTrack, data.queue, data.is_playing);
});
socket.on("spotify_theme_update", (data) => {
  if (data?.skin) {
    renderThemeCards(data.skin);
    updateLivePreviewFrame(data.skin);
  }
});
socket.on("spotify_notification", (data) => {
  if (data?.text) showToast(data.text);
});

renderThemeCards(activeSkin);
renderBlacklist();
renderStaffUsers();
renderRolePermissions();
fetchStatus();

function renderStaffUsers() {
  if (!spStaffTableBody) return;
  if (!staffUsers.length) {
    spStaffTableBody.innerHTML = `<tr><td colspan="4" style="text-align:center;color:var(--fg-muted);padding:12px">No staff users added yet. Add a TikTok username above to grant Explicit/Skip/Priority rights.</td></tr>`;
    return;
  }
  spStaffTableBody.innerHTML = staffUsers.map((u) => {
    const isAdm = u.role === "admin";
    const caps = isAdm ? "Explicit, Skip, Revoke, Clear, Priority" : "Explicit, Skip, Revoke, Priority";
    return `
      <tr>
        <td style="font-weight:700">@${esc(u.username)}</td>
        <td>
          <select class="field-input sp-staff-role-select" data-user="${esc(u.username)}" style="padding:4px 8px;font-size:11px">
            <option value="mod" ${!isAdm ? "selected" : ""}>🛡️ Moderator</option>
            <option value="admin" ${isAdm ? "selected" : ""}>👑 Admin</option>
          </select>
        </td>
        <td style="color:var(--fg-muted);font-size:11px">${caps}</td>
        <td style="text-align:right">
          <button type="button" class="btn-danger sp-staff-remove" data-user="${esc(u.username)}" style="padding:4px 8px;font-size:11px">✕</button>
        </td>
      </tr>`;
  }).join("");

  spStaffTableBody.querySelectorAll(".sp-staff-role-select").forEach((sel) => {
    sel.addEventListener("change", async () => {
      const target = sel.getAttribute("data-user");
      staffUsers = staffUsers.map((u) => u.username === target ? { ...u, role: sel.value } : u);
      await saveSettings({ users: staffUsers });
      showToast(`Updated @${target} to ${sel.value}`);
    });
  });

  spStaffTableBody.querySelectorAll(".sp-staff-remove").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const target = btn.getAttribute("data-user");
      staffUsers = staffUsers.filter((u) => u.username !== target);
      await saveSettings({ users: staffUsers });
      renderStaffUsers();
      showToast(`Removed @${target}`);
    });
  });
}

function renderRolePermissions() {
  if (checkAutoPromoteMods) checkAutoPromoteMods.checked = roleSettings.autoPromoteTikTokMods !== false;
  spRoleTabs?.querySelectorAll(".sp-role-tab").forEach((tab) => {
    tab.classList.toggle("active", tab.getAttribute("data-role") === activeRoleTab);
  });
  const cfg = roleSettings[activeRoleTab] || roleSettings.viewer;
  if (permAllowExplicit) permAllowExplicit.checked = !!cfg.allowExplicit;
  if (permCanSkip) permCanSkip.checked = !!cfg.canSkip;
  if (permCanRevokeOthers) permCanRevokeOthers.checked = !!cfg.canRevokeOthers;
  if (permCanPlayNext) permCanPlayNext.checked = !!cfg.canPlayNext;
  if (permCanClearQueue) permCanClearQueue.checked = !!cfg.canClearQueue;
  if (permBypassOverallLimit) permBypassOverallLimit.checked = !!cfg.bypassOverallLimit;
  if (permMaxQueueUser && document.activeElement !== permMaxQueueUser) {
    permMaxQueueUser.value = cfg.maxQueueUser ?? 2;
  }
  if (spRoleLabelMax) {
    spRoleLabelMax.textContent = activeRoleTab === "admin" ? "Admin" : (activeRoleTab === "mod" ? "Mod" : "Viewer");
  }
}

checkAutoPromoteMods?.addEventListener("change", async () => {
  roleSettings.autoPromoteTikTokMods = !!checkAutoPromoteMods.checked;
  await saveSettings({ roleSettings });
  showToast(roleSettings.autoPromoteTikTokMods ? "🛡️ TikTok Mods auto-promoted" : "Auto-promote disabled");
});

const addStaff = async () => {
  const username = (inputStaffUsername?.value || "").trim().replace(/^@/, "").toLowerCase();
  if (!username) return;
  const role = selectStaffRole?.value === "admin" ? "admin" : "mod";
  const existing = staffUsers.find((u) => u.username === username);
  if (existing) {
    existing.role = role;
  } else {
    staffUsers.push({ username, role });
  }
  if (inputStaffUsername) inputStaffUsername.value = "";
  await saveSettings({ users: staffUsers });
  renderStaffUsers();
  showToast(`👑 Added @${username} as ${role}`);
};
btnAddStaffUser?.addEventListener("click", addStaff);
inputStaffUsername?.addEventListener("keydown", (e) => { if (e.key === "Enter") addStaff(); });

spRoleTabs?.querySelectorAll(".sp-role-tab").forEach((tab) => {
  tab.addEventListener("click", () => {
    const r = tab.getAttribute("data-role");
    if (!r) return;
    activeRoleTab = r;
    renderRolePermissions();
  });
});

btnSaveRolePermissions?.addEventListener("click", async () => {
  roleSettings[activeRoleTab] = {
    ...(roleSettings[activeRoleTab] || {}),
    allowExplicit: !!permAllowExplicit?.checked,
    canSkip: !!permCanSkip?.checked,
    canRevokeOthers: !!permCanRevokeOthers?.checked,
    canPlayNext: !!permCanPlayNext?.checked,
    canClearQueue: !!permCanClearQueue?.checked,
    bypassOverallLimit: !!permBypassOverallLimit?.checked,
    maxQueueUser: Math.max(1, Math.min(50, parseInt(permMaxQueueUser?.value || "2", 10) || 2))
  };
  await saveSettings({ roleSettings });
  showToast(`💾 Saved ${activeRoleTab} permissions!`);
});
