// public/hub-legacy-panels.js - Legacy Sidebar Panels for Studio Cockpit (ESM)

const GAME_CARD_IDS = {
  "odd-one-out": "oddOneOutSettingsCard",
  "think-and-link": "thinkAndLinkSettingsCard",
  "word-finder": "wordFinderSettingsCard",
  "think-like-ally": "thinkLikeAllySettingsCard",
  "crowd-says": "crowdSaysSettingsCard",
  "unscramble": "unscrambleSettingsCard",
  "rebus": "rebusSettingsCard",
  "riddle": "riddleSettingsCard"
};

const TAL_CATEGORY_ICONS = {
  "Gaming": "🎮", "Pop Culture": "🎬", "Food & Drink": "🍕", "Sports": "🏆",
  "Travel": "✈️", "Nature": "🌿", "Science": "🔬", "Everyday": "🏠",
  "Music": "🎵", "Entertainment": "🍿", "Hobbies": "🎨", "Professions": "💼",
  "Technology": "💻", "Celebration": "🎉", "History": "🏛️", "Outdoors": "🏕️",
  "Home": "🛋️", "Shopping": "🛍️", "Animation": "📺", "Lifestyle": "✨",
  "Pets": "🐾", "Social Media": "📱", "Anime": "🎌", "Mystery": "🔍",
  "Adventure": "🗺️", "Education": "📚", "Seasons": "🍂", "Fantasy": "🧙"
};

/**
 * Initialize all legacy sidebar cards (per-game settings, speech bubble manager,
 * and test guess simulator) inside the Studio Cockpit.
 */
