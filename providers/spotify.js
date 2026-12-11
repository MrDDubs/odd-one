// providers/spotify.js (ESM) - Spotify OAuth, Playback Polling & Song Request Queue
import SpotifyWebApi from "spotify-web-api-node";
import fs from "fs";
import path from "path";
import crypto from "crypto";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const BASE_DATA_DIR = process.env.ALLY_USER_DATA_DIR || path.join(__dirname, "..");
const SPOTIFY_DATA_PATH = path.join(BASE_DATA_DIR, "data", "spotify.json");

export const VALID_WINAMP_SKINS = [
  "winamp",
  "winamp-blue",
  "winamp-purple",
  "winamp-amber",
  "winamp-pink",
  "winamp-red",
  "ipod-dock",
  "ipod-dock-white",
  "ipod-dock-u2",
  "ipod-bar",
  "ipod-bar-white",
  "ipod-bar-u2",
  "wmp-xp",
  "wmp-aero",
  "walkman-blue",
  "walkman-pro",
  "mini-winamp",
  "mini-ipod-silver",
  "mini-ipod-dark",
  "mini-wmp-xp",
  "mini-wmp-aero",
  "mini-walkman"
];

const DEFAULT_SPOTIFY_DATA = {
  enabled: true,
  skin: "winamp",
  accessToken: "",
  refreshToken: "",
  expiresAt: 0,
  userProfile: null,
  rules: {
    cleanFirst: true,
    allowExplicit: false,
    maxQueueOverall: 7,
    maxQueueUser: 2,
    allowSkipRequested: false
  },
  blacklistedUsers: [],
  users: [],
  roleSettings: {
    autoPromoteTikTokMods: true,
    admin: {
      allowExplicit: true,
      canSkip: true,
      canRevokeOthers: true,
      canPlayNext: true,
      canClearQueue: true,
      canBlacklist: true,
      bypassOverallLimit: true,
      maxQueueUser: 10
    },
    mod: {
      allowExplicit: true,
      canSkip: true,
      canRevokeOthers: true,
      canPlayNext: true,
      canClearQueue: false,
      canBlacklist: true,
      bypassOverallLimit: false,
      maxQueueUser: 5
    },
    viewer: {
      allowExplicit: false,
      canSkip: false,
      canRevokeOthers: false,
      canPlayNext: false,
      canClearQueue: false,
      canBlacklist: false,
      bypassOverallLimit: false,
      maxQueueUser: 2
    }
  }
};

let ioRef = null;
let spotifyApi = null;
let spotifyData = cloneDefaults();

// App-managed Internal Queue & Playback State
let internalQueue = [];
const dispatchedUris = new Set();
let refreshInterval = null;
let pollingTimer = null;
let isPollingActive = false;
let consecutive429Count = 0;
let lastPlayedUri = null;
let nowPlayingRequester = null;
let lastKnownTrack = null;
let lastKnownProgressMs = 0;
let lastKnownIsPlaying = false;
const requestedTracksMap = new Map();
let isDispatching = false;
const inFlightRequests = new Set();
const recentlyPlayedUris = new Map(); // uri -> timestamp (expires after 60s)

// OAuth state tokens with 15-minute TTL
const pendingOAuthStates = new Map();

// Revoked tracks buffer to intercept and suppress Spotify playback of revoked tracks
const revokedTracks = [];
const revokedUris = new Set();

function cloneRoleSettings(rawRoles = {}) {
  const def = DEFAULT_SPOTIFY_DATA.roleSettings;
  return {
    autoPromoteTikTokMods: rawRoles?.autoPromoteTikTokMods !== undefined ? Boolean(rawRoles.autoPromoteTikTokMods) : def.autoPromoteTikTokMods,
    admin: { ...def.admin, ...(rawRoles?.admin || {}) },
    mod: { ...def.mod, ...(rawRoles?.mod || {}) },
    viewer: { ...def.viewer, ...(rawRoles?.viewer || {}) }
  };
}

function cloneDefaults() {
  return {
    enabled: DEFAULT_SPOTIFY_DATA.enabled,
    skin: DEFAULT_SPOTIFY_DATA.skin,
    accessToken: "",
    refreshToken: "",
    expiresAt: 0,
    userProfile: null,
    rules: { ...DEFAULT_SPOTIFY_DATA.rules },
    blacklistedUsers: [],
    users: [],
    roleSettings: cloneRoleSettings()
  };
}

function resolveUserPermissions(username, isTikTokMod = false) {
  const clean = String(username || "").replace(/^@/, "").trim().toLowerCase();
  const rs = spotifyData.roleSettings || DEFAULT_SPOTIFY_DATA.roleSettings;
  if (clean === "host") {
    return { role: "admin", ...rs.admin };
  }
  const staffEntry = (spotifyData.users || []).find(
    (u) => String(u.username || "").replace(/^@/, "").trim().toLowerCase() === clean
  );
  if (staffEntry) {
    const r = staffEntry.role === "admin" ? "admin" : "mod";
    return { role: r, ...(rs[r] || rs.mod) };
  }
  if (isTikTokMod && rs.autoPromoteTikTokMods !== false) {
    return { role: "mod", ...rs.mod };
  }
  return { role: "viewer", ...rs.viewer };
}

function getClientCredentials() {
  const clientId = String(process.env.SPOTIFY_CLIENT_ID || "").trim();
  const clientSecret = String(process.env.SPOTIFY_CLIENT_SECRET || "").trim();
  return { clientId, clientSecret };
}

export function isSpotifyConfigured() {
  const { clientId, clientSecret } = getClientCredentials();
  return Boolean(clientId && clientSecret);
}

export function getRedirectUri(req) {
  const envUri = String(process.env.SPOTIFY_REDIRECT_URI || "").trim();
  if (envUri) return envUri;
  if (!req) return "http://127.0.0.1:4000/api/spotify/callback";
  const forwardedProto = req.headers?.["x-forwarded-proto"];
  const proto = (typeof forwardedProto === "string" && forwardedProto.split(",")[0].trim()) || req.protocol || "http";
  let host = req.get("host") || "127.0.0.1:4000";
  if (/^localhost(:|$)/i.test(host)) {
    host = host.replace(/^localhost/i, "127.0.0.1");
  }
  return `${proto}://${host}/api/spotify/callback`;
}

