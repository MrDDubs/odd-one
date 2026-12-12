// server.js (ESM) - Ally's Stream Hub
import express from "express";
import http from "http";
import path from "path";
import fs from "fs";
import crypto from "crypto";
import { fileURLToPath } from "url";
import { Server as SocketIOServer } from "socket.io";
import cors from "cors";
import dotenv from "dotenv";

import { gameRegistry } from "./games/registry.js";
import { connectTikFinity } from "./providers/tikfinity.js";
import { connectTikTokLive, fetchTikTokAvatar } from "./providers/tiktok.js";
import { getTikTokTTS, TIKTOK_VOICES } from "./providers/tts.js";
import {
  initSpotify,
  isSpotifyConfigured,
  getRedirectUri,
  getLoginUrl,
  handleCallback as handleSpotifyCallback,
  disconnectSpotify,
  getCurrentPlayback as getSpotifyPlayback,
  getSpotifyStatus,
  getSpotifySyncPayload,
  setSpotifySkin,
  updateSpotifySettings,
  searchAndQueueTrack,
  removeFromQueue,
  clearQueue,
  skipTrack,
  isSpotifyCommand,
  handleSpotifyChatCommand
} from "./providers/spotify.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const userDataDir = process.env.ALLY_USER_DATA_DIR || __dirname;
const bundledEnvPath = path.join(__dirname, "bundled.env");
const localEnvPath = path.join(__dirname, ".env");
const envPath = path.join(userDataDir, ".env");

if (fs.existsSync(bundledEnvPath)) {
  dotenv.config({ path: bundledEnvPath });
}
if (fs.existsSync(localEnvPath)) {
  dotenv.config({ path: localEnvPath, override: true });
}
if (envPath !== localEnvPath && fs.existsSync(envPath)) {
  dotenv.config({ path: envPath, override: true });
}

const PORT = process.env.PORT || 4000;

// Stream Hub Authentication Helpers
function getExpectedPassword() {
  return process.env.SITE_PASSWORD || process.env.ADMIN_PASSWORD || process.env.ADMIN_KEY || "admin123";
}

function generateAuthToken(password) {
  return crypto.createHash("sha256").update(String(password).trim() + "_ally_salt_2026").digest("hex");
}

function isValidAuthToken(token) {
  if (!token) return false;
  const expected = generateAuthToken(getExpectedPassword());
  return String(token).trim() === expected;
}

function getRequestAuthToken(req) {
  const cookieHeader = req.headers.cookie || "";
  const match = cookieHeader.match(/(^|;\s*)ally_auth=([^;]*)/);
  const cookieToken = match ? decodeURIComponent(match[2]) : null;
  const authHeader = req.headers.authorization || "";
  const bearerToken = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : null;
  const queryKey = req.query.key || req.query.auth || req.query.password;
  const queryToken = queryKey ? generateAuthToken(queryKey) : null;
  return req.body?.token || cookieToken || bearerToken || queryToken;
}

// Auto-inject Auth Guard scripts and styles into all HTML page responses
const originalSendFile = express.response.sendFile;
express.response.sendFile = function (filePath, ...args) {
  if (typeof filePath === "string" && filePath.endsWith(".html")) {
    try {
      let html = fs.readFileSync(filePath, "utf8");
      if (!html.includes("auth-guard.js")) {
        const injection = `\n<link rel="stylesheet" href="/auth-guard.css?v=7">\n<script src="/auth-guard.js?v=7"></script>\n`;
        if (html.includes("</head>")) {
          html = html.replace("</head>", `${injection}</head>`);
        } else if (html.includes("</body>")) {
          html = html.replace("</body>", `${injection}</body>`);
        } else {
          html = injection + html;
        }
      }
      return this.type("html").send(html);
    } catch (e) {}
  }
  return originalSendFile.call(this, filePath, ...args);
};

const app = express();
app.set("trust proxy", 1);
const server = http.createServer(app);
const io = new SocketIOServer(server, {
  cors: { origin: "*" }
});

app.use(cors());
app.use(express.json());

// Never cache auth-guard assets to guarantee clients receive latest authentication logic
app.get(["/auth-guard.js", "/auth-guard.css"], (req, res, next) => {
  res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
  next();
});

// Explicit route for root index to ensure sendFile injection runs
app.get("/", (_req, res) => {
  res.sendFile(path.join(__dirname, "public", "index.html"));
});

// Intercept direct .html static files to ensure auth injection applies to minigame overlays
app.get(/\.html$/, (req, res, next) => {
  let targetPath = path.join(__dirname, "public", req.path);
  if (req.path.startsWith("/games/")) {
    targetPath = path.join(__dirname, req.path);
  }
  if (fs.existsSync(targetPath)) {
    return res.sendFile(targetPath);
  }
  next();
});

// Serve static assets from public and games directories
app.use(express.static(path.join(__dirname, "public")));
app.use("/games", express.static(path.join(__dirname, "games")));

// Provider Connection States
let tikfinityConnected = false;
let tikfinityClient = null;
let currentWsUrl = process.env.TIKFINITY_WS_URL || "ws://localhost:21213/";

let tiktokLiveClient = null;
let tiktokLiveUsername = process.env.TIKTOK_USERNAME || "";
let tiktokLiveStatus = {
  connected: false,
  connecting: false,
  nickname: "",
  avatar: "",
  username: tiktokLiveUsername
};

let timerInterval = null;
let autoNextTimer = null;
const LEADERBOARD_POPUP_MS = 4000;

// Helper to persist environment variables
function updateEnvFile(key, value) {
  try {
    let content = "";
    if (fs.existsSync(envPath)) {
      content = fs.readFileSync(envPath, "utf8");
    }
    const lines = content.split(/\r?\n/);
    let found = false;
    const newLines = lines.map((line) => {
      if (line.trim().startsWith(`${key}=`)) {
        found = true;
        return `${key}=${value}`;
      }
      return line;
    });
    if (!found) {
      newLines.push(`${key}=${value}`);
    }
    const envDir = path.dirname(envPath);
    if (!fs.existsSync(envDir)) {
      fs.mkdirSync(envDir, { recursive: true });
    }
    fs.writeFileSync(envPath, newLines.join("\n"), "utf8");
    process.env[key] = value;
  } catch (err) {
    console.error(`[Env] Failed to update ${key} in .env:`, err.message);
  }
}

function resolveReadableDataPath(filename) {
  const userPath = path.join(userDataDir, "data", filename);
  if (fs.existsSync(userPath)) return userPath;
  return path.join(__dirname, "data", filename);
}

// Speech Messages persistence
const speechMessagesPath = path.join(userDataDir, "data", "speech-messages.json");

