// games/think-and-link/engine.js (ESM)
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const puzzlesPath = path.join(__dirname, "puzzles.json");

let puzzleList = [];
try {
  if (fs.existsSync(puzzlesPath)) {
    const raw = fs.readFileSync(puzzlesPath, "utf8");
    puzzleList = JSON.parse(raw);
  }
} catch (err) {
  console.warn("[ThinkAndLink] Could not load puzzles.json:", err.message);
}

// Fallback puzzle if puzzles.json is empty
const defaultPuzzles = [
  { id: "p-1", topic: "PIZZA", emoji: "🍕", category: "Food & Drink", words: ["CHEESE", "PEPPERONI", "CRUST", "TOPPING", "OVEN", "SLICE"] },
  { id: "p-2", topic: "BEACH", emoji: "🏖️", category: "Places & Travel", words: ["SAND", "SUNSHINE", "OCEAN", "TOWEL", "SEASHELL", "WAVES"] },
  { id: "p-3", topic: "CINEMA", emoji: "🍿", category: "Entertainment", words: ["POPCORN", "MOVIE", "SCREEN", "TICKET", "ACTOR", "TRAILER"] }
];

export class ThinkAndLinkEngine {
  constructor() {
    this.puzzles = puzzleList.length > 0 ? puzzleList : defaultPuzzles;
    this.currentPuzzleIndex = 0;
    this.round = 1;
    this.pointsPerWord = 4;
    this.roundDurationSec = 30;
    this.customDurationSec = null;
    this.timerRemaining = 30;
    this.isTimerActive = false;
    this.paused = false;
    this.streak = 0;

    this.topic = "PIZZA";
    this.emoji = "🍕";
    this.category = "Food & Drink";
    this.puzzleId = "p-1";

    this.slots = [];
    this.foundCount = 0;
    this.totalWords = 8;
    this.allFound = false;

    this.statusMessage = "Press START to begin Think & Link!";
    this.roundWinners = [];
    this.guesses = [];
    this.leaderboard = new Map();
    this.playedPuzzleIndices = [];
    this.activeCategoryFilter = "ALL";

    const startIdx = this.getRandomPuzzleIndex();
    this.loadPuzzleByIndex(startIdx, false);
  }

  getRandomPuzzleIndex(categoryFilter = null) {
    if (!this.puzzles || this.puzzles.length <= 1) return 0;
    const cat = (categoryFilter && categoryFilter !== "ALL") ? categoryFilter : (this.activeCategoryFilter !== "ALL" ? this.activeCategoryFilter : null);

    if (this.playedPuzzleIndices.length >= this.puzzles.length) {
      this.playedPuzzleIndices = [];
    }
    const playedSet = new Set(this.playedPuzzleIndices);
    const available = [];
    for (let i = 0; i < this.puzzles.length; i++) {
      if (cat && this.puzzles[i].category !== cat) {
        continue;
      }
      if (!playedSet.has(i) && i !== this.currentPuzzleIndex) {
        available.push(i);
      }
    }
    const pool = available.length > 0
      ? available
      : this.puzzles
          .map((p, i) => ({ p, i }))
          .filter(({ p, i }) => (!cat || p.category === cat) && i !== this.currentPuzzleIndex)
          .map(({ i }) => i);

    if (pool.length === 0) return this.currentPuzzleIndex;
    const chosen = pool[Math.floor(Math.random() * pool.length)];
    this.playedPuzzleIndices.push(chosen);
    return chosen;
  }

