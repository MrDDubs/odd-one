// providers/tiktok.js (ESM)
import { TikTokLiveConnection } from "tiktok-live-connector";

/**
 * Connect to a TikTok LIVE stream directly using TikTokLiveConnection.
 *
 * @param {Object} options
 * @param {string} options.username - TikTok username (without @ or with @)
 * @param {Function} options.onChat - Callback receiving ({ username, nickname, text, avatar, isSubscriber, msgId, raw })
 * @param {Function} [options.onLike] - Callback receiving ({ username, nickname, avatar, likeCount, totalLikeCount, raw })
 * @param {Function} [options.onLog] - Callback for logging messages
 * @param {Function} [options.onStatusChange] - Callback receiving ({ connected, connecting, nickname, avatar, username })
 * @returns {Object} Control handle with disconnect(), reconnect(), getStreamerInfo()
 */
export function connectTikTokLive({ username, onChat, onLike, onLog, onStatusChange }) {
  const cleanUsername = String(username || "").replace(/^@/, "").trim();
  let tiktokConn = null;
  let isClosedExplicitly = false;
  let reconnectTimer = null;
  const processedMessageIds = new Set();
  const processedLikeIds = new Set();

  let streamerNickname = "";
  let streamerAvatar = "";
  let currentRoomId = "";

  const log = (msg) => {
    if (onLog) onLog(msg);
    else console.log(`[TikTok] ${msg}`);
  };

  const notifyStatus = (connected, connecting = false) => {
    if (isClosedExplicitly && (connected || connecting)) return;
    onStatusChange?.({
      connected: isClosedExplicitly ? false : connected,
      connecting: isClosedExplicitly ? false : connecting,
      nickname: (connected && !isClosedExplicitly) ? (streamerNickname || cleanUsername) : "",
      avatar: (connected && !isClosedExplicitly) ? streamerAvatar : "",
      username: isClosedExplicitly ? "" : cleanUsername,
      roomId: (connected && !isClosedExplicitly) ? currentRoomId : ""
    });
  };

  const connect = async () => {
    if (isClosedExplicitly || !cleanUsername) return;

    if (tiktokConn) {
      try {
        tiktokConn.disconnect();
      } catch {}
      tiktokConn = null;
    }

    notifyStatus(false, true);
    log(`Connecting directly to @${cleanUsername}...`);

    try {
      tiktokConn = new TikTokLiveConnection(cleanUsername, {
        processInitialData: true,
        fetchRoomInfoOnConnect: true,
        enableExtendedGiftInfo: false
      });

      const state = await tiktokConn.connect();
      if (isClosedExplicitly) {
        try {
          tiktokConn.disconnect();
        } catch {}
        tiktokConn = null;
        return;
      }
      currentRoomId = String(state?.roomId || "");
      log(`Connected to room ID: ${currentRoomId || "unknown"}`);

      // Extract streamer information
      const rawRoomInfo = state?.roomInfo || tiktokConn.roomInfo;
      const owner = rawRoomInfo ? (rawRoomInfo.owner || (rawRoomInfo.data && rawRoomInfo.data.owner)) : null;

      if (owner) {
        streamerNickname = owner.nickname || owner.display_id || cleanUsername;
        streamerAvatar =
          owner.profilePictureUrl ||
          owner.avatarUrl ||
          (owner.avatar_thumb && owner.avatar_thumb.url_list && owner.avatar_thumb.url_list[0]) ||
          (owner.avatar_medium && owner.avatar_medium.url_list && owner.avatar_medium.url_list[0]) ||
          (owner.avatar_large && owner.avatar_large.url_list && owner.avatar_large.url_list[0]) ||
          "";
      } else {
        streamerNickname = cleanUsername;
        streamerAvatar = "";
      }

      notifyStatus(true, false);

      // Listen for chat messages
      tiktokConn.on("chat", (data) => {
        if (!data) return;

        // Deduplicate messages
        const msgId = data.msgId || data.createTime;
        if (msgId) {
          if (processedMessageIds.has(msgId)) return;
          processedMessageIds.add(msgId);
          if (processedMessageIds.size > 500) {
            const firstKey = processedMessageIds.values().next().value;
            processedMessageIds.delete(firstKey);
          }
        }

        const user = data.user || {};
        const chatText = String(data.comment || data.content || data.text || "").trim();
        if (!chatText) return;

        const avatarUrl =
          user.profilePictureUrl ||
          user.avatarUrl ||
          (user.avatarThumb && user.avatarThumb.urlList && user.avatarThumb.urlList[0]) ||
          (user.avatarMedium && user.avatarMedium.urlList && user.avatarMedium.urlList[0]) ||
          (user.avatarLarge && user.avatarLarge.urlList && user.avatarLarge.urlList[0]) ||
          (data.avatarThumb && data.avatarThumb.urlList && data.avatarThumb.urlList[0]) ||
          "";

        const chatPayload = {
          username: String(
            user.displayId ||
            user.uniqueId ||
            data.displayId ||
            data.uniqueId ||
            user.id ||
            data.userId ||
            user.nickname ||
            "viewer"
          ).trim(),
          nickname: String(
            user.nickname ||
            data.nickname ||
            user.displayId ||
            user.uniqueId ||
            data.displayId ||
            data.uniqueId ||
            "Viewer"
          ).trim(),
          text: chatText,
          avatar: avatarUrl || null,
          isSubscriber: !!(data.isSubscriber || user.isSubscriber),
          msgId,
          raw: data
        };

        log(`[Chat Received] @${chatPayload.nickname} (${chatPayload.username}): "${chatPayload.text}"`);
        onChat?.(chatPayload);
      });

      // Listen for like bursts (with msgId deduplication & stable userId)
      tiktokConn.on("like", (data) => {
        if (!data || !onLike) return;

        const likeMsgId = data.msgId || data.common?.msgId;
        if (likeMsgId) {
          if (processedLikeIds.has(likeMsgId)) return;
          processedLikeIds.add(likeMsgId);
          if (processedLikeIds.size > 500) {
            const firstKey = processedLikeIds.values().next().value;
            processedLikeIds.delete(firstKey);
          }
        }

        const user = data.user || {};
        const avatarUrl =
          user.profilePictureUrl ||
          user.avatarUrl ||
          (user.avatarThumb && user.avatarThumb.urlList && user.avatarThumb.urlList[0]) ||
          (user.avatarMedium && user.avatarMedium.urlList && user.avatarMedium.urlList[0]) ||
          (user.avatarLarge && user.avatarLarge.urlList && user.avatarLarge.urlList[0]) ||
          (data.avatarThumb && data.avatarThumb.urlList && data.avatarThumb.urlList[0]) ||
          "";

        const userId = String(user.userId || user.id || data.userId || "").trim();
        const likerUsername = String(
          user.displayId ||
          user.uniqueId ||
          data.displayId ||
          data.uniqueId ||
          userId ||
          user.nickname ||
          "viewer"
        ).trim();

        const likerNickname = String(
          user.nickname ||
          data.nickname ||
          likerUsername ||
          "Viewer"
        ).trim();

        const rawLikeCount = parseInt(data.count ?? data.likeCount, 10);
        const safeLikeCount = Number.isFinite(rawLikeCount) && rawLikeCount > 0
          ? Math.min(500, rawLikeCount)
          : 1;

        const rawTotalLikes = Number(data.total ?? data.totalLikeCount ?? 0);

        onLike({
          userId: userId || null,
          username: likerUsername,
          nickname: likerNickname,
          avatar: avatarUrl || null,
          likeCount: safeLikeCount,
          totalLikeCount: Number.isFinite(rawTotalLikes) ? rawTotalLikes : 0,
          raw: data
        });
      });

      // Handle stream disconnection
      tiktokConn.on("disconnected", () => {
        log("Stream disconnected.");
        tiktokConn = null;
        streamerNickname = "";
        streamerAvatar = "";

        if (!isClosedExplicitly && cleanUsername) {
          log("Will attempt auto-reconnect in 5s...");
          notifyStatus(false, true); // Keep connecting: true while auto-reconnecting
          scheduleReconnect(5000);
        } else {
          notifyStatus(false, false);
        }
      });

      // Handle stream errors
      tiktokConn.on("error", (err) => {
        log(`Connection error: ${err?.message || err}`);
      });

    } catch (err) {
      log(`Failed to connect to @${cleanUsername}: ${err.message || err}`);
      tiktokConn = null;
      streamerNickname = "";
      streamerAvatar = "";

      if (!isClosedExplicitly && cleanUsername) {
        log("Retrying connection in 5s...");
        notifyStatus(false, true); // Keep connecting: true while retrying
        scheduleReconnect(5000);
      } else {
        notifyStatus(false, false);
      }
    }
  };

  const scheduleReconnect = (delayMs = 5000) => {
    if (isClosedExplicitly) return;
    clearTimeout(reconnectTimer);
    reconnectTimer = setTimeout(connect, delayMs);
  };

  // Start initial connection
  connect();

  return {
    disconnect: () => {
      isClosedExplicitly = true;
      clearTimeout(reconnectTimer);
      if (tiktokConn) {
        try {
          tiktokConn.disconnect();
        } catch {}
        tiktokConn = null;
      }
      streamerNickname = "";
      streamerAvatar = "";
      notifyStatus(false, false);
    },
    reconnect: () => {
      isClosedExplicitly = false;
      clearTimeout(reconnectTimer);
      connect();
    },
    getStreamerInfo: () => ({
      username: cleanUsername,
      nickname: streamerNickname,
      avatar: streamerAvatar
    })
  };
}