function getSpeechMessages() {
  try {
    const readPath = resolveReadableDataPath("speech-messages.json");
    if (fs.existsSync(readPath)) {
      const data = fs.readFileSync(readPath, "utf8");
      return JSON.parse(data);
    }
  } catch (err) {
    console.error("[SpeechMessages] Error reading speech messages:", err);
  }
  return {
    cycleSeconds: 8,
    messages: [
      { id: "msg-1", text: "Welcome to the show! 💜" },
      { id: "msg-2", text: "Type your answer in the chat to win!" },
      { id: "msg-3", text: "Tap the screen & share the LIVE! ✨" },
      { id: "msg-4", text: "Can you take the #1 spot on the leaderboard? 👑" }
    ]
  };
}

function saveSpeechMessages(payload) {
  try {
    const dataDir = path.dirname(speechMessagesPath);
    if (!fs.existsSync(dataDir)) {
      fs.mkdirSync(dataDir, { recursive: true });
    }
    fs.writeFileSync(speechMessagesPath, JSON.stringify(payload, null, 2), "utf8");
    return true;
  } catch (err) {
    console.error("[SpeechMessages] Error saving speech messages:", err);
    return false;
  }
}

function broadcastSpeechMessages(payload) {
  io.emit("speechMessagesUpdated", payload);
  io.of("/admin").emit("speechMessagesUpdated", payload);
}

// Slideshow / Banner Persistence & Broadcasts
const slideshowsPath = path.join(userDataDir, "data", "slideshows.json");

function getSlideshowData() {
  try {
    const readPath = resolveReadableDataPath("slideshows.json");
    if (fs.existsSync(readPath)) {
      return JSON.parse(fs.readFileSync(readPath, "utf8"));
    }
  } catch (err) {
    console.error("[Slideshow] Error reading slideshows.json:", err.message);
  }
  return {
    activeId: "default-banner",
    slideshows: [
      {
        id: "default-banner",
        name: "Live Stream Banner",
        width: 1080,
        height: 220,
        slides: [
          {
            id: "slide-1",
            title: "Welcome",
            text: "Welcome to the show! Tap the screen & share the LIVE! 💜",
            ttsText: "Welcome to the show! Don't forget to double tap the screen and share the live!",
            ttsVoice: "en_us_001",
            ttsEnabled: true,
            fontFamily: "Outfit",
            fontSize: 42,
            fontColor: "#ffffff",
            textAlign: "center",
            bgType: "color",
            bgValue: "linear-gradient(135deg, #1e1548, #2e1065)",
            animation: "slideLeft",
            animationTime: 0.8,
            duration: 12
          }
        ]
      }
    ]
  };
}

function saveSlideshowData(data) {
  try {
    const dataDir = path.dirname(slideshowsPath);
    if (!fs.existsSync(dataDir)) {
      fs.mkdirSync(dataDir, { recursive: true });
    }
    fs.writeFileSync(slideshowsPath, JSON.stringify(data, null, 2), "utf8");
    return true;
  } catch (err) {
    console.error("[Slideshow] Error saving slideshows.json:", err.message);
    return false;
  }
}

function broadcastSlideshowData(data) {
  io.emit("slideshowUpdated", data);
  io.of("/admin").emit("slideshowUpdated", data);
}

// Audio Settings persistence
const audioSettingsPath = path.join(userDataDir, "data", "audio-settings.json");

function getAudioSettings() {
  try {
    const readPath = resolveReadableDataPath("audio-settings.json");
    if (fs.existsSync(readPath)) {
      const data = fs.readFileSync(readPath, "utf8");
      return JSON.parse(data);
    }
  } catch (err) {
    console.error("[AudioSettings] Error reading audio settings:", err);
  }
  return { volume: 100, muted: false };
}

function saveAudioSettings(settings) {
  try {
    const dataDir = path.dirname(audioSettingsPath);
    if (!fs.existsSync(dataDir)) {
      fs.mkdirSync(dataDir, { recursive: true });
    }
    fs.writeFileSync(audioSettingsPath, JSON.stringify(settings, null, 2), "utf8");
    return true;
  } catch (err) {
    console.error("[AudioSettings] Error saving audio settings:", err);
    return false;
  }
}

let currentAudioSettings = getAudioSettings();

// Overlay Visual Style & 3D Background persistence
const overlaySettingsPath = path.join(userDataDir, "data", "overlay-settings.json");
const VALID_BG_3D = new Set(["sunflower", "twilight", "pastel", "arcade", "bedroom", "lilac"]);

function getOverlaySettings() {
  try {
    const readPath = resolveReadableDataPath("overlay-settings.json");
    if (fs.existsSync(readPath)) {
      const data = JSON.parse(fs.readFileSync(readPath, "utf8"));
      return {
        style: data?.style === "3d" ? "3d" : "flat",
        bg3d: VALID_BG_3D.has(data?.bg3d) ? data.bg3d : "sunflower"
      };
    }
  } catch (err) {
    console.error("[OverlaySettings] Error reading overlay settings:", err);
  }
  return { style: "flat", bg3d: "sunflower" };
}

function saveOverlaySettings(settings) {
  try {
    const dataDir = path.dirname(overlaySettingsPath);
    if (!fs.existsSync(dataDir)) {
      fs.mkdirSync(dataDir, { recursive: true });
    }
    fs.writeFileSync(overlaySettingsPath, JSON.stringify(settings, null, 2), "utf8");
    return true;
  } catch (err) {
    console.error("[OverlaySettings] Error saving overlay settings:", err);
    return false;
  }
}

let currentOverlaySettings = getOverlaySettings();

// Broadcast Hub state to overlays and dashboard
function broadcastState() {
  const speechMessages = getSpeechMessages();
  const publicData = {
    ...gameRegistry.getPublicPayload(),
    tikfinityConnected,
    tiktokConnected: tiktokLiveStatus.connected,
    tiktokConnecting: tiktokLiveStatus.connecting,
    tiktokLiveUsername: tiktokLiveStatus.username || tiktokLiveUsername,
    tiktokLiveStreamerName: tiktokLiveStatus.nickname,
    tiktokLiveStreamerAvatar: tiktokLiveStatus.avatar,
    speechMessages,
    audioSettings: currentAudioSettings,
    overlayStyle: currentOverlaySettings.style,
    overlayBg: currentOverlaySettings.bg3d
  };

  const adminData = {
    ...gameRegistry.getAdminPayload(),
    tikfinityConnected,
    tikfinityWsUrl: currentWsUrl,
    tiktokConnected: tiktokLiveStatus.connected,
    tiktokConnecting: tiktokLiveStatus.connecting,
    tiktokLiveUsername: tiktokLiveStatus.username || tiktokLiveUsername,
    tiktokLiveStreamerName: tiktokLiveStatus.nickname,
    tiktokLiveStreamerAvatar: tiktokLiveStatus.avatar,
    speechMessages,
    audioSettings: currentAudioSettings,
    overlayStyle: currentOverlaySettings.style,
    overlayBg: currentOverlaySettings.bg3d
  };

  io.emit("gameState", publicData);
  io.of("/admin").emit("gameState", adminData);
}