  generateHint(word, revealedLettersCount = 1) {
    const clean = String(word || "").trim().toUpperCase();
    if (!clean) return "_";

    const chars = clean.split("");
    const letterIndices = [];
    chars.forEach((ch, idx) => {
      if (/[A-Z0-9]/.test(ch)) {
        letterIndices.push(idx);
      }
    });

    // Leave at least the last letter hidden for viewers to guess
    const maxReveal = Math.max(1, letterIndices.length - 1);
    const countToReveal = Math.min(Math.max(1, revealedLettersCount), maxReveal);

    const revealedSet = new Set(letterIndices.slice(0, countToReveal));

    return chars
      .map((ch, idx) => {
        if (!/[A-Z0-9]/.test(ch)) return ch;
        return revealedSet.has(idx) ? ch : "_";
      })
      .join(" ");
  }

  loadPuzzleByIndex(index, startTimerNow = false) {
    if (this.puzzles.length === 0) return;
    this.currentPuzzleIndex = ((index % this.puzzles.length) + this.puzzles.length) % this.puzzles.length;
    const p = this.puzzles[this.currentPuzzleIndex];

    this.puzzleId = p.id || `p-${this.currentPuzzleIndex + 1}`;
    this.topic = p.topic || "TOPIC";
    this.emoji = p.emoji || "💜";
    this.category = p.category || "General";
    this.elapsedSeconds = 0;

    const wordList = Array.isArray(p.words) ? p.words.slice(0, 8) : [];
    while (wordList.length < 6) {
      wordList.push(`WORD${wordList.length + 1}`);
    }

    const synonymsMap = p.synonyms && typeof p.synonyms === "object" ? p.synonyms : {};
    this.slots = wordList.map((w, idx) => {
      const cleanW = String(w).trim().toUpperCase();
      const rawSyns = synonymsMap[cleanW] || synonymsMap[w] || synonymsMap[idx] || [];
      const synonyms = Array.isArray(rawSyns)
        ? rawSyns.map((s) => String(s).trim().toUpperCase()).filter(Boolean)
        : [];
      return {
        index: idx,
        word: cleanW,
        synonyms,
        revealedLetters: 1,
        hint: this.generateHint(cleanW, 1),
        revealed: false,
        missedReveal: false,
        firstSolvedAt: null,
        foundBy: null,
        winners: [],
        points: this.pointsPerWord
      };
    });

    this.foundCount = 0;
    this.totalWords = this.slots.length;
    this.allFound = false;
    this.roundWinners = [];
    if (this.customDurationSec && this.customDurationSec > 0) {
      this.roundDurationSec = this.customDurationSec;
    }
    this.timerRemaining = this.roundDurationSec;
    this.isTimerActive = startTimerNow;
    this.paused = false;
    this.statusMessage = `Topic: ${this.topic} ${this.emoji} — Guess the ${this.totalWords} words in chat!`;

    return this.getPublicPayload();
  }

  newRound(options = {}) {
    this.round++;
    this.paused = false;

    if (options && options.category) {
      this.activeCategoryFilter = options.category;
    }

    if (options && options.topic && Array.isArray(options.words) && options.words.length >= 6) {
      this.setCustomPuzzle(options);
    } else {
      this.advancePuzzle(options ? options.category : null);
    }

    const rawDur = (options && typeof options === "object") ? (options.duration ?? options.sec ?? options.seconds ?? options.time) : options;
    const durNum = parseInt(rawDur, 10);
    if (!isNaN(durNum) && durNum > 0) {
      this.customDurationSec = durNum;
      this.roundDurationSec = durNum;
    } else if (this.customDurationSec && this.customDurationSec > 0) {
      this.roundDurationSec = this.customDurationSec;
    }

    this.timerRemaining = this.roundDurationSec;
    this.isTimerActive = true;
    this.statusMessage = `Round ${this.round}: ${this.topic} ${this.emoji} — Type your guesses! 💜`;

    return this.getPublicPayload();
  }