function createSpotifyApiInstance(redirectUri) {
  const { clientId, clientSecret } = getClientCredentials();
  return new SpotifyWebApi({
    clientId: clientId || undefined,
    clientSecret: clientSecret || undefined,
    redirectUri: redirectUri || undefined
  });
}

function loadSpotifyData() {
  try {
    if (fs.existsSync(SPOTIFY_DATA_PATH)) {
      const raw = JSON.parse(fs.readFileSync(SPOTIFY_DATA_PATH, "utf8"));
      const skin = VALID_WINAMP_SKINS.includes(raw?.skin) ? raw.skin : "winamp";
      return {
        enabled: raw?.enabled !== undefined ? Boolean(raw.enabled) : true,
        skin,
        accessToken: String(raw?.accessToken || ""),
        refreshToken: String(raw?.refreshToken || ""),
        expiresAt: Number(raw?.expiresAt) || 0,
        userProfile: raw?.userProfile || null,
        rules: {
          ...DEFAULT_SPOTIFY_DATA.rules,
          ...(raw?.rules || {})
        },
        blacklistedUsers: Array.isArray(raw?.blacklistedUsers) ? raw.blacklistedUsers : [],
        users: Array.isArray(raw?.users) ? raw.users : [],
        roleSettings: cloneRoleSettings(raw?.roleSettings)
      };
    }
  } catch (err) {
    console.error("[Spotify] Error reading data/spotify.json:", err.message);
  }
  return cloneDefaults();
}

function saveSpotifyData() {
  try {
    const dir = path.dirname(SPOTIFY_DATA_PATH);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(SPOTIFY_DATA_PATH, JSON.stringify(spotifyData, null, 2), "utf8");
    return true;
  } catch (err) {
    console.error("[Spotify] Error saving data/spotify.json:", err.message);
    return false;
  }
}

function emitToAll(event, payload) {
  if (!ioRef) return;
  ioRef.emit(event, payload);
  ioRef.of("/admin").emit(event, payload);
}

function broadcastStatus() {
  emitToAll("spotifyStatus", getSpotifyStatus());
}

function broadcastSync(currentTrack, progress_ms, is_playing) {
  lastKnownTrack = currentTrack || null;
  lastKnownProgressMs = progress_ms || 0;
  lastKnownIsPlaying = Boolean(is_playing);

  emitToAll("spotify_sync", {
    currentTrack: lastKnownTrack,
    progress_ms: lastKnownProgressMs,
    is_playing: lastKnownIsPlaying,
    queue: internalQueue,
    skin: spotifyData.skin
  });
}

function emitNotification(text) {
  if (!text) return;
  emitToAll("spotify_notification", { text });
}

// =========================================================================
// Track Matching, Normalization, Karaoke Filtering & Revocation Helpers
// =========================================================================

function markTrackRevoked(track) {
  if (!track) return;
  const uri = track.uri;
  const id = track.id || (uri ? uri.split(":").pop() : null);
  if (uri) revokedUris.add(uri);

  const now = Date.now();
  for (let i = revokedTracks.length - 1; i >= 0; i--) {
    if (now - revokedTracks[i].revokedAt > 15 * 60 * 1000) {
      if (revokedTracks[i].uri) revokedUris.delete(revokedTracks[i].uri);
      revokedTracks.splice(i, 1);
    }
  }

  revokedTracks.push({
    uri,
    id,
    name: track.name,
    artist: track.artist || (track.artists && track.artists[0]?.name) || "",
    revokedAt: now
  });
}

function unmarkTrackRevoked(track) {
  if (!track) return;
  if (track.uri) revokedUris.delete(track.uri);
  for (let i = revokedTracks.length - 1; i >= 0; i--) {
    if (isTrackMatch(revokedTracks[i], track)) {
      if (revokedTracks[i].uri) revokedUris.delete(revokedTracks[i].uri);
      revokedTracks.splice(i, 1);
    }
  }
}

function isRevokedTrack(track) {
  if (!track) return false;
  if (track.uri && revokedUris.has(track.uri)) return true;
  return revokedTracks.some((r) => isTrackMatch(r, track));
}

function isTrackMatch(itemA, itemB) {
  if (!itemA || !itemB) return false;
  const uriA = itemA.uri;
  const uriB = itemB.uri;
  if (uriA && uriB && uriA === uriB) return true;
  if (itemB.linked_from?.uri && uriA === itemB.linked_from.uri) return true;
  if (itemA.linked_from?.uri && uriB === itemA.linked_from.uri) return true;

  const idA = itemA.id || (uriA ? uriA.split(":").pop() : null);
  const idB = itemB.id || (uriB ? uriB.split(":").pop() : null);
  if (idA && idB && idA === idB) return true;
  if (itemB.linked_from?.id && idA && idA === itemB.linked_from.id) return true;
  if (itemA.linked_from?.id && idB && idB === itemA.linked_from.id) return true;

  const nameA = (itemA.name || "").toLowerCase().trim();
  const nameB = (itemB.name || "").toLowerCase().trim();
  if (nameA && nameB && nameA === nameB) {
    const artistA = (itemA.artist || itemA.artists?.[0]?.name || "").toLowerCase().trim();
    const artistB = (itemB.artist || itemB.artists?.[0]?.name || "").toLowerCase().trim();
    if (!artistA || !artistB || artistA.includes(artistB) || artistB.includes(artistA)) {
      return true;
    }
  }
  return false;
}