// Auto-advance round with leaderboard popup
function triggerLeaderboardAndNextRound(targetWinnerInfo = null, delayBeforePopupMs = 0) {
  if (autoNextTimer) clearTimeout(autoNextTimer);

  const active = gameRegistry.getActiveGame();
  const activeId = gameRegistry.getActiveGameId();
  // Standard reveal delay: 2.2 seconds across all games before the popup covers the board
  // This ensures the game board itself displays the revealed answer on screen before "This Round's Points" pops up!
  const delayMs = delayBeforePopupMs || 2200;

  const showPopup = () => {
    const payload = {
      roundWinners: active?.roundWinners || active?.winners || [],
      leaderboard: active?.getLeaderboard ? active.getLeaderboard(10) : [],
      durationMs: LEADERBOARD_POPUP_MS
    };

    io.emit("showLeaderboardPopup", payload);
    io.of("/admin").emit("showLeaderboardPopup", payload);

    autoNextTimer = setTimeout(() => {
      gameRegistry.handleGameAction(null, "newRound");
      broadcastState();
      io.emit("roundStarted", gameRegistry.getPublicPayload());
      io.of("/admin").emit("roundStarted", gameRegistry.getAdminPayload());
    }, LEADERBOARD_POPUP_MS);
  };

  if (delayMs > 0) {
    autoNextTimer = setTimeout(showPopup, delayMs);
  } else {
    showPopup();
  }
}

// Timer tick loop
function startTimerLoop() {
  if (timerInterval) clearInterval(timerInterval);
  timerInterval = setInterval(() => {
    const result = gameRegistry.tickActiveGame();
    if (result.changed) {
      if (result.timeExpired) {
        const active = gameRegistry.getActiveGame();
        const target = result.target || active?.target || active?.allyAnswer || active?.topic || active?.answer || active?.word || "";

        io.emit("timeExpired", {
          target,
          hadWinners: result.hadWinners,
          roundWinners: result.roundWinners
        });
        io.of("/admin").emit("timeExpired", {
          target,
          hadWinners: result.hadWinners,
          roundWinners: result.roundWinners
        });

        // Broadcast final state with revealed words first
        broadcastState();

        triggerLeaderboardAndNextRound({ target });
        return;
      }
      broadcastState();
    }
  }, 1000);
}

// Handle an incoming viewer guess
function handleIncomingGuess(username, nickname, text, avatar = null) {
  if (isSpotifyCommand(text)) {
    handleSpotifyChatCommand({ username, nickname, text, avatar, isModerator: false }).catch((err) => {
      console.error("[Spotify] Chat command error:", err?.message || err);
    });
    return;
  }

  const result = gameRegistry.processGuess(username, nickname, text, avatar);
  if (!result.valid) return;

  // Broadcast guess to admin feed
  io.of("/admin").emit("chatGuess", result.guessItem);

  if (result.isCorrect) {
    console.log(`[Game: ${gameRegistry.getActiveGameId()}] Winner #${result.place} found it: @${result.winner.nickname} (${result.winner.code})!`);

    const winPayload = {
      gameId: gameRegistry.getActiveGameId(),
      winner: result.winner,
      place: result.place,
      points: result.points,
      target: result.winner.code,
      streak: result.newStreak,
      levelUp: result.levelUp,
      statusMessage: gameRegistry.getActiveGame()?.statusMessage || "",
      roundWinners: result.roundWinners
    };

    io.emit("winnerFound", winPayload);
    io.of("/admin").emit("winnerFound", winPayload);

    broadcastState();

    if (result.roundComplete) {
      triggerLeaderboardAndNextRound({ target: result.winner.code });
    }
  } else {
    io.emit("guessAttempt", {
      code: result.guessItem?.code || text,
      user: result.guessItem?.nickname || nickname || username
    });
  }
}

// Top Likers Settings persistence
const topLikersSettingsPath = path.join(userDataDir, "data", "top-likers-settings.json");
const VALID_LIKERS_THEMES = new Set(["purple", "sunflower", "lilac", "dark"]);

function sanitizeTopLikersSettings(raw = {}) {
  const theme = VALID_LIKERS_THEMES.has(raw.theme) ? raw.theme : "purple";
  const parsedLimit = parseInt(raw.limit, 10);
  const limit = Number.isFinite(parsedLimit) ? Math.max(1, Math.min(10, parsedLimit)) : 3;
  const cleanTitle = String(raw.title ?? "Top Likers").trim().slice(0, 32) || "Top Likers";
  const showTotal = raw.showTotal !== false;
  return { theme, limit, title: cleanTitle, showTotal };
}

function getTopLikersSettings() {
  try {
    const readPath = resolveReadableDataPath("top-likers-settings.json");
    if (fs.existsSync(readPath)) {
      const data = JSON.parse(fs.readFileSync(readPath, "utf8"));
      return sanitizeTopLikersSettings(data);
    }
  } catch (err) {
    console.error("[TopLikersSettings] Error reading settings:", err);
  }
  return sanitizeTopLikersSettings();
}

function saveTopLikersSettings(settings) {
  try {
    const dataDir = path.dirname(topLikersSettingsPath);
    if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });
    fs.writeFileSync(topLikersSettingsPath, JSON.stringify(settings, null, 2), "utf8");
    return true;
  } catch (err) {
    console.error("[TopLikersSettings] Error saving settings:", err);
    return false;
  }
}

let currentTopLikersSettings = getTopLikersSettings();

// Top Likers Tracking (Room-scoped + debounced persistence across restarts)
const topLikersPath = path.join(userDataDir, "data", "top-likers.json");
const topLikersMap = new Map();
let totalStreamLikes = 0;
let currentLikeRoomId = "";
let topLikersBroadcastTimer = null;
let topLikersSaveTimer = null;

function loadTopLikers() {
  try {
    const readPath = resolveReadableDataPath("top-likers.json");
    if (fs.existsSync(readPath)) {
      const data = JSON.parse(fs.readFileSync(readPath, "utf8"));
      currentLikeRoomId = String(data?.roomId || "");
      totalStreamLikes = Number(data?.totalLikes || 0);
      if (Array.isArray(data?.likers)) {
        data.likers.forEach((l) => {
          if (l && l.key) topLikersMap.set(l.key, l);
        });
      }
    }
  } catch (err) {
    console.error("[TopLikers] Error loading top likers:", err);
  }
}