  prevRound(options = {}) {
    this.round = Math.max(1, this.round - 1);
    this.loadPuzzleByIndex(this.currentPuzzleIndex - 1, true);
    const rawDur = (options && typeof options === "object") ? (options.duration ?? options.sec ?? options.seconds ?? options.time) : options;
    const durNum = parseInt(rawDur, 10);
    if (!isNaN(durNum) && durNum > 0) {
      this.customDurationSec = durNum;
      this.roundDurationSec = durNum;
      this.timerRemaining = this.roundDurationSec;
    }
    this.statusMessage = `Round ${this.round}: ${this.topic} ${this.emoji} — Type your guesses! 💜`;
    return this.getPublicPayload();
  }

  adjustTime(delta) {
    const raw = (delta && typeof delta === "object") ? (delta.delta ?? delta.deltaSec ?? delta.d ?? delta.sec) : delta;
    const num = parseInt(raw, 10) || 0;
    this.timerRemaining = Math.max(0, this.timerRemaining + num);
    return this.getPublicPayload();
  }

  setTime(sec) {
    const raw = (sec && typeof sec === "object") ? (sec.sec ?? sec.seconds ?? sec.duration ?? sec.time) : sec;
    const num = parseInt(raw, 10);
    if (!isNaN(num) && num > 0) {
      this.customDurationSec = num;
      this.roundDurationSec = num;
      this.timerRemaining = num;
    }
    return this.getPublicPayload();
  }

  hint() {
    let revealedExtra = false;
    this.slots.forEach((s) => {
      if (!s.revealed) {
        const nextCount = (s.revealedLetters || 1) + 1;
        const newHint = this.generateHint(s.word, nextCount);
        if (newHint !== s.hint) {
          s.revealedLetters = nextCount;
          s.hint = newHint;
          revealedExtra = true;
        }
      }
    });

    if (revealedExtra) {
      this.statusMessage = "💡 Extra letter hint revealed!";
    } else {
      // If letters are already maximally revealed, reveal the first unsolved slot completely
      const unsolved = this.slots.find((s) => !s.revealed);
      if (unsolved) {
        this.revealSlot(unsolved.index);
      } else {
        this.statusMessage = "💡 All words already revealed!";
      }
    }
    return this.getPublicPayload();
  }

  advancePuzzle(category = null) {
    const nextIdx = this.getRandomPuzzleIndex(category || this.activeCategoryFilter);
    return this.loadPuzzleByIndex(nextIdx, true);
  }

  setCategoryFilter(category) {
    const cat = typeof category === "object" && category !== null ? category.category : category;
    this.activeCategoryFilter = cat && cat !== "ALL" ? cat : "ALL";
    return this.getPublicPayload();
  }

  loadPuzzleById(id) {
    const targetId = typeof id === "object" && id !== null ? (id.id || id.puzzleId) : id;
    const idx = this.puzzles.findIndex((p) => p.id === targetId);
    if (idx !== -1) {
      return this.loadPuzzleByIndex(idx, this.isTimerActive);
    }
    return this.getPublicPayload();
  }

  setCustomPuzzle({ topic, emoji, category, words, duration, synonyms: customSynonyms }) {
    if (!topic || !words || !Array.isArray(words)) return this.getPublicPayload();

    this.topic = String(topic).trim().toUpperCase();
    this.emoji = emoji ? String(emoji).trim() : "💜";
    this.category = category ? String(category).trim() : "Custom";
    this.puzzleId = `custom-${Date.now()}`;
    this.elapsedSeconds = 0;

    const wordList = words.slice(0, 8);
    while (wordList.length < 6) {
      wordList.push(`WORD${wordList.length + 1}`);
    }

    const synonymsMap = customSynonyms && typeof customSynonyms === "object" ? customSynonyms : {};
    this.slots = wordList.map((w, idx) => {
      const cleanW = String(w).trim().toUpperCase();
      const rawSyns = synonymsMap[cleanW] || synonymsMap[w] || synonymsMap[idx] || [];
      const synonyms = Array.isArray(rawSyns)
        ? rawSyns.map((s) => String(s).trim().toUpperCase()).filter(Boolean)
        : [];
      return {
        index: idx,
        word: cleanW,
        synonyms,
        revealedLetters: 1,
        hint: this.generateHint(cleanW, 1),
        revealed: false,
        missedReveal: false,
        firstSolvedAt: null,
        foundBy: null,
        winners: [],
        points: this.pointsPerWord
      };
    });

    this.foundCount = 0;
    this.totalWords = this.slots.length;
    this.allFound = false;
    this.roundWinners = [];
    if (duration && Number(duration) > 0) {
      this.roundDurationSec = Number(duration);
    }
    this.timerRemaining = this.roundDurationSec;
    this.isTimerActive = true;
    this.statusMessage = `Custom Topic: ${this.topic} ${this.emoji}`;

    return this.getPublicPayload();
  }