function normalizeTrackTitle(title) {
  if (!title) return "";
  return title
    .toLowerCase()
    .replace(/\((clean|explicit|radio edit|album version|single version|remastered|bonus track|from [^)]+)\)/gi, "")
    .replace(/\[(clean|explicit|radio edit|album version|single version|remastered|bonus track|from [^\]]+)\]/gi, "")
    .replace(/\s*-\s*(clean|explicit|radio edit|album version|single version|remastered).*/gi, "")
    .replace(/[^\w\s]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function isKaraokeOrTribute(track, userQuery = "") {
  if (!track) return false;
  const queryLower = (userQuery || "").toLowerCase();
  if (queryLower.includes("karaoke") || queryLower.includes("instrumental") || queryLower.includes("backing track")) {
    return false;
  }

  const title = (track.name || "").toLowerCase();
  const artist = (track.artists?.map((a) => a.name).join(" ") || track.artist || "").toLowerCase();
  const album = (track.album?.name || "").toLowerCase();

  const karaokePatterns = [
    /\bkaraoke\b/i,
    /\binstrumental\b/i,
    /\bbacking track\b/i,
    /\bsing[- ]?along\b/i,
    /\bplay[- ]?along\b/i,
    /\bminus one\b/i,
    /\btribute\b/i,
    /\bin the style of\b/i,
    /\boriginal backing\b/i,
    /\bbacking vocals\b/i,
    /\bcover band\b/i
  ];

  const knownKaraokeArtists = [
    "karaoke", "ameritz", "sing2piano", "sing2guitar", "sunfly",
    "prosound", "midifine", "zoom karaoke", "hit-crew", "tribute band",
    "karaoke all-stars", "the karaoke channel", "party hits"
  ];

  if (karaokePatterns.some((p) => p.test(title) || p.test(album))) return true;
  if (knownKaraokeArtists.some((k) => artist.includes(k))) return true;
  return false;
}

function isSamePrimaryArtist(trackA, trackB) {
  if (!trackA || !trackB) return false;
  const artistA = (trackA.artists?.[0]?.name || trackA.artist || "").toLowerCase().trim();
  const artistB = (trackB.artists?.[0]?.name || trackB.artist || "").toLowerCase().trim();
  return Boolean(artistA && artistB && (artistA === artistB || artistA.includes(artistB) || artistB.includes(artistA)));
}

// =========================================================================
// OAuth & Token Lifecycle
// =========================================================================

export function getLoginUrl(req) {
  const redirectUri = getRedirectUri(req);
  const api = createSpotifyApiInstance(redirectUri);

  // Prune expired OAuth state tokens
  const now = Date.now();
  for (const [key, createdAt] of pendingOAuthStates.entries()) {
    if (now - createdAt > 15 * 60 * 1000) {
      pendingOAuthStates.delete(key);
    }
  }

  const state = crypto.randomBytes(16).toString("hex");
  pendingOAuthStates.set(state, now);

  const scopes = [
    "user-read-playback-state",
    "user-modify-playback-state",
    "user-read-currently-playing",
    "user-read-private"
  ];

  // showDialog = true guarantees any friend/user sees the Spotify login/switch account prompt
  return api.createAuthorizeURL(scopes, state, true);
}

export async function handleCallback(code, state, req) {
  if (!isSpotifyConfigured()) {
    return { success: false, error: "Spotify client credentials are not configured on the server." };
  }
  if (!state || !pendingOAuthStates.has(state)) {
    return { success: false, error: "Invalid or expired OAuth state. Please try logging in again." };
  }
  pendingOAuthStates.delete(state);

  const redirectUri = getRedirectUri(req);
  const api = createSpotifyApiInstance(redirectUri);

  try {
    const grant = await api.authorizationCodeGrant(code);
    const accessToken = grant.body["access_token"];
    const refreshToken = grant.body["refresh_token"];
    const expiresIn = Number(grant.body["expires_in"]) || 3600;

    api.setAccessToken(accessToken);
    if (refreshToken) api.setRefreshToken(refreshToken);

    let userProfile = null;
    try {
      const me = await api.getMe();
      const body = me?.body;
      if (body) {
        userProfile = {
          id: body.id || "",
          displayName: body.display_name || body.id || "Spotify User",
          avatar: body.images?.[0]?.url || ""
        };
      }
    } catch (meErr) {
      console.warn("[Spotify] Could not fetch user profile via getMe():", meErr.message);
    }

    spotifyApi = api;
    spotifyData.accessToken = accessToken;
    if (refreshToken) spotifyData.refreshToken = refreshToken;
    spotifyData.expiresAt = Date.now() + expiresIn * 1000;
    spotifyData.userProfile = userProfile;
    saveSpotifyData();

    scheduleTokenRefresh();
    startSpotifyPolling();

    const pb = await getCurrentPlayback().catch(() => null);
    broadcastSync(pb, pb?.progress_ms || 0, pb?.is_playing || false);
    broadcastStatus();

    console.log(`[Spotify] Authenticated as ${userProfile?.displayName || "Spotify User"}`);
    return { success: true, userProfile };
  } catch (error) {
    console.error("[Spotify] Error in OAuth callback:", error?.message || error);
    return { success: false, error: error?.message || "Authorization failed" };
  }
}

export function disconnectSpotify() {
  if (refreshInterval) {
    clearInterval(refreshInterval);
    refreshInterval = null;
  }
  stopSpotifyPolling();

  spotifyApi = null;
  spotifyData.accessToken = "";
  spotifyData.refreshToken = "";
  spotifyData.expiresAt = 0;
  spotifyData.userProfile = null;
  saveSpotifyData();

  internalQueue = [];
  dispatchedUris.clear();
  requestedTracksMap.clear();
  lastPlayedUri = null;
  nowPlayingRequester = null;

  broadcastSync(null, 0, false);
  broadcastStatus();
  console.log("[Spotify] Disconnected user account.");
}

async function refreshTokens() {
  if (!spotifyApi || !spotifyData.refreshToken) return false;
  try {
    const data = await spotifyApi.refreshAccessToken();
    const newAccess = data.body["access_token"];
    const newRefresh = data.body["refresh_token"];
    const expiresIn = Number(data.body["expires_in"]) || 3600;

    spotifyApi.setAccessToken(newAccess);
    if (newRefresh) spotifyApi.setRefreshToken(newRefresh);

    spotifyData.accessToken = newAccess;
    if (newRefresh) spotifyData.refreshToken = newRefresh;
    spotifyData.expiresAt = Date.now() + expiresIn * 1000;
    saveSpotifyData();
    return true;
  } catch (err) {
    console.error("[Spotify] Token refresh failed:", err?.message || err);
    return false;
  }
}

function scheduleTokenRefresh() {
  if (refreshInterval) clearInterval(refreshInterval);
  refreshInterval = setInterval(async () => {
    const ok = await refreshTokens();
    if (ok) console.log("[Spotify] Token refreshed successfully");
  }, 50 * 60 * 1000);
}

export async function initSpotify(ioInstance) {
  if (ioInstance) ioRef = ioInstance;
  spotifyData = loadSpotifyData();

  if (!isSpotifyConfigured()) {
    stopSpotifyPolling();
    console.log("[Spotify] Not configured (missing SPOTIFY_CLIENT_ID / SPOTIFY_CLIENT_SECRET in .env).");
    return;
  }

  if (spotifyData.enabled === false) {
    stopSpotifyPolling();
    return;
  }

  if (spotifyData.refreshToken || spotifyData.accessToken) {
    const api = createSpotifyApiInstance(getRedirectUri(null));
    if (spotifyData.accessToken) api.setAccessToken(spotifyData.accessToken);
    if (spotifyData.refreshToken) api.setRefreshToken(spotifyData.refreshToken);
    spotifyApi = api;

    if (spotifyData.refreshToken) {
      const ok = await refreshTokens();
      if (ok) {
        if (!spotifyData.userProfile) {
          try {
            const me = await spotifyApi.getMe();
            if (me?.body) {
              spotifyData.userProfile = {
                id: me.body.id || "",
                displayName: me.body.display_name || me.body.id || "Spotify User",
                avatar: me.body.images?.[0]?.url || ""
              };
              saveSpotifyData();
            }
          } catch {}
        }
        console.log(`[Spotify] Re-initialized and refreshed tokens (${spotifyData.userProfile?.displayName || "connected"})`);
      }
    }

    scheduleTokenRefresh();
    startSpotifyPolling();
    broadcastStatus();
  }
}

// =========================================================================
// Playback Polling & Auto-Dispatch
// =========================================================================

function stopSpotifyPolling() {
  isPollingActive = false;
  if (pollingTimer) {
    clearTimeout(pollingTimer);
    pollingTimer = null;
  }
}

function scheduleNextPoll(delayMs) {
  if (!isPollingActive) return;
  if (pollingTimer) clearTimeout(pollingTimer);
  pollingTimer = setTimeout(runSpotifyPoll, delayMs);
}

async function runSpotifyPoll() {
  if (!isPollingActive) return;
  if (!spotifyApi || !spotifyApi.getAccessToken()) {
    scheduleNextPoll(15000);
    return;
  }

  // On 24/7 hosted servers, skip Spotify API calls when no overlay/dashboard clients
  // are connected and no chat-requested songs are waiting in the queue.
  const connectedClients = ioRef?.engine?.clientsCount ?? 1;
  if (connectedClients === 0 && internalQueue.length === 0) {
    scheduleNextPoll(30000);
    return;
  }

  let nextPollDelay = 10000;

  try {
    const playbackRes = await spotifyApi.getMyCurrentPlaybackState();
    consecutive429Count = 0;

    if (playbackRes?.body?.repeat_state && playbackRes.body.repeat_state !== "off") {
      try {
        await spotifyApi.setRepeat({ state: "off" });
      } catch {}
    }

    if (!playbackRes || !playbackRes.body || !playbackRes.body.item) {
      if (internalQueue.length > 0) {
        const topItem = internalQueue[0];
        if (!dispatchedUris.has(topItem.uri)) {
          console.log(`[Spotify] Auto-starting playback for queued item: "${topItem.name}"`);
          dispatchedUris.add(topItem.uri);
          try {
            await spotifyApi.play({ uris: [topItem.uri] });
            lastPlayedUri = topItem.uri;
            recentlyPlayedUris.set(topItem.uri, Date.now());
            nowPlayingRequester = {
              requestedBy: topItem.requestedBy,
              requesterAvatar: topItem.requesterAvatar
            };
            internalQueue.shift();
          } catch (err) {
            dispatchedUris.delete(topItem.uri);
            console.error("[Spotify] Error auto-starting playback:", err.message);
          }
        }
        nextPollDelay = 8000;
      } else {
        nextPollDelay = 20000;
      }

      broadcastSync(null, 0, false);
      scheduleNextPoll(nextPollDelay);
      return;
    }

    const currentTrack = playbackRes.body.item;
    const progress_ms = playbackRes.body.progress_ms || 0;
    const is_playing = Boolean(playbackRes.body.is_playing);

    if (isRevokedTrack(currentTrack)) {
      console.log(`[Spotify] Intercepted playback of revoked track: "${currentTrack.name}". Skipping...`);
      unmarkTrackRevoked(currentTrack);
      requestedTracksMap.delete(currentTrack.uri);
      nowPlayingRequester = null;

      if (internalQueue.length > 0) {
        const nextItem = internalQueue.shift();
        dispatchedUris.delete(nextItem.uri);
        requestedTracksMap.delete(nextItem.uri);
        lastPlayedUri = nextItem.uri;
        recentlyPlayedUris.set(nextItem.uri, Date.now());
        nowPlayingRequester = {
          requestedBy: nextItem.requestedBy,
          requesterAvatar: nextItem.requesterAvatar
        };
        try {
          await spotifyApi.play({ uris: [nextItem.uri] });
        } catch (err) {
          console.error("[Spotify] Error auto-playing next track after revoked:", err.message);
        }
      } else {
        try {
          await spotifyApi.skipToNext();
        } catch (err) {
          console.error("[Spotify] Error skipping revoked track:", err.message);
        }
      }
      scheduleNextPoll(4000);
      return;
    }

    if (currentTrack.uri !== lastPlayedUri) {
      lastPlayedUri = currentTrack.uri;
      recentlyPlayedUris.set(currentTrack.uri, Date.now());

      const matchIdx = internalQueue.findIndex((q) => isTrackMatch(q, currentTrack));
      if (matchIdx !== -1) {
        const matchedItem = internalQueue[matchIdx];
        nowPlayingRequester = {
          requestedBy: matchedItem.requestedBy,
          requesterAvatar: matchedItem.requesterAvatar
        };
        const removedItems = internalQueue.splice(0, matchIdx + 1);
        removedItems.forEach((item) => {
          dispatchedUris.delete(item.uri);
          requestedTracksMap.delete(item.uri);
        });
      } else if (requestedTracksMap.has(currentTrack.uri)) {
        const reqItem = requestedTracksMap.get(currentTrack.uri);
        nowPlayingRequester = {
          requestedBy: reqItem.requestedBy,
          requesterAvatar: reqItem.requesterAvatar
        };
        requestedTracksMap.delete(currentTrack.uri);
      } else {
        nowPlayingRequester = null;
      }
    }

    await checkAndDispatchNext(currentTrack, progress_ms, is_playing);

    const currentTrackData = {
      name: currentTrack.name,
      artist: currentTrack.artists.map((a) => a.name).join(", "),
      image: currentTrack.album?.images?.[0]?.url || null,
      duration_ms: currentTrack.duration_ms,
      uri: currentTrack.uri,
      explicit: Boolean(currentTrack.explicit),
      requestedBy: nowPlayingRequester ? nowPlayingRequester.requestedBy : null,
      requesterAvatar: nowPlayingRequester ? nowPlayingRequester.requesterAvatar : null
    };

    broadcastSync(currentTrackData, progress_ms, is_playing);

    // Adaptive polling to stay within Spotify Personal Tier (Dev Mode) quota:
    // - Paused: 20s
    // - Near track end (<18s left) with queued items: 4s
    // - Normal active playback: 10s
    const remainingMs = (currentTrack.duration_ms || 0) - progress_ms;
    if (!is_playing) {
      nextPollDelay = 20000;
    } else if (internalQueue.length > 0 && remainingMs > 0 && remainingMs <= 18000) {
      nextPollDelay = 4000;
    } else {
      nextPollDelay = 10000;
    }
  } catch (e) {
    const statusCode = e?.statusCode || e?.response?.statusCode;
    const reason = e?.body?.error?.reason || "";

    if (statusCode === 429) {
      consecutive429Count += 1;
      const retryAfterSec = parseInt(
        e?.headers?.["retry-after"] || e?.response?.headers?.["retry-after"] || "0",
        10
      );
      const retryAfterMs = Number.isFinite(retryAfterSec) && retryAfterSec > 0 ? retryAfterSec * 1000 : 0;

      if (reason === "QUOTA_EXCEEDED" || (e?.message && e.message.includes("QUOTA_EXCEEDED"))) {
        const quotaBackoff = Math.min(5 * 60 * 1000 * Math.pow(2, consecutive429Count - 1), 30 * 60 * 1000);
        nextPollDelay = Math.max(retryAfterMs, quotaBackoff);
        console.warn(`[Spotify] Quota exceeded (429 QUOTA_EXCEEDED). Pausing polling for ${Math.round(nextPollDelay / 1000)}s.`);
      } else {
        const rateBackoff = Math.min(30 * 1000 * Math.pow(2, consecutive429Count - 1), 2 * 60 * 1000);
        nextPollDelay = Math.max(retryAfterMs, rateBackoff);
        console.warn(`[Spotify] Rate limited (429). Backing off polling for ${Math.round(nextPollDelay / 1000)}s.`);
      }
    } else if (statusCode === 401) {
      console.log("[Spotify] 401 detected — attempting token refresh...");
      await refreshTokens();
      nextPollDelay = 15000;
    } else {
      console.error("[Spotify] Polling error:", e?.message || e);
      nextPollDelay = 15000;
    }
  }

  scheduleNextPoll(nextPollDelay);
}

function startSpotifyPolling() {
  stopSpotifyPolling();
  isPollingActive = true;
  consecutive429Count = 0;
  runSpotifyPoll();
}

async function checkAndDispatchNext(currentTrack, progress_ms, is_playing) {
  if (isDispatching || internalQueue.length === 0 || !is_playing || !spotifyApi) return;

  if (currentTrack) {
    const curIdx = internalQueue.findIndex((item) => isTrackMatch(item, currentTrack));
    if (curIdx !== -1) {
      const matched = internalQueue[curIdx];
      if (!nowPlayingRequester) {
        nowPlayingRequester = {
          requestedBy: matched.requestedBy,
          requesterAvatar: matched.requesterAvatar
        };
      }
      const removed = internalQueue.splice(0, curIdx + 1);
      removed.forEach((r) => {
        dispatchedUris.delete(r.uri);
        requestedTracksMap.delete(r.uri);
      });
    }
  }

  if (internalQueue.length === 0 || dispatchedUris.size > 0) return;

  const nextItem = internalQueue.find((item) => {
    if (dispatchedUris.has(item.uri)) return false;
    if (currentTrack && isTrackMatch(item, currentTrack)) return false;
    return true;
  });
  if (!nextItem) return;

  const remainingMs = currentTrack ? currentTrack.duration_ms - progress_ms : 0;
  const isNearEnd = currentTrack && currentTrack.duration_ms > 0 && remainingMs <= 15000;
  if (!isNearEnd) return;

  isDispatching = true;
  try {
    console.log(`[Spotify] Dispatched upcoming track: "${nextItem.name}" by ${nextItem.artist} (@${nextItem.requestedBy})`);
    dispatchedUris.add(nextItem.uri);
    await spotifyApi.addToQueue(nextItem.uri);
  } catch (e) {
    console.error("[Spotify] Error dispatching track to Spotify queue:", e?.message || e);
    dispatchedUris.delete(nextItem.uri);
  } finally {
    isDispatching = false;
  }
}

// =========================================================================
// Queue & Playback Operations
// =========================================================================

export async function getCurrentPlayback() {
  if (!spotifyApi || !spotifyApi.getAccessToken()) return null;
  try {
    const data = await spotifyApi.getMyCurrentPlaybackState();
    if (data.body && data.body.item) {
      const track = data.body.item;
      return {
        name: track.name,
        artist: track.artists.map((a) => a.name).join(", "),
        album: track.album?.name || "",
        image: track.album?.images?.[0]?.url || null,
        progress_ms: data.body.progress_ms || 0,
        duration_ms: track.duration_ms,
        is_playing: Boolean(data.body.is_playing),
        uri: track.uri,
        explicit: Boolean(track.explicit),
        requestedBy: nowPlayingRequester ? nowPlayingRequester.requestedBy : null,
        requesterAvatar: nowPlayingRequester ? nowPlayingRequester.requesterAvatar : null,
        queue: internalQueue
      };
    }
    return null;
  } catch (error) {
    console.error("[Spotify] Error getting playback:", error?.message || error);
    return null;
  }
}

export function getInternalQueue() {
  return internalQueue;
}

export async function searchAndQueueTrack(query, requestedBy = "Viewer", requesterAvatar = null, options = {}) {
  if (!spotifyApi || !spotifyApi.getAccessToken()) {
    return { success: false, message: "Spotify is not connected." };
  }

  const cleanQuery = String(query || "").trim().toLowerCase();
  if (!cleanQuery) return { success: false, message: "Please provide a song name." };

  const queryKey = `${String(requestedBy || "").toLowerCase()}:${cleanQuery}`;
  if (inFlightRequests.has(queryKey)) {
    return { success: false, code: "songAlreadyInQueue", message: "Song request already processing." };
  }
  inFlightRequests.add(queryKey);

  try {
    const cleanUser = String(requestedBy || "Viewer").replace(/^@/, "").trim();
    const isModFlag = Boolean(options.isMod);
    const perms = resolveUserPermissions(cleanUser, isModFlag);
    const rules = spotifyData.rules || DEFAULT_SPOTIFY_DATA.rules;

    if (spotifyData.blacklistedUsers.includes(cleanUser.toLowerCase())) {
      return { success: false, code: "userBlacklisted", message: `@${cleanUser} is blocked from requesting songs.` };
    }

    const isPrivileged = perms.role === "admin" || perms.role === "mod";
    const maxUser = Number(perms.maxQueueUser ?? rules.maxQueueUser) || 2;
    const maxOverall = Number(rules.maxQueueOverall) || 7;
    const allowExplicit = Boolean(perms.allowExplicit) || Boolean(rules.allowExplicit);
    const cleanFirst = rules.cleanFirst !== false;
    const isPlayNext = Boolean(options.isPlayNext) && (Boolean(perms.canPlayNext) || isPrivileged);

    if (perms.role !== "admin" && maxUser > 0) {
      const userCount = internalQueue.filter(
        (q) => String(q.requestedBy || "").toLowerCase() === cleanUser.toLowerCase()
      ).length;
      if (userCount >= maxUser) {
        return {
          success: false,
          code: "queueFullUser",
          message: `@${cleanUser} already has ${userCount} song(s) in queue (limit ${maxUser}).`
        };
      }
    }

    if (!perms.bypassOverallLimit && internalQueue.length >= maxOverall) {
      return {
        success: false,
        code: "queueFullOverall",
        message: `Playlist is full (${maxOverall} tracks).`
      };
    }

    const searchResult = await spotifyApi.searchTracks(query, { limit: 10 });
    const rawTracks = searchResult.body?.tracks?.items || [];
    if (rawTracks.length === 0) {
      return { success: false, code: "songNotFound", message: `@${cleanUser} Song not found.` };
    }

    let validTracks = rawTracks.filter((t) => !isKaraokeOrTribute(t, query));
    if (validTracks.length === 0) validTracks = rawTracks;

    const topTrack = validTracks[0];
    let chosenTrack = topTrack;

    if (cleanFirst && topTrack.explicit) {
      const topNormTitle = normalizeTrackTitle(topTrack.name);
      let cleanCandidate = validTracks.find(
        (t) =>
          !t.explicit &&
          isSamePrimaryArtist(t, topTrack) &&
          (normalizeTrackTitle(t.name) === topNormTitle || isTrackMatch(t, topTrack))
      );

      if (!cleanCandidate) {
        try {
          const primaryArtist = topTrack.artists?.[0]?.name || "";
          const targetedRes = await spotifyApi.searchTracks(`${topTrack.name} ${primaryArtist} clean`, { limit: 10 });
          const targetedTracks = (targetedRes.body?.tracks?.items || []).filter((t) => !isKaraokeOrTribute(t, query));
          cleanCandidate = targetedTracks.find(
            (t) =>
              !t.explicit &&
              isSamePrimaryArtist(t, topTrack) &&
              (normalizeTrackTitle(t.name) === topNormTitle || isTrackMatch(t, topTrack))
          );
        } catch {}
      }

      if (cleanCandidate) {
        chosenTrack = cleanCandidate;
      }
    }

    if (!allowExplicit && chosenTrack.explicit) {
      return {
        success: false,
        code: "songExplicit",
        message: `@${cleanUser} explicit songs are not allowed.`
      };
    }

    const track = chosenTrack;
    const now = Date.now();
    const wasRecentlyPlayed = recentlyPlayedUris.has(track.uri) && now - recentlyPlayedUris.get(track.uri) < 60000;
    const pbCurrent = await getCurrentPlayback().catch(() => null);
    const isCurrentlyPlaying = lastPlayedUri === track.uri || (pbCurrent && isTrackMatch(track, pbCurrent));
    const isAlreadyQueued =
      internalQueue.some((q) => isTrackMatch(q, track)) ||
      dispatchedUris.has(track.uri) ||
      isCurrentlyPlaying ||
      wasRecentlyPlayed;

    if (isAlreadyQueued) {
      return {
        success: false,
        code: "songAlreadyInQueue",
        message: `@${cleanUser} "${track.name}" is already in the queue or playing.`
      };
    }

    unmarkTrackRevoked(track);

    const queueItem = {
      id: `${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      uri: track.uri,
      name: track.name,
      artist: track.artists.map((a) => a.name).join(", "),
      image: track.album?.images?.[0]?.url || null,
      duration_ms: track.duration_ms,
      requestedBy: cleanUser,
      requesterAvatar: requesterAvatar || null,
      requestedAt: Date.now(),
      isPlayNext
    };

    if (isPlayNext) {
      let insertIdx = 0;
      while (insertIdx < internalQueue.length && dispatchedUris.has(internalQueue[insertIdx].uri)) {
        insertIdx++;
      }
      internalQueue.splice(insertIdx, 0, queueItem);
    } else {
      internalQueue.push(queueItem);
    }

    requestedTracksMap.set(queueItem.uri, queueItem);
    console.log(`[Spotify Queue] Added "${queueItem.name}" by ${queueItem.artist} (@${queueItem.requestedBy})`);

    try {
      const pb = await spotifyApi.getMyCurrentPlaybackState();
      const currentItem = pb?.body?.item;
      const isPlaying = pb?.body?.is_playing || false;
      await spotifyApi.setRepeat({ state: "off" }).catch(() => {});

      if (!pb || !pb.body || !currentItem) {
        const topItem = internalQueue[0];
        if (topItem) {
          dispatchedUris.add(topItem.uri);
          await spotifyApi.play({ uris: [topItem.uri] });
          lastPlayedUri = topItem.uri;
          recentlyPlayedUris.set(topItem.uri, Date.now());
          nowPlayingRequester = {
            requestedBy: topItem.requestedBy,
            requesterAvatar: topItem.requesterAvatar
          };
          internalQueue.shift();
        }
      } else if (isPlaying) {
        await checkAndDispatchNext(currentItem, pb.body.progress_ms, isPlaying);
      }
    } catch (e) {
      console.error("[Spotify] Error triggering playback on queue:", e?.message || e);
    }

    const pbNow = await getCurrentPlayback().catch(() => null);
    broadcastSync(pbNow, pbNow?.progress_ms || 0, pbNow?.is_playing || false);
    broadcastStatus();

    return {
      success: true,
      code: isPlayNext ? "playNextAdded" : "songAdded",
      track: queueItem
    };
  } catch (error) {
    console.error("[Spotify] Error searching/queuing track:", error?.message || error);
    return { success: false, message: "Error communicating with Spotify API." };
  } finally {
    setTimeout(() => inFlightRequests.delete(queryKey), 3000);
  }
}

export async function removeFromQueue(targetIdentifier, requestingUser = null, isMod = false) {
  if (internalQueue.length === 0) {
    return { success: false, message: "Queue is empty." };
  }

  const cleanReqUser = String(requestingUser || "").replace(/^@/, "").toLowerCase();
  let idx = -1;

  if (!targetIdentifier) {
    for (let i = internalQueue.length - 1; i >= 0; i--) {
      const itemReq = String(internalQueue[i].requestedBy || "").replace(/^@/, "").toLowerCase();
      if (itemReq === cleanReqUser) {
        idx = i;
        break;
      }
    }
  } else {
    const cleanTarget = String(targetIdentifier).replace(/^@/, "").trim().toLowerCase();
    const num = parseInt(cleanTarget, 10);
    if (!isNaN(num) && num >= 1 && num <= internalQueue.length) {
      const itemAtNum = internalQueue[num - 1];
      const itemReq = String(itemAtNum.requestedBy || "").replace(/^@/, "").toLowerCase();
      if (isMod || itemReq === cleanReqUser) {
        idx = num - 1;
      } else {
        return { success: false, message: "You can only revoke your own requests." };
      }
    }

    if (idx === -1) {
      const targetIndex = internalQueue.findIndex((q) => q.id === targetIdentifier || q.uri === targetIdentifier);
      if (targetIndex !== -1) {
        const itemReq = String(internalQueue[targetIndex].requestedBy || "").replace(/^@/, "").toLowerCase();
        if (isMod || itemReq === cleanReqUser) {
          idx = targetIndex;
        } else {
          return { success: false, message: "You can only revoke your own requests." };
        }
      }
    }
  }

  if (idx !== -1) {
    const removed = internalQueue.splice(idx, 1)[0];
    dispatchedUris.delete(removed.uri);
    requestedTracksMap.delete(removed.uri);
    markTrackRevoked(removed);

    const pb = await getCurrentPlayback().catch(() => null);
    broadcastSync(pb, pb?.progress_ms || 0, pb?.is_playing || false);
    broadcastStatus();
    return { success: true, removed };
  }

  return { success: false, message: "No matching song found in queue." };
}

export async function clearQueue() {
  const count = internalQueue.length;
  internalQueue.forEach((item) => {
    dispatchedUris.delete(item.uri);
    requestedTracksMap.delete(item.uri);
    markTrackRevoked(item);
  });
  internalQueue = [];
  dispatchedUris.clear();

  const pb = await getCurrentPlayback().catch(() => null);
  broadcastSync(pb, pb?.progress_ms || 0, pb?.is_playing || false);
  broadcastStatus();
  return { success: true, count };
}

export async function skipTrack(user, isMod = false) {
  if (!spotifyApi || !spotifyApi.getAccessToken()) {
    return { success: false, message: "Spotify is not connected." };
  }

  const allowSkipRequested = Boolean(spotifyData.rules?.allowSkipRequested);
  if (!isMod && !allowSkipRequested) {
    return { success: false, message: "Only the host can skip songs right now." };
  }

  try {
    if (internalQueue.length > 0) {
      const nextItem = internalQueue[0];
      if (!dispatchedUris.has(nextItem.uri)) {
        dispatchedUris.add(nextItem.uri);
        await spotifyApi.play({ uris: [nextItem.uri] });
        lastPlayedUri = nextItem.uri;
        recentlyPlayedUris.set(nextItem.uri, Date.now());
        nowPlayingRequester = {
          requestedBy: nextItem.requestedBy,
          requesterAvatar: nextItem.requesterAvatar
        };
        internalQueue.shift();
        setTimeout(async () => {
          const pb = await getCurrentPlayback().catch(() => null);
          broadcastSync(pb, pb?.progress_ms || 0, pb?.is_playing || false);
          broadcastStatus();
        }, 800);
        return { success: true };
      }
    }

    await spotifyApi.skipToNext();
    setTimeout(async () => {
      const pb = await getCurrentPlayback().catch(() => null);
      broadcastSync(pb, pb?.progress_ms || 0, pb?.is_playing || false);
      broadcastStatus();
    }, 800);
    return { success: true };
  } catch (error) {
    console.error("[Spotify] Error skipping track:", error?.message || error);
    return { success: false, message: error?.message || "Failed to skip track." };
  }
}

// =========================================================================
// Settings, Themes & Status
// =========================================================================

export function setSpotifySkin(skinName) {
  const cleanSkin = String(skinName || "").toLowerCase().trim();
  if (!VALID_WINAMP_SKINS.includes(cleanSkin)) {
    return { ok: false, error: "Invalid Winamp skin" };
  }
  spotifyData.skin = cleanSkin;
  saveSpotifyData();
  emitToAll("spotify_theme_update", { skin: cleanSkin });
  broadcastStatus();
  return { ok: true, skin: cleanSkin };
}

export function updateSpotifySettings(partial = {}) {
  if (typeof partial.enabled === "boolean") {
    spotifyData.enabled = partial.enabled;
  }
  if (partial.skin && VALID_WINAMP_SKINS.includes(String(partial.skin).toLowerCase().trim())) {
    spotifyData.skin = String(partial.skin).toLowerCase().trim();
    emitToAll("spotify_theme_update", { skin: spotifyData.skin });
  }
  if (partial.rules && typeof partial.rules === "object") {
    const r = partial.rules;
    if (typeof r.cleanFirst === "boolean") spotifyData.rules.cleanFirst = r.cleanFirst;
    if (typeof r.allowExplicit === "boolean") spotifyData.rules.allowExplicit = r.allowExplicit;
    if (typeof r.allowSkipRequested === "boolean") spotifyData.rules.allowSkipRequested = r.allowSkipRequested;
    if (r.maxQueueOverall !== undefined) {
      const val = parseInt(r.maxQueueOverall, 10);
      if (!isNaN(val) && val >= 1 && val <= 50) spotifyData.rules.maxQueueOverall = val;
    }
    if (r.maxQueueUser !== undefined) {
      const val = parseInt(r.maxQueueUser, 10);
      if (!isNaN(val) && val >= 1 && val <= 20) spotifyData.rules.maxQueueUser = val;
    }
  }
  if (Array.isArray(partial.blacklistedUsers)) {
    spotifyData.blacklistedUsers = partial.blacklistedUsers
      .map((u) => String(u || "").replace(/^@/, "").trim().toLowerCase())
      .filter(Boolean);
  }
  if (Array.isArray(partial.users)) {
    spotifyData.users = partial.users
      .filter((u) => u && u.username)
      .map((u) => ({
        username: String(u.username).replace(/^@/, "").trim().toLowerCase(),
        role: u.role === "admin" ? "admin" : "mod"
      }));
  }
  if (partial.roleSettings && typeof partial.roleSettings === "object") {
    spotifyData.roleSettings = cloneRoleSettings(partial.roleSettings);
  }
  saveSpotifyData();
  broadcastStatus();
  return getSpotifyStatus();
}

export function getSpotifyStatus() {
  return {
    configured: isSpotifyConfigured(),
    connected: Boolean(spotifyApi && spotifyApi.getAccessToken()),
    enabled: Boolean(spotifyData.enabled),
    skin: spotifyData.skin,
    userProfile: spotifyData.userProfile,
    rules: spotifyData.rules,
    blacklistedUsers: spotifyData.blacklistedUsers,
    users: spotifyData.users,
    roleSettings: spotifyData.roleSettings,
    queue: internalQueue,
    currentTrack: lastKnownTrack,
    progress_ms: lastKnownProgressMs,
    is_playing: lastKnownIsPlaying
  };
}

export function getSpotifySyncPayload() {
  return {
    currentTrack: lastKnownTrack,
    progress_ms: lastKnownProgressMs,
    is_playing: lastKnownIsPlaying,
    queue: internalQueue,
    skin: spotifyData.skin
  };
}

// =========================================================================
// Chat Command Parser (!play, !sr, !playnext, !pn, !revoke, !skip, !clearqueue)
// =========================================================================

export function isSpotifyCommand(text) {
  const lower = String(text || "").trim().toLowerCase();
  return (
    lower.startsWith("!play ") ||
    lower.startsWith("!sr ") ||
    lower.startsWith("!playnext ") ||
    lower.startsWith("!pn ") ||
    lower === "!revoke" ||
    lower.startsWith("!revoke ") ||
    lower === "!skip" ||
    lower === "!clearqueue"
  );
}

export async function handleSpotifyChatCommand({ username, nickname, text, avatar, isModerator = false }) {
  if (!spotifyData.enabled || !isSpotifyCommand(text)) return false;

  const trimmed = String(text || "").trim();
  const lower = trimmed.toLowerCase();
  const user = String(username || nickname || "Viewer").replace(/^@/, "").trim();
  const perms = resolveUserPermissions(user, isModerator);
  const canModOrRevoke = Boolean(perms.canRevokeOthers) || perms.role === "admin";
  const canSkip = Boolean(perms.canSkip) || perms.role === "admin";
  const canClear = Boolean(perms.canClearQueue) || perms.role === "admin";

  if (lower.startsWith("!playnext ") || lower.startsWith("!pn ")) {
    const prefixLen = lower.startsWith("!pn ") ? 4 : 10;
    const query = trimmed.slice(prefixLen).trim();
    if (query) {
      const res = await searchAndQueueTrack(query, user, avatar, { isPlayNext: true, isMod: isModerator });
      if (res.success) {
        emitNotification(`⚡ Priority: "${res.track.name}" queued by @${user}`);
      } else if (res.message) {
        emitNotification(res.message);
      }
    }
    return true;
  }

  if (lower.startsWith("!play ") || lower.startsWith("!sr ")) {
    const prefixLen = lower.startsWith("!sr ") ? 4 : 6;
    const query = trimmed.slice(prefixLen).trim();
    if (query) {
      const res = await searchAndQueueTrack(query, user, avatar, { isPlayNext: false, isMod: isModerator });
      if (res.success) {
        emitNotification(`🎵 Queued "${res.track.name}" for @${user}`);
      } else if (res.message) {
        emitNotification(res.message);
      }
    }
    return true;
  }

  if (lower === "!revoke" || lower.startsWith("!revoke ")) {
    const arg = trimmed.slice(7).trim();
    const res = await removeFromQueue(arg || null, user, canModOrRevoke);
    if (res.success && res.removed) {
      emitNotification(`↩️ @${user} revoked "${res.removed.name}"`);
    } else if (res.message) {
      emitNotification(res.message);
    }
    return true;
  }

  if (lower === "!skip") {
    const res = await skipTrack(user, canSkip);
    if (res.success) {
      emitNotification(`⏭️ Track skipped by @${user}`);
    } else if (res.message) {
      emitNotification(res.message);
    }
    return true;
  }

  if (lower === "!clearqueue") {
    if (canClear) {
      await clearQueue();
      emitNotification(`🧹 Queue cleared by @${user}`);
    } else {
      emitNotification(`⚠️ Only moderators can clear the queue.`);
    }
    return true;
  }

  return false;
}