function saveTopLikersSoon() {
  if (topLikersSaveTimer) return;
  topLikersSaveTimer = setTimeout(() => {
    topLikersSaveTimer = null;
    try {
      const dataDir = path.dirname(topLikersPath);
      if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });
      const payload = {
        roomId: currentLikeRoomId,
        totalLikes: totalStreamLikes,
        likers: Array.from(topLikersMap.values()).sort((a, b) => b.likes - a.likes).slice(0, 100)
      };
      fs.writeFileSync(topLikersPath, JSON.stringify(payload, null, 2), "utf8");
    } catch (err) {
      console.error("[TopLikers] Error saving top likers:", err);
    }
  }, 5000);
}

loadTopLikers();

function getTopLikers(limit = 5) {
  return Array.from(topLikersMap.values())
    .sort((a, b) => b.likes - a.likes || b.lastLikeAt - a.lastLikeAt)
    .slice(0, limit);
}

function broadcastTopLikersNow() {
  const payload = {
    topLikers: getTopLikers(10),
    totalLikes: totalStreamLikes,
    settings: currentTopLikersSettings
  };
  io.emit("topLikersUpdated", payload);
  io.of("/admin").emit("topLikersUpdated", payload);
}

function handleIncomingLike({ userId = null, username, nickname, avatar, likeCount = 1, totalLikeCount = 0 }) {
  const cleanUser = String(username || nickname || "viewer").trim();
  const cleanNick = String(nickname || cleanUser).trim();
  const key = userId ? `id:${userId}` : `u:${cleanUser.toLowerCase()}`;
  const delta = Math.max(1, Math.min(500, parseInt(likeCount, 10) || 1));

  const prev = topLikersMap.get(key) || {
    key,
    username: cleanUser,
    nickname: cleanNick,
    avatar: avatar || null,
    likes: 0,
    lastLikeAt: 0
  };
  prev.username = cleanUser;
  prev.nickname = cleanNick;
  if (avatar) prev.avatar = avatar;
  prev.likes += delta;
  prev.lastLikeAt = Date.now();
  topLikersMap.set(key, prev);

  totalStreamLikes = Math.max(totalStreamLikes + delta, Number(totalLikeCount) || 0);
  saveTopLikersSoon();

  if (!topLikersBroadcastTimer) {
    topLikersBroadcastTimer = setTimeout(() => {
      topLikersBroadcastTimer = null;
      broadcastTopLikersNow();
    }, 250);
  }
}

// Bootstrap TikFinity connection
function initTikFinity(url) {
  if (tikfinityClient) {
    tikfinityClient.close();
    tikfinityClient = null;
  }
  const targetUrl = url || currentWsUrl;
  if (!targetUrl) return;

  currentWsUrl = targetUrl;
  updateEnvFile("TIKFINITY_WS_URL", targetUrl);
  console.log(`[TikFinity] Initializing connection to ${currentWsUrl}...`);

  tikfinityClient = connectTikFinity({
    wsUrl: currentWsUrl,
    token: process.env.TIKFINITY_TOKEN,
    onChat: ({ username, nickname, text, avatar }) => {
      handleIncomingGuess(username, nickname, text, avatar);
    },
    onLike: (likeData) => {
      handleIncomingLike(likeData);
    },
    onLog: (msg) => {
      console.log(`[TikFinity] ${msg}`);
      io.of("/admin").emit("tikfinityLog", msg);
    },
    onStatusChange: (connected) => {
      tikfinityConnected = connected;
      broadcastState();
      io.emit("tikfinityConnectionStatus", connected);
      io.of("/admin").emit("tikfinityConnectionStatus", connected);
    }
  });
}

function disconnectTikFinity() {
  updateEnvFile("TIKFINITY_WS_URL", "");
  currentWsUrl = "";

  if (tikfinityClient) {
    tikfinityClient.close();
    tikfinityClient = null;
  }

  tikfinityConnected = false;
  io.emit("tikfinityConnectionStatus", false);
  io.of("/admin").emit("tikfinityConnectionStatus", false);
  broadcastState();
  console.log("[TikFinity] Disconnected by user.");
}

// Bootstrap Direct TikTok Live connection
let currentTikTokConnId = 0;

function startTikTokConnection(username) {
  const targetUsername = String(username || tiktokLiveUsername || "").replace(/^@/, "").trim();
  if (!targetUsername) return;

  const connId = ++currentTikTokConnId;

  if (tiktokLiveClient) {
    const oldClient = tiktokLiveClient;
    tiktokLiveClient = null;
    try {
      oldClient.disconnect();
    } catch {}
  }

  tiktokLiveUsername = targetUsername;
  tiktokLiveStatus = {
    connected: false,
    connecting: true,
    nickname: "",
    avatar: "",
    username: targetUsername
  };

  io.emit("tiktokConnectionStatus", tiktokLiveStatus);
  io.of("/admin").emit("tiktokConnectionStatus", tiktokLiveStatus);
  broadcastState();

  console.log(`[TikTok] Connecting directly to @${targetUsername}...`);

  const client = connectTikTokLive({
    username: targetUsername,
    onChat: ({ username, nickname, text, avatar }) => {
      if (connId !== currentTikTokConnId) return;
      handleIncomingGuess(username, nickname, text, avatar);
    },
    onLike: (likeData) => {
      if (connId !== currentTikTokConnId) return;
      handleIncomingLike(likeData);
    },
    onLog: (msg) => {
      console.log(`[TikTok] ${msg}`);
      io.of("/admin").emit("tiktokLog", msg);
    },
    onStatusChange: (status) => {
      if (connId !== currentTikTokConnId) return;
      if (status.connected && status.roomId && status.roomId !== currentLikeRoomId) {
        currentLikeRoomId = status.roomId;
        topLikersMap.clear();
        totalStreamLikes = 0;
        broadcastTopLikersNow();
        saveTopLikersSoon();
      }
      tiktokLiveStatus = {
        connected: !!status.connected,
        connecting: !!status.connecting,
        nickname: status.nickname || "",
        avatar: status.avatar || "",
        username: status.connected ? (status.username || targetUsername) : (tiktokLiveUsername || targetUsername)
      };
      io.emit("tiktokConnectionStatus", tiktokLiveStatus);
      io.of("/admin").emit("tiktokConnectionStatus", tiktokLiveStatus);
      broadcastState();
    }
  });

  tiktokLiveClient = client;
}

function disconnectTikTok() {
  currentTikTokConnId++;
  updateEnvFile("TIKTOK_USERNAME", "");
  tiktokLiveUsername = "";

  if (tiktokLiveClient) {
    const oldClient = tiktokLiveClient;
    tiktokLiveClient = null;
    try {
      oldClient.disconnect();
    } catch {}
  }

  tiktokLiveStatus = {
    connected: false,
    connecting: false,
    nickname: "",
    avatar: "",
    username: ""
  };

  io.emit("tiktokConnectionStatus", tiktokLiveStatus);
  io.of("/admin").emit("tiktokConnectionStatus", tiktokLiveStatus);
  broadcastState();
  console.log("[TikTok] Disconnected by user.");
}