  startTimer(seconds = null) {
    const raw = (seconds && typeof seconds === "object") ? (seconds.sec ?? seconds.seconds ?? seconds.duration ?? seconds.time) : seconds;
    const s = parseInt(raw, 10);
    if (!isNaN(s) && s > 0) {
      this.customDurationSec = s;
      this.roundDurationSec = s;
    } else if (this.customDurationSec && this.customDurationSec > 0) {
      this.roundDurationSec = this.customDurationSec;
    }
    this.timerRemaining = this.roundDurationSec;
    this.isTimerActive = true;
    this.paused = false;
    this.statusMessage = `Timer Started (${this.timerRemaining}s)! Guess ${this.totalWords} associated words!`;
    return this.getPublicPayload();
  }

  stopTimer() {
    this.isTimerActive = false;
    this.paused = true;
    this.statusMessage = "Timer paused";
    return this.getPublicPayload();
  }

  revealSlot(slotIndex) {
    const idx = parseInt(slotIndex, 10);
    if (idx >= 0 && idx < this.slots.length) {
      const slot = this.slots[idx];
      if (!slot.revealed) {
        slot.revealed = true;
        this.foundCount++;
        if (this.foundCount >= this.totalWords) {
          this.allFound = true;
          this.isTimerActive = false;
          this.streak++;
          this.statusMessage = `🎉 All ${this.totalWords} words found! Community streak: 🔥 ${this.streak}`;
        } else {
          this.statusMessage = `Revealed: "${slot.word}" (${this.foundCount}/${this.totalWords})`;
        }
      }
    }
    return this.getPublicPayload();
  }

  reveal() {
    // Reveal all remaining unrevealed slots
    this.slots.forEach((s) => {
      if (!s.revealed) {
        s.revealed = true;
        if (!s.foundBy && (!s.winners || s.winners.length === 0)) {
          s.missedReveal = true;
        }
      }
    });
    this.isTimerActive = false;
    this.statusMessage = `All words revealed for "${this.topic}"`;
    return this.getPublicPayload();
  }

  hideAnswer() {
    // Re-hide all slots that weren't found by viewers
    this.slots.forEach((s) => {
      if (!s.foundBy) {
        s.revealed = false;
      }
    });
    this.statusMessage = "Unsolved words hidden";
    return this.getPublicPayload();
  }

  setPaused(pause) {
    this.paused = !!pause;
    return this.getPublicPayload();
  }