/**
 * Fetch streamer avatar preview for a username without opening an ongoing stream.
 */
export async function fetchTikTokAvatar(username) {
  const cleanUsername = String(username || "").replace(/^@/, "").trim();
  if (!cleanUsername) return "";

  let conn = null;
  try {
    conn = new TikTokLiveConnection(cleanUsername, {
      processInitialData: false,
      fetchRoomInfoOnConnect: true,
      enableExtendedGiftInfo: false
    });

    await conn.connect();
    const rawRoomInfo = conn.roomInfo || (conn.getState && conn.getState() ? conn.getState().roomInfo : null);
    const owner = rawRoomInfo ? (rawRoomInfo.owner || (rawRoomInfo.data && rawRoomInfo.data.owner)) : null;

    let avatarUrl = "";
    if (owner) {
      avatarUrl =
        owner.profilePictureUrl ||
        owner.avatarUrl ||
        (owner.avatar_thumb && owner.avatar_thumb.url_list && owner.avatar_thumb.url_list[0]) ||
        (owner.avatar_medium && owner.avatar_medium.url_list && owner.avatar_medium.url_list[0]) ||
        (owner.avatar_large && owner.avatar_large.url_list && owner.avatar_large.url_list[0]) ||
        "";
    }

    try {
      conn.disconnect();
    } catch {}
    return avatarUrl;
  } catch {
    if (conn) {
      try {
        conn.disconnect();
      } catch {}
    }
    return "";
  }
}