// REST Endpoints
app.get("/api/state", (_req, res) => {
  res.json({
    ...gameRegistry.getAdminPayload(),
    tikfinityConnected,
    tikfinityWsUrl: currentWsUrl,
    tiktokConnected: tiktokLiveStatus.connected,
    tiktokConnecting: tiktokLiveStatus.connecting,
    tiktokLiveUsername: tiktokLiveStatus.username || tiktokLiveUsername,
    tiktokLiveStreamerName: tiktokLiveStatus.nickname,
    tiktokLiveStreamerAvatar: tiktokLiveStatus.avatar
  });
});

// Authentication API Routes
app.post("/api/auth/login", (req, res) => {
  const { password } = req.body || {};
  const expected = getExpectedPassword();
  if (password && String(password).trim() === String(expected).trim()) {
    const token = generateAuthToken(expected);
    const isHttps = req.secure || req.headers["x-forwarded-proto"] === "https";
    const secureFlag = isHttps ? "; Secure" : "";
    res.setHeader("Set-Cookie", `ally_auth=${encodeURIComponent(token)}; Path=/; Max-Age=${30 * 24 * 60 * 60}; SameSite=Lax${secureFlag}`);
    return res.json({ ok: true, token });
  }
  return res.status(401).json({ ok: false, error: "Incorrect password" });
});

app.all("/api/auth/verify", (req, res) => {
  const token = getRequestAuthToken(req);
  if (isValidAuthToken(token)) {
    return res.json({ ok: true });
  }
  return res.status(401).json({ ok: false });
});

app.post("/api/auth/logout", (_req, res) => {
  res.setHeader("Set-Cookie", "ally_auth=; Path=/; Max-Age=0; SameSite=Lax");
  res.json({ ok: true });
});

app.post("/api/switch-game", (req, res) => {
  const { gameId } = req.body || {};
  if (!gameId) return res.status(400).json({ error: "Missing gameId" });

  const switched = gameRegistry.setActiveGame(gameId);
  if (switched) {
    // Automatically start a fresh round on switch
    gameRegistry.handleGameAction(gameId, "startRound");
    broadcastState();
    io.emit("gameSwitched", { gameId, def: gameRegistry.getActiveGameDefinition() });
    io.of("/admin").emit("gameSwitched", { gameId, def: gameRegistry.getActiveGameDefinition() });
    return res.json({ ok: true, activeGameId: gameId });
  }
  return res.status(404).json({ error: "Game not found" });
});

app.post("/api/game-action", (req, res) => {
  const { gameId, action, options } = req.body || {};
  const updated = executeGameAction(gameId, action, options);
  res.json({ ok: true, state: updated });
});

app.post("/api/simulate", (req, res) => {
  const { user = "Viewer", nickname, guess, avatar } = req.body || {};
  if (!guess) return res.status(400).json({ error: "Missing guess comment" });
  handleIncomingGuess(user, nickname || user, guess, avatar || null);
  res.json({ ok: true, state: gameRegistry.getPublicPayload() });
});

// Speech messages REST endpoints
app.get("/api/speech-messages", (_req, res) => {
  res.json({ ok: true, ...getSpeechMessages() });
});

app.post("/api/speech-messages", (req, res) => {
  const { messages, cycleSeconds } = req.body || {};
  if (!Array.isArray(messages)) {
    return res.status(400).json({ ok: false, error: "messages must be an array" });
  }
  const payload = {
    cycleSeconds: typeof cycleSeconds === "number" && cycleSeconds > 0 ? cycleSeconds : 8,
    messages: messages.map((m, idx) => ({
      id: m.id || `msg-${Date.now()}-${idx}`,
      text: String(m.text || "").trim()
    })).filter(m => m.text.length > 0)
  };
  saveSpeechMessages(payload);
  broadcastSpeechMessages(payload);
  res.json({ ok: true, ...payload });
});

// Admin REST endpoints for TikTok & TikFinity
app.post("/admin/connect-tiktok", (req, res) => {
  const { username } = req.body || {};
  if (!username) return res.status(400).json({ ok: false, error: "Missing username" });

  const cleanUser = String(username).replace(/^@/, "").trim();
  updateEnvFile("TIKTOK_USERNAME", cleanUser);
  startTikTokConnection(cleanUser);
  res.json({ ok: true, username: cleanUser });
});

app.post("/admin/disconnect-tiktok", (_req, res) => {
  disconnectTikTok();
  res.json({ ok: true });
});

app.get("/admin/get-tiktok-avatar", async (req, res) => {
  const username = req.query.username;
  if (!username) return res.json({ avatar: "" });
  const avatar = await fetchTikTokAvatar(username);
  res.json({ avatar });
});

app.post("/admin/connect-tikfinity", (req, res) => {
  const { url, port } = req.body || {};
  let targetUrl = url;
  if (port) targetUrl = `ws://localhost:${port}/`;
  if (!targetUrl) targetUrl = "ws://localhost:21213/";
  initTikFinity(targetUrl);
  res.json({ ok: true, url: targetUrl });
});

app.post("/admin/disconnect-tikfinity", (_req, res) => {
  disconnectTikFinity();
  res.json({ ok: true });
});

// Slideshow REST Endpoints
app.get("/api/slideshows", (_req, res) => {
  res.json({ ok: true, ...getSlideshowData() });
});

app.post("/api/slideshows", (req, res) => {
  const data = req.body || {};
  if (!Array.isArray(data.slideshows)) {
    return res.status(400).json({ ok: false, error: "slideshows must be an array" });
  }
  const cleanData = {
    activeId: data.activeId || (data.slideshows[0] ? data.slideshows[0].id : "default-banner"),
    slideshows: data.slideshows
  };
  saveSlideshowData(cleanData);
  broadcastSlideshowData(cleanData);
  res.json({ ok: true, ...cleanData });
});

// TikTok TTS Generator Endpoint (returns base64 mp3)
app.post("/api/tts", async (req, res) => {
  const { text, voice } = req.body || {};
  if (!text || !text.trim()) {
    return res.status(400).json({ ok: false, error: "Missing text" });
  }
  const base64Audio = await getTikTokTTS(text, voice || "en_us_001");
  if (base64Audio) {
    return res.json({ ok: true, audio: base64Audio });
  }
  return res.status(502).json({ ok: false, error: "TTS generation failed" });
});

app.get("/api/tts-voices", (_req, res) => {
  res.json({ ok: true, voices: TIKTOK_VOICES });
});