  tick() {
    if (!this.isTimerActive || this.paused) return { changed: false, timeExpired: false };
    this.elapsedSeconds = (this.elapsedSeconds || 0) + 1;
    this.timerRemaining--;

    // Start revealing letters of unsolved words after 5 seconds:
    // At elapsedSeconds = 5, reveal 2nd letter.
    // Every 4 seconds afterwards (9s, 13s, 17s, 21s, etc.), reveal an additional letter!
    if (this.elapsedSeconds >= 5 && (this.elapsedSeconds - 5) % 4 === 0) {
      this.slots.forEach((s) => {
        if (!s.revealed) {
          s.revealedLetters = (s.revealedLetters || 1) + 1;
          s.hint = this.generateHint(s.word, s.revealedLetters);
        }
      });
    }

    if (this.timerRemaining <= 0) {
      this.timerRemaining = 0;
      this.isTimerActive = false;

      // Reveal all remaining words on time expiration
      this.slots.forEach((s) => {
        s.revealed = true;
      });

      const wasPerfect = this.foundCount === this.totalWords;
      if (!wasPerfect) {
        this.streak = 0; // reset streak if puzzle not completed
        this.statusMessage = `⏰ Time's up! Found ${this.foundCount}/${this.totalWords} words.`;
      } else {
        this.statusMessage = `⏰ Time's up! Perfect round! Streak: 🔥 ${this.streak}`;
      }

      return {
        changed: true,
        timeExpired: true,
        hadWinners: this.roundWinners.length > 0,
        allFound: this.allFound,
        foundCount: this.foundCount,
        streak: this.streak,
        roundWinners: this.roundWinners,
        target: this.topic
      };
    }

    return { changed: true, timeExpired: false };
  }

  normalizeString(str) {
    return String(str || "")
      .toLowerCase()
      .replace(/[^a-z0-9]/g, "")
      .trim();
  }

  singularize(word) {
    const w = String(word || "").toLowerCase();
    if (w.length < 4) return w;
    if (w.endsWith("ies") && w.length >= 5) return w.slice(0, -3) + "y";
    if (/(ches|shes|xes|zes|oes)$/.test(w) && w.length >= 5) return w.slice(0, -2);
    if (w.endsWith("s") && !w.endsWith("ss") && !w.endsWith("us") && !w.endsWith("is")) return w.slice(0, -1);
    return w;
  }