export function initLegacySidebarPanels({ socket, sendGameAction, showToast, esc, getCurrentGameState }) {
  function updateCardVisibility(gameId) {
    Object.entries(GAME_CARD_IDS).forEach(([id, elId]) => {
      const el = document.getElementById(elId);
      if (el) el.style.display = id === gameId ? "flex" : "none";
    });
  }

  // ------------------------------------------------------------------------
  // 1. Odd One Out Settings
  // ------------------------------------------------------------------------
  const btnApplySettings = document.getElementById("btnApplySettings");
  btnApplySettings?.addEventListener("click", () => {
    const selectCategory = document.getElementById("selectCategory");
    const selectLevel = document.getElementById("selectLevel");
    const cat = selectCategory ? selectCategory.value : "random";
    const lvlVal = selectLevel ? selectLevel.value : "auto";
    const opts = {};
    if (cat !== "random") opts.category = cat;
    if (lvlVal === "auto") {
      opts.autoLevel = true;
    } else {
      opts.autoLevel = false;
      opts.level = parseInt(lvlVal, 10);
    }
    sendGameAction("setOptions", opts);
    showToast("✅ Settings Applied!");
  });

  // ------------------------------------------------------------------------
  // 2. Think & Link Settings
  // ------------------------------------------------------------------------
  const talCatFilter = document.getElementById("talOverlayCategoryFilter");
  const talSearch = document.getElementById("talOverlaySearchInput");
  const talClear = document.getElementById("talOverlayBtnClearSearch");
  const talSelect = document.getElementById("talOverlayPuzzleSelect");
  const talCountText = document.getElementById("talOverlayFilteredCountText");
  const talBadge = document.getElementById("talOverlayPuzzleCountBadge");
  const talBtnLoad = document.getElementById("talOverlayBtnLoadPuzzle");
  const talBtnRandom = document.getElementById("talOverlayBtnRandomPuzzle");

  let talPuzzles = [];
  let talCatsInit = false;
  let talFiltered = [];

  function initTalPuzzles(puzzles) {
    if (!Array.isArray(puzzles) || !puzzles.length) return;
    talPuzzles = puzzles;
    if (!talCatsInit && talCatFilter) {
      const counts = new Map();
      talPuzzles.forEach((p) => counts.set(p.category || "General", (counts.get(p.category || "General") || 0) + 1));
      const sorted = Array.from(counts.entries()).sort((a, b) => b[1] - a[1]);
      talCatFilter.innerHTML = `<option value="ALL">🌟 All Categories (${talPuzzles.length})</option>` +
        sorted.map(([c, n]) => `<option value="${esc(c)}">${TAL_CATEGORY_ICONS[c] || "📁"} ${esc(c)} (${n})</option>`).join("");
      talCatsInit = true;
    }
    renderTal();
  }

  function renderTal() {
    if (!talPuzzles.length || !talSelect) return;
    const cat = talCatFilter ? talCatFilter.value : "ALL";
    const q = (talSearch?.value || "").trim().toLowerCase();
    talFiltered = talPuzzles.filter((p) => {
      if (cat !== "ALL" && p.category !== cat) return false;
      if (!q) return true;
      return (p.topic || "").toLowerCase().includes(q) ||
        (p.category || "").toLowerCase().includes(q) ||
        (Array.isArray(p.words) && p.words.some((w) => String(w).toLowerCase().includes(q)));
    });
    if (talCountText) talCountText.textContent = `${talFiltered.length} available`;
    if (talBadge) talBadge.textContent = cat === "ALL" && !q ? `${talPuzzles.length} Topics` : `${talFiltered.length} Match${talFiltered.length === 1 ? "" : "es"}`;
    if (!talFiltered.length) {
      talSelect.innerHTML = `<option value="">No matching topics found</option>`;
    } else {
      talSelect.innerHTML = talFiltered.map((p) => `<option value="${esc(p.id)}">${p.emoji || "💜"} ${esc(p.topic)} — [${esc(p.category)}] (${(p.words || []).map(esc).join(", ")})</option>`).join("");
      const st = getCurrentGameState();
      if (st?.puzzleId && talFiltered.some((p) => p.id === st.puzzleId)) talSelect.value = st.puzzleId;
    }
    if (talClear) talClear.style.display = q ? "flex" : "none";
  }

  talCatFilter?.addEventListener("change", () => {
    renderTal();
    sendGameAction("setCategoryFilter", talCatFilter.value);
    showToast(talCatFilter.value === "ALL" ? "All Categories Shown" : `Category: ${talCatFilter.value}`);
  });
  talSearch?.addEventListener("input", renderTal);
  talClear?.addEventListener("click", () => { if (talSearch) talSearch.value = ""; renderTal(); talSearch?.focus(); });
  talBtnLoad?.addEventListener("click", () => {
    const id = talSelect?.value;
    if (id) { sendGameAction("loadPuzzleById", id); showToast(`Loaded topic ${id}`); }
  });
  talBtnRandom?.addEventListener("click", () => {
    const pool = talFiltered.length ? talFiltered : talPuzzles;
    if (!pool.length) return;
    const rand = pool[Math.floor(Math.random() * pool.length)];
    if (rand?.id) {
      if (talSelect) talSelect.value = rand.id;
      sendGameAction("loadPuzzleById", rand.id);
      showToast(`Loaded Random: ${rand.emoji || "💜"} ${rand.topic}`);
    }
  });
  fetch("/games/think-and-link/puzzles.json").then((r) => r.json()).then((d) => Array.isArray(d) && initTalPuzzles(d)).catch(() => {});

  // ------------------------------------------------------------------------
  // 3. Word Finder Settings
  // ------------------------------------------------------------------------
  const wfGridSize = document.getElementById("wfOverlayGridSize");
  const wfAllowSingleCoord = document.getElementById("wfOverlayAllowSingleCoord");
  const wfCatFilter = document.getElementById("wfOverlayCategoryFilter");
  const wfSearch = document.getElementById("wfOverlaySearchInput");
  const wfClear = document.getElementById("wfOverlayBtnClearSearch");
  const wfSelect = document.getElementById("wfOverlayPuzzleSelect");
  const wfCountText = document.getElementById("wfOverlayFilteredCountText");
  const wfBadge = document.getElementById("wfOverlayPuzzleCountBadge");
  const wfBtnLoad = document.getElementById("wfOverlayBtnLoadPuzzle");
  const wfBtnRandom = document.getElementById("wfOverlayBtnRandomPuzzle");

  let wfPuzzles = [];
  let wfCatsInit = false;
  let wfFiltered = [];

  function initWfPuzzles(puzzles) {
    if (!Array.isArray(puzzles) || !puzzles.length) return;
    wfPuzzles = puzzles;
    if (!wfCatsInit && wfCatFilter) {
      const counts = new Map();
      wfPuzzles.forEach((p) => counts.set(p.category || "General", (counts.get(p.category || "General") || 0) + 1));
      const sorted = Array.from(counts.entries()).sort((a, b) => b[1] - a[1]);
      wfCatFilter.innerHTML = `<option value="ALL">🌟 All Categories (${wfPuzzles.length})</option>` +
        sorted.map(([c, n]) => `<option value="${esc(c)}">📁 ${esc(c)} (${n})</option>`).join("");
      wfCatsInit = true;
    }
    renderWf();
  }

  function renderWf() {
    if (!wfPuzzles.length || !wfSelect) return;
    const cat = wfCatFilter ? wfCatFilter.value : "ALL";
    const q = (wfSearch?.value || "").trim().toLowerCase();
    wfFiltered = wfPuzzles.filter((p) => {
      if (cat !== "ALL" && p.category !== cat) return false;
      if (!q) return true;
      return (p.topic || "").toLowerCase().includes(q) ||
        (p.category || "").toLowerCase().includes(q) ||
        (Array.isArray(p.words) && p.words.some((w) => String(w.word || w).toLowerCase().includes(q)));
    });
    if (wfCountText) wfCountText.textContent = `${wfFiltered.length} available`;
    if (wfBadge) wfBadge.textContent = cat === "ALL" && !q ? `${wfPuzzles.length} Puzzles` : `${wfFiltered.length} Match${wfFiltered.length === 1 ? "" : "es"}`;
    if (!wfFiltered.length) {
      wfSelect.innerHTML = `<option value="">No matching puzzles found</option>`;
    } else {
      wfSelect.innerHTML = wfFiltered.map((p) => `<option value="${esc(p.id)}">${p.emoji || "🔍"} ${esc(p.topic)} — [${esc(p.category)}] (${(p.words || []).length || 6} words)</option>`).join("");
      const st = getCurrentGameState();
      if (st?.puzzleId && wfFiltered.some((p) => p.id === st.puzzleId)) wfSelect.value = st.puzzleId;
    }
    if (wfClear) wfClear.style.display = q ? "flex" : "none";
  }

  wfGridSize?.addEventListener("change", () => {
    const size = parseInt(wfGridSize.value, 10);
    sendGameAction("setGridSize", { size });
    showToast(`📐 Word Finder grid size set to ${size}x${size}!`);
  });
  wfAllowSingleCoord?.addEventListener("change", () => {
    sendGameAction("setAllowSingleCoord", { enabled: !!wfAllowSingleCoord.checked });
    showToast(wfAllowSingleCoord.checked ? "🎯 Easy Mode: Single-coord ON" : "🛡️ Anti-Spam: Word or Range (A1-D1) required");
  });
  wfCatFilter?.addEventListener("change", () => {
    renderWf();
    sendGameAction("setCategoryFilter", wfCatFilter.value);
    showToast(wfCatFilter.value === "ALL" ? "All Categories Shown" : `Category: ${wfCatFilter.value}`);
  });
  wfSearch?.addEventListener("input", renderWf);
  wfClear?.addEventListener("click", () => { if (wfSearch) wfSearch.value = ""; renderWf(); });
  wfBtnLoad?.addEventListener("click", () => {
    const id = wfSelect?.value;
    if (id) { sendGameAction("loadPuzzleById", { id }); showToast(`📚 Loading topic ${id}...`); }
  });
  wfBtnRandom?.addEventListener("click", () => {
    const cat = wfCatFilter?.value || "ALL";
    sendGameAction("newRound", { category: cat });
    showToast(`🎲 Random puzzle from ${cat}`);
  });
  fetch("/games/word-finder/puzzles.json").then((r) => r.json()).then((d) => Array.isArray(d) && initWfPuzzles(d)).catch(() => {});

  // ------------------------------------------------------------------------
  // 4. Think Like Ally Pack Controls & Importer
  // ------------------------------------------------------------------------
  const tlaBtnLoad = document.getElementById("tlaOverlayBtnLoadPack");
  const tlaBtnImport = document.getElementById("tlaOverlayBtnImportPack");
  const tlaFileInput = document.getElementById("tlaOverlayFileInput");
  const tlaPackSelect = document.getElementById("tlaOverlayPackSelect");

  tlaBtnLoad?.addEventListener("click", () => {
    if (!tlaPackSelect?.value) return;
    sendGameAction("loadQuestionSet", tlaPackSelect.value);
    showToast("📚 Loaded question pack!");
  });
  tlaBtnImport?.addEventListener("click", () => tlaFileInput?.click());
  tlaFileInput?.addEventListener("change", (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (evt) => {
      const text = evt.target.result;
      let parsed = [];
      try {
        if (text.trim().startsWith("[") || text.trim().startsWith("{")) {
          const json = JSON.parse(text);
          if (Array.isArray(json)) parsed = json;
          else if (json?.questions) parsed = json.questions;
        }
      } catch {}
      if (!parsed.length) {
        for (let line of text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)) {
          line = line.replace(/^\s*(?:\[\d+\]|\d+[\.\)\-:]\s*)/, "").trim();
          const delim = line.includes("\t") ? "\t" : (line.includes("|") ? "|" : (line.includes(" - ") ? " - " : (line.includes(",") ? "," : null)));
          if (delim) {
            const parts = line.split(delim).map((p) => p.trim());
            if (parts.length >= 2 && parts[0].toLowerCase() !== "question") parsed.push({ question: parts[0], answer: parts[1] });
          }
        }
      }
      if (!parsed.length) {
        alert("Could not detect questions in file. Format should be: Question, Answer (or JSON array).");
        return;
      }
      const defaultName = file.name.replace(/\.[^/.]+$/, "").replace(/[-_]/g, " ");
      const packName = prompt("Enter pack name for imported questions:", defaultName) || defaultName;
      socket.emit("gameAction", { gameId: "think-like-ally", action: "importQuestionSet", options: { name: packName, questions: parsed } });
      showToast(`Imported ${parsed.length} questions from ${file.name}!`);
      tlaFileInput.value = "";
    };
    reader.readAsText(file);
  });

  // ------------------------------------------------------------------------
  // 5. Chat Feud Controls
  // ------------------------------------------------------------------------
  const csBtnLoad = document.getElementById("csOverlayBtnLoadQuestion");
  const csBtnRandom = document.getElementById("csOverlayBtnRandomQuestion");
  const csSelect = document.getElementById("csOverlayQuestionSelect");

  csBtnLoad?.addEventListener("click", () => {
    if (!csSelect?.value) return;
    sendGameAction("loadQuestionById", csSelect.value);
    showToast("📚 Loaded survey question!");
  });
  csBtnRandom?.addEventListener("click", () => {
    sendGameAction("newRound");
    showToast("🎲 Random survey question loaded!");
  });

  // ------------------------------------------------------------------------
  // 6. Unscramble Controls
  // ------------------------------------------------------------------------
  let uWords = [];
  let uFiltered = [];
  const uLenFilter = document.getElementById("uOverlayLengthFilter");
  const uSearch = document.getElementById("uOverlaySearchInput");
  const uClear = document.getElementById("uOverlayBtnClearSearch");
  const uSelect = document.getElementById("uOverlayWordSelect");
  const uCountText = document.getElementById("uOverlayFilteredCountText");
  const uBadge = document.getElementById("uOverlayWordsCountBadge");
  const uBtnLoad = document.getElementById("uOverlayBtnLoadWord");
  const uBtnRandom = document.getElementById("uOverlayBtnRandomWord");

  function initUWords(words) {
    uWords = Array.isArray(words) ? words : [];
    renderU();
  }

  function renderU() {
    if (!uWords.length || !uSelect) return;
    const len = uLenFilter ? uLenFilter.value : "ALL";
    const q = (uSearch?.value || "").trim().toLowerCase();
    uFiltered = uWords.filter((w) => {
      if (len !== "ALL" && String(w.length || (w.word ? w.word.length : 0)) !== String(len)) return false;
      if (!q) return true;
      return (w.word || "").toLowerCase().includes(q) || (w.topic || "").toLowerCase().includes(q) || (w.category || "").toLowerCase().includes(q);
    });
    if (uCountText) uCountText.textContent = `${uFiltered.length} available`;
    if (uBadge) uBadge.textContent = len === "ALL" && !q ? `${uWords.length} Words` : `${uFiltered.length} Match${uFiltered.length === 1 ? "" : "es"}`;
    if (!uFiltered.length) {
      uSelect.innerHTML = `<option value="">No matching words found</option>`;
    } else {
      uSelect.innerHTML = uFiltered.map((w) => `<option value="${esc(w.id)}">${w.emoji || "🔤"} ${esc(w.word.toUpperCase())} [${w.length}L] — ${esc(w.topic)} (${esc(w.scrambled)})</option>`).join("");
      const st = getCurrentGameState();
      if (st?.wordId && uFiltered.some((w) => w.id === st.wordId)) uSelect.value = st.wordId;
    }
    if (uClear) uClear.style.display = q ? "flex" : "none";
  }

  uLenFilter?.addEventListener("change", () => {
    renderU();
    sendGameAction("setLengthFilter", uLenFilter.value);
    showToast(uLenFilter.value === "ALL" ? "All Lengths Shown (4-9 Letters)" : `${uLenFilter.value}-Letter Words Selected`);
  });
  uSearch?.addEventListener("input", renderU);
  uClear?.addEventListener("click", () => { if (uSearch) uSearch.value = ""; renderU(); });
  uBtnLoad?.addEventListener("click", () => {
    if (uSelect?.value) { sendGameAction("loadWordById", { id: uSelect.value }); showToast(`🔤 Loading word #${uSelect.value}...`); }
  });
  uBtnRandom?.addEventListener("click", () => {
    const len = uLenFilter ? uLenFilter.value : "ALL";
    sendGameAction("newRound", { length: len });
    showToast(`🎲 Random word loaded (${len === "ALL" ? "4-9 letters" : len + " letters"})`);
  });
  fetch("/games/unscramble/words.json").then((r) => r.json()).then((d) => Array.isArray(d) && initUWords(d)).catch(() => {});

  // ------------------------------------------------------------------------
  // 7. Rebus Controls
  // ------------------------------------------------------------------------
  let rebPuzzles = [];
  let rebFiltered = [];
  const rebCatFilter = document.getElementById("rebOverlayCategoryFilter");
  const rebDiffFilter = document.getElementById("rebOverlayDifficultyFilter");
  const rebSearch = document.getElementById("rebOverlaySearchInput");
  const rebClear = document.getElementById("rebOverlayBtnClearSearch");
  const rebSelect = document.getElementById("rebOverlayPuzzleSelect");
  const rebCountText = document.getElementById("rebOverlayFilteredCountText");
  const rebBadge = document.getElementById("rebOverlayCountBadge");
  const rebBtnLoad = document.getElementById("rebOverlayBtnLoadPuzzle");
  const rebBtnRandom = document.getElementById("rebOverlayBtnRandomPuzzle");

  function initRebPuzzles(puzzles) {
    rebPuzzles = Array.isArray(puzzles) ? puzzles : [];
    renderReb();
  }

  function renderReb() {
    if (!rebPuzzles.length || !rebSelect) return;
    const cat = rebCatFilter ? rebCatFilter.value : "ALL";
    const diff = rebDiffFilter ? rebDiffFilter.value : "ALL";
    const q = (rebSearch?.value || "").trim().toLowerCase();
    rebFiltered = rebPuzzles.filter((p) => {
      if (cat !== "ALL" && p.category !== cat) return false;
      if (diff !== "ALL" && p.difficulty !== diff) return false;
      if (!q) return true;
      return (p.answer || "").toLowerCase().includes(q) || (p.hint || "").toLowerCase().includes(q) || (p.layout || "").toLowerCase().includes(q);
    });
    if (rebCountText) rebCountText.textContent = `${rebFiltered.length} available`;
    if (rebBadge) rebBadge.textContent = cat === "ALL" && diff === "ALL" && !q ? `${rebPuzzles.length} Puzzles` : `${rebFiltered.length} Match${rebFiltered.length === 1 ? "" : "es"}`;
    if (!rebFiltered.length) {
      rebSelect.innerHTML = `<option value="">No matching puzzles found</option>`;
    } else {
      rebSelect.innerHTML = rebFiltered.slice(0, 300).map((p) => `<option value="${esc(p.id)}">${p.emoji || "🎭"} [${esc(p.difficulty)}] ${esc(p.answer)} (${esc(p.category)} • ${esc(p.layout)})</option>`).join("");
      const st = getCurrentGameState();
      if (st?.puzzleId && rebFiltered.some((p) => p.id === st.puzzleId)) rebSelect.value = st.puzzleId;
    }
    if (rebClear) rebClear.style.display = q ? "flex" : "none";
  }

  rebCatFilter?.addEventListener("change", () => {
    renderReb();
    sendGameAction("setCategoryFilter", rebCatFilter.value === "ALL" ? "all" : rebCatFilter.value);
    showToast(`Category: ${rebCatFilter.value}`);
  });
  rebDiffFilter?.addEventListener("change", () => {
    renderReb();
    sendGameAction("setDifficultyFilter", rebDiffFilter.value === "ALL" ? "all" : rebDiffFilter.value);
    showToast(`Difficulty: ${rebDiffFilter.value}`);
  });
  rebSearch?.addEventListener("input", renderReb);
  rebClear?.addEventListener("click", () => { if (rebSearch) rebSearch.value = ""; renderReb(); });
  rebBtnLoad?.addEventListener("click", () => {
    if (rebSelect?.value) { sendGameAction("loadPuzzleById", { id: rebSelect.value }); showToast(`🎭 Loading Rebus #${rebSelect.value}...`); }
  });
  rebBtnRandom?.addEventListener("click", () => {
    if (!rebFiltered.length) return;
    const chosen = rebFiltered[Math.floor(Math.random() * rebFiltered.length)];
    sendGameAction("loadPuzzleById", { id: chosen.id });
    showToast(`🎲 Random Rebus: ${chosen.answer}`);
  });
  fetch("/games/rebus/puzzles.json").then((r) => r.json()).then((d) => Array.isArray(d) && initRebPuzzles(d)).catch(() => {});

  // ------------------------------------------------------------------------
  // 8. Riddle Controls
  // ------------------------------------------------------------------------
  let ridRiddles = [];
  let ridFiltered = [];
  const ridCatFilter = document.getElementById("ridOverlayCategoryFilter");
  const ridDiffFilter = document.getElementById("ridOverlayDifficultyFilter");
  const ridSearch = document.getElementById("ridOverlaySearchInput");
  const ridClear = document.getElementById("ridOverlayBtnClearSearch");
  const ridSelect = document.getElementById("ridOverlayRiddleSelect");
  const ridCountText = document.getElementById("ridOverlayFilteredCountText");
  const ridBadge = document.getElementById("ridOverlayCountBadge");
  const ridBtnLoad = document.getElementById("ridOverlayBtnLoadRiddle");
  const ridBtnRandom = document.getElementById("ridOverlayBtnRandomRiddle");
  const ridBtnHint = document.getElementById("ridOverlayBtnHint");
  const ridBtnToggleClue = document.getElementById("ridOverlayBtnToggleClue");
  const ridGraceBadge = document.getElementById("ridOverlayGraceStatusBadge");
  const ridGraceTime = document.getElementById("ridOverlayGraceTimeText");

  function initRidRiddles(riddles) {
    if (!Array.isArray(riddles) || !riddles.length) return;
    ridRiddles = riddles;
    renderRid();
  }

  function renderRid() {
    if (!ridRiddles.length || !ridSelect) return;
    const cat = ridCatFilter ? ridCatFilter.value : "ALL";
    const diff = ridDiffFilter ? ridDiffFilter.value : "ALL";
    const q = (ridSearch?.value || "").trim().toLowerCase();
    ridFiltered = ridRiddles.filter((r) => {
      if (cat !== "ALL" && r.category !== cat) return false;
      if (diff !== "ALL" && r.difficulty !== diff) return false;
      if (!q) return true;
      return (r.answer || "").toLowerCase().includes(q) || (r.riddle || "").toLowerCase().includes(q) || (r.clue || "").toLowerCase().includes(q);
    });
    if (ridCountText) ridCountText.textContent = `${ridFiltered.length} available`;
    if (ridBadge) ridBadge.textContent = cat === "ALL" && diff === "ALL" && !q ? `${ridRiddles.length} Riddles` : `${ridFiltered.length} Match${ridFiltered.length === 1 ? "" : "es"}`;
    if (!ridFiltered.length) {
      ridSelect.innerHTML = `<option value="">No matching riddles found</option>`;
    } else {
      ridSelect.innerHTML = ridFiltered.slice(0, 300).map((r) => `<option value="${esc(r.id)}">${r.emoji || "🧙‍♂️"} [${esc(r.difficulty)}] ${esc(r.answer)} — "${esc((r.riddle || "").slice(0, 40))}..."</option>`).join("");
      const st = getCurrentGameState();
      if (st?.riddleId && ridFiltered.some((r) => r.id === st.riddleId)) ridSelect.value = st.riddleId;
    }
    if (ridClear) ridClear.style.display = q ? "flex" : "none";
  }

  ridCatFilter?.addEventListener("change", () => {
    renderRid();
    sendGameAction("setCategoryFilter", ridCatFilter.value === "ALL" ? "all" : ridCatFilter.value);
    showToast(`Riddle Category: ${ridCatFilter.value}`);
  });
  ridDiffFilter?.addEventListener("change", () => {
    renderRid();
    sendGameAction("setDifficultyFilter", ridDiffFilter.value === "ALL" ? "all" : ridDiffFilter.value);
    showToast(`Riddle Difficulty: ${ridDiffFilter.value}`);
  });
  ridSearch?.addEventListener("input", renderRid);
  ridClear?.addEventListener("click", () => { if (ridSearch) ridSearch.value = ""; renderRid(); });
  ridBtnLoad?.addEventListener("click", () => {
    if (ridSelect?.value) { sendGameAction("loadRiddleById", { id: ridSelect.value }); showToast(`🧙‍♂️ Loading Riddle #${ridSelect.value}...`); }
  });
  ridBtnRandom?.addEventListener("click", () => {
    if (!ridFiltered.length) return;
    const chosen = ridFiltered[Math.floor(Math.random() * ridFiltered.length)];
    sendGameAction("loadRiddleById", { id: chosen.id });
    showToast(`🎲 Random Riddle: ${chosen.answer}`);
  });
  ridBtnHint?.addEventListener("click", () => { sendGameAction("hint"); showToast("💡 Revealed next letter in answer!"); });
  ridBtnToggleClue?.addEventListener("click", () => { sendGameAction("toggleClue"); showToast("🔎 Toggled riddle clue visibility"); });
  fetch("/games/riddle/riddles.json").then((r) => r.json()).then((d) => Array.isArray(d) && initRidRiddles(d)).catch(() => {});

  // ------------------------------------------------------------------------
  // 9. Test Guess Simulator
  // ------------------------------------------------------------------------
  const inputSim = document.getElementById("inputSimulateGuess");
  const btnSim = document.getElementById("btnSimulateGuess");
  let simCounter = 1;

  btnSim?.addEventListener("click", () => {
    const raw = inputSim?.value?.trim();
    if (!raw) return;
    let user = `Viewer${simCounter++}`;
    let guess = raw;
    if (raw.includes(":")) {
      const parts = raw.split(":");
      user = parts[0].replace(/^@/, "").trim() || user;
      guess = parts.slice(1).join(":").trim();
    }
    socket.emit("simulateGuess", { username: user, nickname: user, message: guess });
    if (inputSim) inputSim.value = "";
  });
  inputSim?.addEventListener("keydown", (e) => { if (e.key === "Enter") btnSim?.click(); });

  // ------------------------------------------------------------------------
  // 10. Avatar Speech Bubble Messages
  // ------------------------------------------------------------------------
  const inputNewSpeech = document.getElementById("inputNewSpeechMsg");
  const btnAddSpeech = document.getElementById("btnAddSpeechMsg");
  const inputCycle = document.getElementById("inputSpeechCycleSeconds");
  const btnSaveCycle = document.getElementById("btnSaveCycleSeconds");
  const speechList = document.getElementById("speechMessagesList");
  let speechData = { cycleSeconds: 8, messages: [] };

  function renderSpeechList() {
    if (!speechList) return;
    if (!speechData.messages?.length) {
      speechList.innerHTML = `<div style="color:var(--fg-muted);font-size:11px;text-align:center;padding:8px">No custom speech messages.</div>`;
      return;
    }
    speechList.innerHTML = speechData.messages.map((msg, idx) => `
      <div class="speech-msg-row" data-index="${idx}">
        <span style="font-size:10px;font-weight:800;color:var(--fg-muted);width:16px;text-align:center;">#${idx + 1}</span>
        <span class="speech-msg-text">${esc(msg.text)}</span>
        <div class="speech-msg-actions">
          <button class="speech-btn-mini btn-move-up" data-index="${idx}" ${idx === 0 ? "disabled style='opacity:0.3;cursor:not-allowed'" : ""} title="Move Up">⬆️</button>
          <button class="speech-btn-mini btn-move-down" data-index="${idx}" ${idx === speechData.messages.length - 1 ? "disabled style='opacity:0.3;cursor:not-allowed'" : ""} title="Move Down">⬇️</button>
          <button class="speech-btn-mini btn-edit-msg" data-index="${idx}" title="Edit">✏️</button>
          <button class="speech-btn-mini delete btn-delete-msg" data-index="${idx}" title="Delete">🗑️</button>
        </div>
      </div>
    `).join("");

    speechList.querySelectorAll(".btn-move-up").forEach((b) => b.addEventListener("click", () => {
      const i = parseInt(b.dataset.index, 10);
      if (i > 0) { [speechData.messages[i - 1], speechData.messages[i]] = [speechData.messages[i], speechData.messages[i - 1]]; saveSpeech(); }
    }));
    speechList.querySelectorAll(".btn-move-down").forEach((b) => b.addEventListener("click", () => {
      const i = parseInt(b.dataset.index, 10);
      if (i < speechData.messages.length - 1) { [speechData.messages[i], speechData.messages[i + 1]] = [speechData.messages[i + 1], speechData.messages[i]]; saveSpeech(); }
    }));
    speechList.querySelectorAll(".btn-edit-msg").forEach((b) => b.addEventListener("click", () => {
      const i = parseInt(b.dataset.index, 10);
      const updated = prompt("Edit speech message:", speechData.messages[i]?.text || "");
      if (updated !== null && updated.trim()) { speechData.messages[i].text = updated.trim(); saveSpeech(); }
    }));
    speechList.querySelectorAll(".btn-delete-msg").forEach((b) => b.addEventListener("click", () => {
      const i = parseInt(b.dataset.index, 10);
      if (confirm(`Delete message: "${speechData.messages[i]?.text}"?`)) { speechData.messages.splice(i, 1); saveSpeech(); }
    }));
  }

  function saveSpeech() {
    renderSpeechList();
    socket.emit("updateSpeechMessages", speechData);
    fetch("/api/speech-messages", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(speechData)
    }).catch(() => {});
    showToast("💬 Speech messages saved & updated!");
  }

  function applySpeechData(data) {
    if (!data) return;
    if (Array.isArray(data.messages)) speechData.messages = data.messages;
    if (typeof data.cycleSeconds === "number" && data.cycleSeconds > 0) {
      speechData.cycleSeconds = data.cycleSeconds;
      if (inputCycle) inputCycle.value = data.cycleSeconds;
    }
    renderSpeechList();
  }

  const addSpeech = () => {
    const text = inputNewSpeech?.value?.trim();
    if (!text) return;
    speechData.messages = speechData.messages || [];
    speechData.messages.push({ id: `msg-${Date.now()}`, text });
    if (inputNewSpeech) inputNewSpeech.value = "";
    saveSpeech();
  };
  btnAddSpeech?.addEventListener("click", addSpeech);
  inputNewSpeech?.addEventListener("keydown", (e) => { if (e.key === "Enter") addSpeech(); });
  btnSaveCycle?.addEventListener("click", () => {
    const sec = parseInt(inputCycle?.value, 10);
    if (!isNaN(sec) && sec >= 3 && sec <= 120) {
      speechData.cycleSeconds = sec;
      saveSpeech();
    } else {
      alert("Please enter a cycle interval between 3 and 120 seconds.");
    }
  });
  socket.on("speechMessagesUpdated", applySpeechData);
  fetch("/api/speech-messages").then((r) => r.json()).then((d) => d?.messages && applySpeechData(d)).catch(() => {});

  // ------------------------------------------------------------------------
  // State Sync Called on gameState
  // ------------------------------------------------------------------------
  function syncState(data) {
    if (!data) return;
    const gId = data.activeGameId || data.gameId;
    if (gId) updateCardVisibility(gId);

    if (data.gameId === "odd-one-out") {
      const selCat = document.getElementById("selectCategory");
      const selLvl = document.getElementById("selectLevel");
      if (selCat && document.activeElement !== selCat) selCat.value = data.categoryOverride || "random";
      if (selLvl && document.activeElement !== selLvl) selLvl.value = data.autoLevel ? "auto" : String(data.manualLevel || data.level || "auto");
    }

    if (data.gameId === "think-and-link") {
      if (Array.isArray(data.puzzles) && data.puzzles.length && !talPuzzles.length) initTalPuzzles(data.puzzles);
      if (data.activeCategoryFilter && talCatFilter && document.activeElement !== talCatFilter && talCatFilter.value !== data.activeCategoryFilter) {
        talCatFilter.value = data.activeCategoryFilter;
        renderTal();
      }
      if (data.puzzleId && talSelect && document.activeElement !== talSelect && talSelect.value !== data.puzzleId) {
        talSelect.value = data.puzzleId;
      }
    }

    if (data.gameId === "word-finder") {
      if (Array.isArray(data.puzzles) && data.puzzles.length && !wfPuzzles.length) initWfPuzzles(data.puzzles);
      if (data.activeCategoryFilter && wfCatFilter && document.activeElement !== wfCatFilter && wfCatFilter.value !== data.activeCategoryFilter) {
        wfCatFilter.value = data.activeCategoryFilter;
        renderWf();
      }
      if (data.puzzleId && wfSelect && document.activeElement !== wfSelect && wfSelect.value !== data.puzzleId) {
        wfSelect.value = data.puzzleId;
      }
      if (data.gridSize && wfGridSize && document.activeElement !== wfGridSize && String(wfGridSize.value) !== String(data.gridSize)) {
        wfGridSize.value = String(data.gridSize);
      }
      if (wfAllowSingleCoord && typeof data.allowSingleCoord === "boolean") {
        wfAllowSingleCoord.checked = data.allowSingleCoord;
      }
    }

    if (data.gameId === "think-like-ally" || data.activeGameId === "think-like-ally") {
      const activeText = document.getElementById("tlaOverlayActivePackText");
      const badge = document.getElementById("tlaOverlayPackCountBadge");
      if (activeText && data.currentSetName) activeText.textContent = data.currentSetName;
      if (tlaPackSelect && Array.isArray(data.questionSets)) {
        const activeId = data.currentSetId || data.questionSets[0]?.id || "";
        if (badge) {
          const cur = data.questionSets.find((s) => s.id === activeId);
          badge.textContent = `${cur ? cur.count : 0} Questions`;
        }
        tlaPackSelect.innerHTML = data.questionSets.map((s) => `<option value="${esc(s.id)}">${s.isCustom ? "⭐ " : "📖 "}${esc(s.name)} (${s.count} questions)</option>`).join("");
        tlaPackSelect.value = activeId;
      }
    }

    if (data.gameId === "crowd-says" || data.activeGameId === "crowd-says") {
      const progressText = document.getElementById("csOverlayFoundProgressText");
      const badge = document.getElementById("csOverlayQuestionsCountBadge");
      if (progressText) progressText.textContent = `${data.foundCount || 0}/${data.totalSlots || 5} Found`;
      if (csSelect && Array.isArray(data.questions)) {
        if (badge) badge.textContent = `${data.questions.length} Surveys`;
        csSelect.innerHTML = data.questions.map((q) => `<option value="${esc(q.id)}">${q.icon || "📣"} ${esc(q.question)} (${q.answerCount || 5} answers)</option>`).join("");
        if (data.questionId) csSelect.value = data.questionId;
      }
    }

    if (data.gameId === "unscramble" || data.activeGameId === "unscramble") {
      if (Array.isArray(data.words) && data.words.length && !uWords.length) initUWords(data.words);
      if (data.lengthFilter && uLenFilter && document.activeElement !== uLenFilter && String(uLenFilter.value) !== String(data.lengthFilter)) {
        uLenFilter.value = String(data.lengthFilter);
        renderU();
      }
      if (data.wordId && uSelect && document.activeElement !== uSelect && uSelect.value !== data.wordId) {
        uSelect.value = data.wordId;
      }
    }

    if (data.gameId === "rebus" || data.activeGameId === "rebus") {
      if (Array.isArray(data.puzzlesListPreview) && !rebPuzzles.length) initRebPuzzles(data.puzzlesListPreview);
      if (data.categoryFilter && rebCatFilter && document.activeElement !== rebCatFilter) {
        const val = data.categoryFilter === "all" ? "ALL" : data.categoryFilter;
        if (rebCatFilter.value !== val) { rebCatFilter.value = val; renderReb(); }
      }
      if (data.difficultyFilter && rebDiffFilter && document.activeElement !== rebDiffFilter) {
        const val = data.difficultyFilter === "all" ? "ALL" : data.difficultyFilter;
        if (rebDiffFilter.value !== val) { rebDiffFilter.value = val; renderReb(); }
      }
      if (data.puzzleId && rebSelect && document.activeElement !== rebSelect && rebSelect.value !== data.puzzleId) {
        rebSelect.value = data.puzzleId;
      }
    }

    if (data.gameId === "riddle" || data.activeGameId === "riddle") {
      if (Array.isArray(data.riddlesListPreview) && !ridRiddles.length) initRidRiddles(data.riddlesListPreview);
      if (data.categoryFilter && ridCatFilter && document.activeElement !== ridCatFilter) {
        const val = data.categoryFilter === "all" ? "ALL" : data.categoryFilter;
        if (ridCatFilter.value !== val) { ridCatFilter.value = val; renderRid(); }
      }
      if (data.difficultyFilter && ridDiffFilter && document.activeElement !== ridDiffFilter) {
        const val = data.difficultyFilter === "all" ? "ALL" : data.difficultyFilter;
        if (ridDiffFilter.value !== val) { ridDiffFilter.value = val; renderRid(); }
      }
      if (data.riddleId && ridSelect && document.activeElement !== ridSelect && ridSelect.value !== data.riddleId) {
        ridSelect.value = data.riddleId;
      }
      if (ridGraceBadge && ridGraceTime) {
        if (data.gracePeriodActive) {
          ridGraceBadge.style.display = "flex";
          ridGraceTime.textContent = `${data.graceRemainingSec || 0}s (50 PTS Bonus)`;
        } else {
          ridGraceBadge.style.display = "none";
        }
      }
    }
  }

  return { updateCardVisibility, syncState };
}