// Spotify Overlay & Dedicated Studio Admin Routes
app.get(["/spotify", "/spotify.html"], (_req, res) => {
  res.sendFile(path.join(__dirname, "public", "spotify.html"));
});

app.get(["/spotify-studio", "/spotify-admin", "/spotify-settings"], (_req, res) => {
  res.sendFile(path.join(__dirname, "public", "spotify-admin.html"));
});

app.get("/api/spotify/login", (req, res) => {
  if (!isSpotifyConfigured()) {
    const redirectUri = getRedirectUri(req);
    return res.status(400).send(`
      <html>
      <body style="background:#0f172a;color:#f8fafc;font-family:sans-serif;display:flex;justify-content:center;align-items:center;height:100vh;margin:0;padding:24px;">
        <div style="max-width:520px;background:#1e293b;border:1px solid #334155;border-radius:14px;padding:24px;">
          <h2 style="color:#fbbf24;margin-top:0;">Spotify App Setup Needed</h2>
          <p>Add <code>SPOTIFY_CLIENT_ID</code> and <code>SPOTIFY_CLIENT_SECRET</code> to your server <code>.env</code> file, then restart the server.</p>
          <p>In your Spotify Developer Dashboard, add this Redirect URI:</p>
          <pre style="background:#0f172a;padding:10px;border-radius:8px;overflow:auto;color:#38bdf8;">${redirectUri}</pre>
        </div>
      </body>
      </html>
    `);
  }
  res.redirect(getLoginUrl(req));
});

app.get("/api/spotify/callback", async (req, res) => {
  const { code, error, state } = req.query;
  if (error) {
    return res.status(400).send(`<html><body style="background:#0f172a;color:#f87171;font-family:sans-serif;display:flex;justify-content:center;align-items:center;height:100vh;"><div style="text-align:center;"><h2>Spotify Login Cancelled</h2><p>${String(error)}</p></div></body></html>`);
  }
  if (!code) {
    return res.status(400).send("No authorization code provided by Spotify.");
  }

  const result = await handleSpotifyCallback(String(code), String(state || ""), req);
  if (result.success) {
    const displayName = result.userProfile?.displayName || "Spotify Account";
    return res.send(`
      <html>
      <body style="background:#0f172a;color:#f8fafc;font-family:sans-serif;display:flex;justify-content:center;align-items:center;height:100vh;margin:0;">
        <div style="text-align:center;background:#1e293b;border:1px solid #1db954;border-radius:16px;padding:28px 36px;">
          <h2 style="color:#1db954;margin-top:0;">Spotify Authenticated!</h2>
          <p>Connected as <strong>${displayName.replace(/[<>&"]/g, "")}</strong>.</p>
          <p style="color:#94a3b8;font-size:13px;">This window will close automatically...</p>
          <script>
            try {
              if (window.opener) {
                window.opener.postMessage({ type: "spotify_auth_success" }, "*");
              }
            } catch (e) {}
            setTimeout(() => window.close(), 1500);
          </script>
        </div>
      </body>
      </html>
    `);
  }

  return res.status(400).send(`<html><body style="background:#0f172a;color:#f87171;font-family:sans-serif;display:flex;justify-content:center;align-items:center;height:100vh;"><div style="text-align:center;"><h2>Spotify Authentication Failed</h2><p>${String(result.error || "Unknown error")}</p></div></body></html>`);
});

app.post("/api/spotify/disconnect", (_req, res) => {
  disconnectSpotify();
  res.json({ ok: true, status: getSpotifyStatus() });
});

app.get("/api/spotify/status", (_req, res) => {
  res.json({ ok: true, ...getSpotifyStatus() });
});

app.post("/api/spotify/settings", (req, res) => {
  const status = updateSpotifySettings(req.body || {});
  res.json({ ok: true, status });
});