  levenshtein(a, b) {
    if (a === b) return 0;
    if (!a.length) return b.length;
    if (!b.length) return a.length;
    if (Math.abs(a.length - b.length) > 1) return 2; // Fast exit for >1 edit
    const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      let curr = [i];
      for (let j = 1; j <= b.length; j++) {
        const cost = a[i - 1] === b[j - 1] ? 0 : 1;
        curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
      }
      for (let j = 0; j <= b.length; j++) prev[j] = curr[j];
    }
    return prev[b.length];
  }

  matchesCandidate(cleanMsg, normGuess, tokens, targetWord) {
    const normTarget = this.normalizeString(targetWord);
    if (!normTarget) return false;

    const singTarget = this.singularize(normTarget);
    const singGuess = this.singularize(normGuess);

    // 1. Exact or singular/plural match on full guess
    if (normGuess === normTarget || singGuess === singTarget) return true;

    // 2. Whole-word token match (and bigram match for compound/spaced answers)
    for (let i = 0; i < tokens.length; i++) {
      const tok = tokens[i];
      const singTok = this.singularize(tok);
      if (tok === normTarget || singTok === singTarget) return true;
      if (normTarget.length >= 5 && this.levenshtein(tok, normTarget) <= 1) return true;
      if (singTarget.length >= 5 && this.levenshtein(singTok, singTarget) <= 1) return true;

      if (i + 1 < tokens.length) {
        const bigram = tok + tokens[i + 1];
        const singBigram = this.singularize(bigram);
        if (bigram === normTarget || singBigram === singTarget) return true;
        if (normTarget.length >= 5 && this.levenshtein(bigram, normTarget) <= 1) return true;
      }
    }

    // 3. Typo tolerance on full normalized guess (only for words >= 5 chars)
    if (normTarget.length >= 5 && this.levenshtein(normGuess, normTarget) <= 1) return true;
    if (singTarget.length >= 5 && this.levenshtein(singGuess, singTarget) <= 1) return true;

    // 4. Substring match ONLY for longer words (>= 5 chars) to prevent "tired" matching "RED"
    if (normTarget.length >= 5 && normGuess.includes(normTarget)) return true;

    return false;
  }

  processGuess(user, nickname, message, avatar = null) {
    const cleanUser = user || "viewer";
    const cleanNick = nickname || cleanUser;
    const cleanMsg = String(message || "").trim();
    if (!cleanMsg) return { valid: false };

    const normGuess = this.normalizeString(cleanMsg);
    if (!normGuess) return { valid: false };

    const tokens = cleanMsg
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter(Boolean);

    const now = Date.now();
    const userKey = cleanUser.toLowerCase();

    // 1. Find any unrevealed slot that matches (exact, plural, 1-letter typo, or synonym)
    let matchedSlotIndex = -1;
    let isSecondaryWinner = false;
    if (this.isTimerActive) {
      for (let i = 0; i < this.slots.length; i++) {
        const slot = this.slots[i];
        if (!slot.revealed) {
          const candidates = [slot.word, ...(Array.isArray(slot.synonyms) ? slot.synonyms : [])];
          if (candidates.some((cand) => this.matchesCandidate(cleanMsg, normGuess, tokens, cand))) {
            matchedSlotIndex = i;
            break;
          }
        }
      }
    }

    // 2. Multi-winner 5-second grace window (up to 6 unique viewers per word)
    if (matchedSlotIndex === -1) {
      for (let i = 0; i < this.slots.length; i++) {
        const slot = this.slots[i];
        if (slot.revealed && !slot.missedReveal && slot.firstSolvedAt && (now - slot.firstSolvedAt <= 5000)) {
          if (!Array.isArray(slot.winners)) slot.winners = slot.foundBy ? [slot.foundBy] : [];
          const alreadyWonSlot = slot.winners.some((w) => String(w.user || "").toLowerCase() === userKey);
          if (!alreadyWonSlot && slot.winners.length < 6) {
            const candidates = [slot.word, ...(Array.isArray(slot.synonyms) ? slot.synonyms : [])];
            if (candidates.some((cand) => this.matchesCandidate(cleanMsg, normGuess, tokens, cand))) {
              matchedSlotIndex = i;
              isSecondaryWinner = true;
              break;
            }
          }
        }
      }
    }

    const isCorrect = matchedSlotIndex !== -1;

    const guessItem = {
      id: `${now}-${Math.random().toString(36).slice(2, 6)}`,
      user: cleanUser,
      nickname: cleanNick,
      avatar: avatar || null,
      code: cleanMsg,
      message: cleanMsg,
      isCorrect,
      timestamp: now
    };

    this.guesses.unshift(guessItem);
    if (this.guesses.length > 100) this.guesses.pop();

    if (isCorrect) {
      const slot = this.slots[matchedSlotIndex];
      const pointsAwarded = this.pointsPerWord;
      if (!Array.isArray(slot.winners)) slot.winners = [];

      if (!isSecondaryWinner) {
        slot.revealed = true;
        slot.missedReveal = false;
        slot.firstSolvedAt = now;
        this.foundCount++;
      }

      const winnerData = {
        user: cleanUser,
        nickname: cleanNick,
        avatar: avatar || null,
        pic: avatar || null,
        code: slot.word,
        word: slot.word,
        slotIndex: matchedSlotIndex,
        place: isSecondaryWinner ? slot.winners.length + 1 : this.foundCount,
        points: pointsAwarded,
        timestamp: now
      };

      if (!slot.foundBy) slot.foundBy = winnerData;
      slot.winners.push(winnerData);
      this.roundWinners.push(winnerData);

      // Update community leaderboard
      const existing = this.leaderboard.get(userKey) || {
        user: cleanUser,
        nickname: cleanNick,
        avatar: avatar || null,
        score: 0,
        wordsFound: 0,
        puzzlesCleared: 0
      };
      existing.user = cleanUser;
      existing.nickname = cleanNick;
      if (avatar) existing.avatar = avatar;
      existing.score += pointsAwarded;
      existing.wordsFound += 1;
      existing.lastWonAt = now;

      const justCompletedRound = !isSecondaryWinner && this.foundCount >= this.totalWords;
      if (justCompletedRound) {
        this.allFound = true;
        this.isTimerActive = false;
        this.streak++;
        existing.puzzlesCleared += 1;
        this.statusMessage = `🎉 All ${this.totalWords} words found! Last word "${slot.word}" by @${cleanNick}! Streak: 🔥 ${this.streak}`;
      } else if (!isSecondaryWinner) {
        this.statusMessage = `🎯 @${cleanNick} found "${slot.word}"! (+${pointsAwarded}💜) [${this.foundCount}/${this.totalWords}]`;
      } else {
        this.statusMessage = `⚡ @${cleanNick} also got "${slot.word}"! (+${pointsAwarded}💜)`;
      }

      this.leaderboard.set(userKey, existing);

      return {
        valid: true,
        isCorrect: true,
        isSecondaryWinner,
        slotIndex: matchedSlotIndex,
        word: slot.word,
        winner: winnerData,
        place: this.foundCount,
        foundCount: this.foundCount,
        totalWords: this.totalWords,
        allFound: justCompletedRound,
        roundComplete: justCompletedRound,
        streak: this.streak,
        newStreak: this.streak,
        points: pointsAwarded,
        roundWinners: this.roundWinners,
        guessItem
      };
    }

    return {
      valid: true,
      isCorrect: false,
      guessItem
    };
  }

  getLeaderboard(limit = 10) {
    return Array.from(this.leaderboard.values())
      .sort((a, b) => b.score - a.score || b.wordsFound - a.wordsFound || a.lastWonAt - b.lastWonAt)
      .slice(0, limit);
  }

  resetLeaderboard() {
    this.leaderboard.clear();
  }

  resetGame() {
    this.round = 1;
    this.streak = 0;
    this.playedPuzzleIndices = [];
    this.roundWinners = [];
    this.guesses = [];
    const startIdx = this.getRandomPuzzleIndex();
    this.loadPuzzleByIndex(startIdx, false);
    return this.getPublicPayload();
  }

  getPuzzlesList() {
    return this.puzzles.map((p, idx) => ({
      index: idx,
      id: p.id,
      topic: p.topic,
      emoji: p.emoji,
      category: p.category,
      words: p.words
    }));
  }

  getPublicPayload() {
    return {
      gameId: "think-and-link",
      round: this.round,
      topic: this.topic,
      emoji: this.emoji,
      category: this.category,
      puzzleId: this.puzzleId,
      activeCategoryFilter: this.activeCategoryFilter || "ALL",
      slots: this.slots.map((s) => ({
        index: s.index,
        hint: s.hint,
        revealed: s.revealed,
        missedReveal: !!s.missedReveal,
        firstSolvedAt: s.firstSolvedAt || null,
        word: s.revealed ? s.word : null,
        foundBy: s.foundBy,
        winners: Array.isArray(s.winners) ? s.winners : (s.foundBy ? [s.foundBy] : []),
        points: s.points
      })),
      foundCount: this.foundCount,
      totalWords: this.totalWords,
      allFound: this.allFound,
      streak: this.streak,
      time: this.timerRemaining,
      timerRemaining: this.timerRemaining,
      roundDurationSec: this.roundDurationSec,
      customDurationSec: this.customDurationSec || this.roundDurationSec,
      isTimerActive: this.isTimerActive,
      paused: this.paused,
      pointsPerWord: this.pointsPerWord,
      roundWinners: this.roundWinners,
      statusMessage: this.statusMessage,
      leaderboard: this.getLeaderboard(5)
    };
  }

  getAdminPayload() {
    return {
      ...this.getPublicPayload(),
      secretSlots: this.slots,
      puzzles: this.getPuzzlesList(),
      guesses: this.guesses.slice(0, 30),
      leaderboard: this.getLeaderboard(15)
    };
  }
}