app.get("/api/spotify/playback", async (_req, res) => {
  try {
    const playback = await getSpotifyPlayback();
    res.json(playback || { is_playing: false });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// Slideshow Overlay Route (Dedicated OBS Browser Source)
app.get(["/slideshow", "/slideshow.html", "/banner", "/banner.html"], (_req, res) => {
  res.sendFile(path.join(__dirname, "public", "slideshow.html"));
});

// Universal Overlay Route (dynamic game loading)
app.get("/overlay", (_req, res) => {
  res.sendFile(path.join(__dirname, "public", "overlay.html"));
});

// Standalone Leaderboard Overlay Route
app.get(["/leaderboard", "/leaderboard.html"], (_req, res) => {
  res.sendFile(path.join(__dirname, "public", "leaderboard.html"));
});

// Compact Top Likers Overlay Route (TikFinity-style)
app.get(["/top-likers", "/top-likers.html", "/likers"], (_req, res) => {
  res.sendFile(path.join(__dirname, "public", "top-likers.html"));
});

// Mobile Stream Layout Route
app.get(["/mobile", "/mobile.html"], (_req, res) => {
  res.sendFile(path.join(__dirname, "public", "mobile.html"));
});

// Legacy Admin Overlay route redirects to Studio Cockpit (/)
app.get(["/admin-overlay", "/admin-overlay.html", "/host-overlay"], (_req, res) => {
  res.redirect("/");
});

// Admin / Dashboard alias
app.get(["/admin", "/admin/", "/admin.html"], (_req, res) => {
  res.sendFile(path.join(__dirname, "public", "admin.html"));
});

// Socket.IO Namespaces
const adminNSP = io.of("/admin");

function executeGameAction(gameId, action, options) {
  const result = gameRegistry.handleGameAction(gameId, action, options);
  broadcastState();

  if (action === "startRound" || action === "newRound" || action === "nextRound" || action === "prevRound" || action === "previousRound") {
    io.emit("roundStarted", gameRegistry.getPublicPayload());
    adminNSP.emit("roundStarted", gameRegistry.getAdminPayload());
  }
  return result;
}

// Socket.IO: Public / Overlay Namespace
io.on("connection", (socket) => {
  socket.emit("gameState", {
    ...gameRegistry.getPublicPayload(),
    tikfinityConnected,
    tiktokConnected: tiktokLiveStatus.connected,
    tiktokConnecting: tiktokLiveStatus.connecting,
    tiktokLiveUsername: tiktokLiveStatus.username || tiktokLiveUsername,
    tiktokLiveStreamerName: tiktokLiveStatus.nickname,
    tiktokLiveStreamerAvatar: tiktokLiveStatus.avatar,
    speechMessages: getSpeechMessages(),
    slideshowData: getSlideshowData(),
    audioSettings: currentAudioSettings,
    overlayStyle: currentOverlaySettings.style,
    overlayBg: currentOverlaySettings.bg3d
  });
  socket.emit("audioSettings", currentAudioSettings);
  socket.emit("overlayStyleChanged", { style: currentOverlaySettings.style });
  socket.emit("overlayBgChanged", { bg3d: currentOverlaySettings.bg3d });
  socket.emit("slideshowUpdated", getSlideshowData());
  socket.emit("spotifyStatus", getSpotifyStatus());
  socket.emit("spotify_sync", getSpotifySyncPayload());
  socket.emit("topLikersSettingsChanged", currentTopLikersSettings);
  socket.emit("topLikersUpdated", { topLikers: getTopLikers(10), totalLikes: totalStreamLikes, settings: currentTopLikersSettings });

  socket.on("getTopLikers", () => {
    socket.emit("topLikersUpdated", { topLikers: getTopLikers(10), totalLikes: totalStreamLikes, settings: currentTopLikersSettings });
  });

  socket.on("setTopLikersSettings", (payload) => {
    currentTopLikersSettings = sanitizeTopLikersSettings(payload);
    saveTopLikersSettings(currentTopLikersSettings);
    io.emit("topLikersSettingsChanged", currentTopLikersSettings);
    adminNSP.emit("topLikersSettingsChanged", currentTopLikersSettings);
    broadcastTopLikersNow();
  });

  socket.on("manualGuess", (code) => {
    if (code) handleIncomingGuess("Host", "Host", code);
  });

  socket.on("gameAction", ({ gameId, action, options }) => {
    executeGameAction(gameId, action, options);
  });

  // Direct socket event listeners for maximum resilience
  socket.on("startRound", (options) => executeGameAction(null, "startRound", options));
  socket.on("newRound", (options) => executeGameAction(null, "newRound", options));
  socket.on("nextRound", (options) => executeGameAction(null, "nextRound", options));
  socket.on("prevRound", (options) => executeGameAction(null, "prevRound", options));
  socket.on("reveal", () => executeGameAction(null, "reveal"));
  socket.on("togglePause", () => executeGameAction(null, "togglePause"));
  socket.on("setTime", (options) => executeGameAction(null, "setTime", options));
  socket.on("setOptions", (options) => executeGameAction(null, "setOptions", options));
  socket.on("adjustTime", (options) => executeGameAction(null, "adjustTime", options));

  socket.on("setAudioSettings", ({ volume, muted }) => {
    if (typeof volume === "number") currentAudioSettings.volume = Math.max(0, Math.min(100, Math.round(volume)));
    if (typeof muted === "boolean") currentAudioSettings.muted = !!muted;
    saveAudioSettings(currentAudioSettings);
    io.emit("audioSettings", currentAudioSettings);
    adminNSP.emit("audioSettings", currentAudioSettings);
  });

  socket.on("setOverlayStyle", ({ style }) => {
    const nextStyle = style === "3d" ? "3d" : "flat";
    currentOverlaySettings.style = nextStyle;
    saveOverlaySettings(currentOverlaySettings);
    io.emit("overlayStyleChanged", { style: nextStyle });
    adminNSP.emit("overlayStyleChanged", { style: nextStyle });
  });

  socket.on("setOverlayBg", ({ bg3d }) => {
    const nextBg = VALID_BG_3D.has(bg3d) ? bg3d : "sunflower";
    currentOverlaySettings.bg3d = nextBg;
    saveOverlaySettings(currentOverlaySettings);
    io.emit("overlayBgChanged", { bg3d: nextBg });
    adminNSP.emit("overlayBgChanged", { bg3d: nextBg });
  });

  socket.on("request_spotify_sync", () => {
    socket.emit("spotify_sync", getSpotifySyncPayload());
  });
});

// Socket.IO: Admin Namespace
adminNSP.on("connection", (socket) => {
  console.log("[Admin] Host connected to Stream Hub");
  socket.emit("gameState", {
    ...gameRegistry.getAdminPayload(),
    tikfinityConnected,
    tikfinityWsUrl: currentWsUrl,
    tiktokConnected: tiktokLiveStatus.connected,
    tiktokConnecting: tiktokLiveStatus.connecting,
    tiktokLiveUsername: tiktokLiveStatus.username || tiktokLiveUsername,
    tiktokLiveStreamerName: tiktokLiveStatus.nickname,
    tiktokLiveStreamerAvatar: tiktokLiveStatus.avatar,
    speechMessages: getSpeechMessages(),
    slideshowData: getSlideshowData(),
    audioSettings: currentAudioSettings,
    overlayStyle: currentOverlaySettings.style,
    overlayBg: currentOverlaySettings.bg3d
  });
  socket.emit("audioSettings", currentAudioSettings);
  socket.emit("overlayStyleChanged", { style: currentOverlaySettings.style });
  socket.emit("overlayBgChanged", { bg3d: currentOverlaySettings.bg3d });
  socket.emit("slideshowUpdated", getSlideshowData());
  socket.emit("spotifyStatus", getSpotifyStatus());
  socket.emit("spotify_sync", getSpotifySyncPayload());
  socket.emit("topLikersSettingsChanged", currentTopLikersSettings);
  socket.emit("topLikersUpdated", { topLikers: getTopLikers(10), totalLikes: totalStreamLikes, settings: currentTopLikersSettings });

  socket.on("getTopLikers", () => {
    socket.emit("topLikersUpdated", { topLikers: getTopLikers(10), totalLikes: totalStreamLikes, settings: currentTopLikersSettings });
  });

  socket.on("setTopLikersSettings", (payload) => {
    currentTopLikersSettings = sanitizeTopLikersSettings(payload);
    saveTopLikersSettings(currentTopLikersSettings);
    io.emit("topLikersSettingsChanged", currentTopLikersSettings);
    adminNSP.emit("topLikersSettingsChanged", currentTopLikersSettings);
    broadcastTopLikersNow();
  });

  socket.on("setAudioSettings", ({ volume, muted }) => {
    if (typeof volume === "number") currentAudioSettings.volume = Math.max(0, Math.min(100, Math.round(volume)));
    if (typeof muted === "boolean") currentAudioSettings.muted = !!muted;
    saveAudioSettings(currentAudioSettings);
    io.emit("audioSettings", currentAudioSettings);
    adminNSP.emit("audioSettings", currentAudioSettings);
  });

  socket.on("setOverlayStyle", ({ style }) => {
    const nextStyle = style === "3d" ? "3d" : "flat";
    currentOverlaySettings.style = nextStyle;
    saveOverlaySettings(currentOverlaySettings);
    io.emit("overlayStyleChanged", { style: nextStyle });
    adminNSP.emit("overlayStyleChanged", { style: nextStyle });
  });

  socket.on("setOverlayBg", ({ bg3d }) => {
    const nextBg = VALID_BG_3D.has(bg3d) ? bg3d : "sunflower";
    currentOverlaySettings.bg3d = nextBg;
    saveOverlaySettings(currentOverlaySettings);
    io.emit("overlayBgChanged", { bg3d: nextBg });
    adminNSP.emit("overlayBgChanged", { bg3d: nextBg });
  });

  socket.on("updateSpeechMessages", (payload) => {
    if (payload && Array.isArray(payload.messages)) {
      const cleanPayload = {
        cycleSeconds: typeof payload.cycleSeconds === "number" && payload.cycleSeconds > 0 ? payload.cycleSeconds : 8,
        messages: payload.messages.map((m, idx) => ({
          id: m.id || `msg-${Date.now()}-${idx}`,
          text: String(m.text || "").trim()
        })).filter((m) => m.text.length > 0)
      };
      saveSpeechMessages(cleanPayload);
      broadcastSpeechMessages(cleanPayload);
    }
  });

  socket.on("updateSlideshows", (payload) => {
    if (payload && Array.isArray(payload.slideshows)) {
      const cleanData = {
        activeId: payload.activeId || (payload.slideshows[0] ? payload.slideshows[0].id : "default-banner"),
        slideshows: payload.slideshows
      };
      saveSlideshowData(cleanData);
      broadcastSlideshowData(cleanData);
    }
  });

  socket.on("switchGame", ({ gameId }) => {
    if (gameRegistry.setActiveGame(gameId)) {
      executeGameAction(gameId, "startRound");
      io.emit("gameSwitched", { gameId, def: gameRegistry.getActiveGameDefinition() });
      adminNSP.emit("gameSwitched", { gameId, def: gameRegistry.getActiveGameDefinition() });
    }
  });

  socket.on("gameAction", ({ gameId, action, options }) => {
    executeGameAction(gameId, action, options);
  });

  socket.on("startRound", (options) => executeGameAction(null, "startRound", options));
  socket.on("newRound", (options) => executeGameAction(null, "newRound", options));
  socket.on("nextRound", (options) => executeGameAction(null, "nextRound", options));
  socket.on("prevRound", (options) => executeGameAction(null, "prevRound", options));
  socket.on("reveal", () => executeGameAction(null, "reveal"));
  socket.on("togglePause", () => executeGameAction(null, "togglePause"));
  socket.on("setTime", (options) => executeGameAction(null, "setTime", options));
  socket.on("setOptions", (options) => executeGameAction(null, "setOptions", options));
  socket.on("adjustTime", (options) => executeGameAction(null, "adjustTime", options));

  socket.on("toggleInGameLeaderboard", ({ hide }) => {
    io.emit("toggleInGameLeaderboard", { hide: !!hide });
    adminNSP.emit("toggleInGameLeaderboard", { hide: !!hide });
  });

  socket.on("simulateGuess", ({ username, nickname, message, avatar }) => {
    handleIncomingGuess(username || "TestViewer", nickname || username || "TestViewer", message, avatar || null);
  });

  socket.on("simulateLike", ({ username, nickname, avatar, likeCount }) => {
    handleIncomingLike({
      username: username || "TestLiker",
      nickname: nickname || username || "TestLiker",
      avatar: avatar || null,
      likeCount: Math.max(1, Number(likeCount) || 15)
    });
  });

  socket.on("resetTopLikers", () => {
    topLikersMap.clear();
    totalStreamLikes = 0;
    broadcastTopLikersNow();
  });

  socket.on("connectTikTok", ({ username }) => {
    if (username) {
      const cleanUser = String(username).replace(/^@/, "").trim();
      updateEnvFile("TIKTOK_USERNAME", cleanUser);
      startTikTokConnection(cleanUser);
    }
  });

  socket.on("disconnectTikTok", () => {
    disconnectTikTok();
  });

  socket.on("connectTikfinity", ({ url, port }) => {
    let targetUrl = url;
    if (port) targetUrl = `ws://localhost:${port}/`;
    if (!targetUrl) targetUrl = "ws://localhost:21213/";
    initTikFinity(targetUrl);
  });

  socket.on("disconnectTikfinity", () => {
    disconnectTikFinity();
  });

  socket.on("request_spotify_sync", () => {
    socket.emit("spotify_sync", getSpotifySyncPayload());
    socket.emit("spotifyStatus", getSpotifyStatus());
  });

  socket.on("spotify_action", async (data) => {
    if (!data || !data.action) return;
    if (data.action === "set_skin" && data.skin) {
      setSpotifySkin(data.skin);
    } else if (data.action === "skip") {
      await skipTrack("Host", true);
    } else if (data.action === "remove" && data.id) {
      await removeFromQueue(data.id, "Host", true);
    } else if (data.action === "clear_queue") {
      await clearQueue();
    } else if (data.action === "test_request" && data.query) {
      await searchAndQueueTrack(data.query, data.username || "Host", null, { isMod: true });
    }
  });
});

// Start timer loop and initial connections
startTimerLoop();
initSpotify(io);

// Note: TikFinity does NOT auto-connect on boot. Connect via the Dashboard button when needed.

if (tiktokLiveUsername) {
  startTikTokConnection(tiktokLiveUsername);
}

server.listen(PORT, () => {
  console.log(`\n=============================================================`);
  console.log(`  🌟 ALLY'S STREAM HUB IS RUNNING (Port ${PORT})`);
  console.log(`=============================================================`);
  console.log(`  🎮 Hub Dashboard   : http://localhost:${PORT}/`);
  console.log(`  📺 Universal Overlay: http://localhost:${PORT}/overlay`);
  console.log(`  🏆 Leaderboard Overlay: http://localhost:${PORT}/leaderboard`);
  console.log(`  🎵 Spotify Overlay : http://localhost:${PORT}/spotify`);
  console.log(`  🧩 Odd One Out     : http://localhost:${PORT}/games/odd-one-out/overlay.html`);
  console.log(`  💡 Think Like Ally : http://localhost:${PORT}/games/think-like-ally/overlay.html`);
  console.log(`  💜 Think & Link    : http://localhost:${PORT}/games/think-and-link/overlay.html`);
  console.log(`  🔍 Word Finder     : http://localhost:${PORT}/games/word-finder/overlay.html`);
  console.log(`  ⚔️ Ally's Chat Feud : http://localhost:${PORT}/games/crowd-says/overlay.html`);
  console.log(`  🔤 Ally's Unscramble: http://localhost:${PORT}/games/unscramble/overlay.html`);
  console.log(`  🎭 Ally's Rebus     : http://localhost:${PORT}/games/rebus/overlay.html`);
  console.log(`  🧙‍♂️ Ally's Riddles   : http://localhost:${PORT}/games/riddle/overlay.html`);
  if (tiktokLiveUsername) {
    console.log(`  🎯 TikTok Live     : @${tiktokLiveUsername}`);
  }
  console.log(`=============================================================\n`);
});
