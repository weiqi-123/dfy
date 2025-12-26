/* =========================
   “全局状态”（只在本次打开网页有效）
   刷新/重新打开就会重置
========================= */
const state = {
    flipCount: 0,         // 所有卡翻动次数（包含 SSR）
    dailyFlipCount: 0,    // 只统计 6 张今日签的翻卡次数（不含 SSR）
    statsAnimated: false,
  
    secretReady: false,        // ★ 是否醒来（多翻才醒）
    secretUnlocked: false,     // 031228：本次会话内免重输
    ssrUnlocked: false,        // 旧城以西：本次会话内免重输
    spellUnlocked: false,      // 天空之城：本次会话内免重输
  
    // 小游戏
    gameRunning: false,
    gameTimeLeft: 20.0,
    gameScore: 0,
    gameTarget: 22,
    combo: 0,
    lastHitAt: 0,
    gameWon: false,
  
    // 成就（当次有效）
    ach: {},
  };
  
  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => document.querySelectorAll(sel);
  
  /* ===== Toast ===== */
  const toastWrap = $("#toastWrap");
  function toast(msg) {
    if (!toastWrap) return;
    const el = document.createElement("div");
    el.className = "toast";
    el.textContent = msg;
    toastWrap.appendChild(el);
    setTimeout(() => el.remove(), 2400);
  }
  
  /* ===== 小粒子（解锁/通关） ===== */
  const fxLayer = $("#fxLayer");
  function burst(x, y, count = 14) {
    if (!fxLayer) return;
    for (let i = 0; i < count; i++) {
      const p = document.createElement("div");
      p.className = "spark";
      const angle = Math.random() * Math.PI * 2;
      const dist = 40 + Math.random() * 70;
      const dx = Math.cos(angle) * dist;
      const dy = Math.sin(angle) * dist;
      p.style.left = `${x}px`;
      p.style.top = `${y}px`;
      p.style.setProperty("--dx", `${dx}px`);
      p.style.setProperty("--dy", `${dy}px`);
      fxLayer.appendChild(p);
      setTimeout(() => p.remove(), 900);
    }
  }
  
  /* ===== 关卡导航 HUD（实时引导） ===== */
  const hudProgressBar = $("#hudProgressBar");
  const hudProgressText = $("#hudProgressText");
  const hudNodes = $$("#hudNodes .hud-node");
  
  function setHud(stepIndex, totalSteps) {
    const pct = Math.round((stepIndex / (totalSteps - 1)) * 100);
    if (hudProgressBar) hudProgressBar.style.width = `${pct}%`;
    if (hudProgressText) hudProgressText.textContent = `${pct}%`;
    hudNodes.forEach((btn, idx) => btn.classList.toggle("active", idx === stepIndex));
  }
  
  hudNodes.forEach((btn) => {
    btn.addEventListener("click", () => {
      const targetId = btn.dataset.target;
      const el = document.getElementById(targetId);
      if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  });
  
  const stepSections = $$("[data-step]");
  const totalSteps = Math.max(1, stepSections.length);
  
  const stepObserver = new IntersectionObserver((entries) => {
    let best = null;
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      if (!best || e.intersectionRatio > best.intersectionRatio) best = e;
    }
    if (!best) return;
  
    const step = parseInt(best.target.dataset.step || "0", 10);
    setHud(step, totalSteps);
  }, { threshold: [0.2, 0.35, 0.5, 0.65, 0.8] });
  
  stepSections.forEach((sec) => stepObserver.observe(sec));
  
  /* ===== 开场：滚动到下一屏 ===== */
  const startBtn = $("#startBtn");
  const profileSection = $("#profile");
  
  if (startBtn && profileSection) {
    startBtn.addEventListener("click", () => {
      unlockAch("start");
      profileSection.scrollIntoView({ behavior: "smooth" });
      tryAutoplayMusic();
    });
  }
  
  /* ===== 背景音乐：淡入淡出 ===== */
  const music = $("#bg-music");
  const musicToggle = $("#musicToggle");
  
  let fadeTimer = null;
  async function fadeTo(volume, duration = 450) {
    if (!music) return;
    clearInterval(fadeTimer);
    const start = music.volume;
    const diff = volume - start;
    const startAt = performance.now();
  
    fadeTimer = setInterval(() => {
      const t = (performance.now() - startAt) / duration;
      if (t >= 1) {
        music.volume = volume;
        clearInterval(fadeTimer);
        return;
      }
      music.volume = start + diff * t;
    }, 16);
  }
  
  async function tryAutoplayMusic() {
    if (!music) return;
    try {
      if (music.paused) {
        music.volume = 0;
        await music.play();
        fadeTo(1, 600);
      }
    } catch {}
  }
  
  if (music && musicToggle) {
    musicToggle.addEventListener("click", async () => {
      try {
        if (music.paused) {
          music.volume = 0;
          await music.play();
          fadeTo(1, 600);
        } else {
          fadeTo(0, 350);
          setTimeout(() => music.pause(), 380);
        }
      } catch {}
    });
  }
  
  /* ===== reveal 动画 + stats 动画 ===== */
  const revealEls = $$(".reveal");
  
  const revealObserver = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
  
      entry.target.classList.add("visible");
  
      if (entry.target.id === "stats" && !state.statsAnimated) {
        state.statsAnimated = true;
        animateStats();
        unlockAch("stats");
      }
    });
  }, { threshold: 0.2 });
  
  revealEls.forEach((el) => revealObserver.observe(el));
  
  /* ===== 运气值：80 -> 100 的前置控制 =====
     前置条件：小游戏通关（星光猎手赢了）
  */
  const luckText = $("#luckText");
  const luckFill = $("#luckFill");
  const luckExtra = $("#luckExtra");
  
  let luckValue = 0;
  const LUCK_LOCKED_MAX = 80;
  const LUCK_FULL = 100;
  
  function setLuck(value, note) {
    luckValue = Math.max(0, Math.min(100, value));
    if (luckFill) luckFill.style.width = `${luckValue}%`;
    if (luckText) luckText.textContent = `${luckValue} / 100`;
    if (typeof note === "string" && luckExtra) luckExtra.textContent = note;
  }
  
  function unlockLuckTo100() {
    // 如果 stats 还没出现，只记录状态，等它出现再走到 100
    state.gameWon = true;
  
    // stats 已经播放过了，就直接补满
    if (!state.statsAnimated) return;
    if (luckValue >= 100) return;
  
    // “补满”的仪式感
    setTimeout(() => {
      setLuck(100, "触发暴击：好运值自动补满 100 / 100 ✨");
      const rect = (luckFill || luckText)?.getBoundingClientRect?.();
      if (rect) burst(rect.left + rect.width / 2, rect.top + rect.height / 2, 18);
    }, 180);
  }
  
  function animateStats() {
    const rows = $$(".stat-row");
  
    rows.forEach((row) => {
      const bar = row.querySelector(".stat-fill");
      if (!bar) return;
  
      const type = row.dataset.type;
  
      // 运气值：先到 60，再根据前置条件决定到 80 还是 100
      if (type === "luck") {
        const initial = parseInt(row.dataset.initial || "60", 10);
        setLuck(initial, "当前状态：暂定 80 / 100（通关小游戏解锁 100）");
  
        const target = state.gameWon ? LUCK_FULL : LUCK_LOCKED_MAX;
  
        setTimeout(() => {
          setLuck(
            target,
            target === 100
              ? "触发暴击：好运值自动补满 100 / 100 ✨"
              : "当前状态：暂定 80 / 100（通关小游戏解锁 100）"
          );
        }, 1200);
  
        return;
      }
  
      // 普通属性
      const value = parseInt(row.dataset.value || "0", 10);
      bar.style.width = `${value}%`;
    });
  }
  
  /* ===== 成就墙（当次有效）
     重点：secret / spell 未解锁前只显示 “待解锁”
  */
  const achDefs = [
    { id: "start",  icon: "🚀", name: "启动闯关", desc: "点了开始就算你赢。", hideUntilUnlocked: false },
    { id: "stats",  icon: "📊", name: "属性读取完毕", desc: "属性面板加载完成。", hideUntilUnlocked: false },
    { id: "flip6",  icon: "🃏", name: "抽卡上头", desc: "翻卡次数达到6次", hideUntilUnlocked: false },
    { id: "ssr",    icon: "🔒", name: "解锁 SSR", desc: "解开那张帅卡的锁。", hideUntilUnlocked: false },
  
    { id: "secret", icon: "🗝️", name: "隐藏副本", desc: "（这个你解锁了我才给你看）", hideUntilUnlocked: true },
    { id: "spell",  icon: "🏰", name: "终极密语", desc: "（这个你解锁了我才给你看）", hideUntilUnlocked: true },
  
    { id: "board",  icon: "💌", name: "把话留下", desc: "往留言板写下一句话。", hideUntilUnlocked: false },
    { id: "game",   icon: "⭐", name: "星光猎手", desc: "20 秒内收集到 22 星。", hideUntilUnlocked: false },
  ];
  
  const achGrid = $("#achGrid");
  
  function renderAchWall() {
    if (!achGrid) return;
    achGrid.innerHTML = "";
  
    achDefs.forEach((a) => {
      const unlocked = !!state.ach[a.id];
      const item = document.createElement("div");
      item.className = "ach-item" + (unlocked ? " unlocked" : "");
  
      if (!unlocked && a.hideUntilUnlocked) {
        item.innerHTML = `
          <div class="ach-name">待解锁</div>
          <div class="ach-desc"> </div>
        `;
      } else {
        item.innerHTML = `
          <div class="ach-name">${a.icon} ${a.name}</div>
          <div class="ach-desc">${a.desc}</div>
        `;
      }
  
      achGrid.appendChild(item);
    });
  }
  
  function unlockAch(id) {
    if (state.ach[id]) return;
    state.ach[id] = true;
  
    if (id === "flip6") {
      toast("🃏 成就解锁：抽卡上头");
      toast("翻卡次数达到6次");
    } else if (id === "secret" || id === "spell") {
      toast("✨ 成就解锁");
    } else if (id === "start") {
      toast("🚀 成就解锁：启动闯关");
    } else if (id === "stats") {
      toast("📊 成就解锁：属性读取完毕");
    } else if (id === "ssr") {
      toast("🔒 成就解锁：解锁 SSR");
    } else if (id === "board") {
      toast("💌 成就解锁：把话留下");
    } else if (id === "game") {
      toast("⭐ 成就解锁：星光猎手");
    }
  
    renderAchWall();
  }
  
  renderAchWall();
  
  /* ===== 翻卡逻辑 + ★醒来 ===== */
  const flipCountText = $("#flipCountText");
  const secretTrigger = $("#secretTrigger");
  
  function updateFlipUI() {
    if (flipCountText) flipCountText.textContent = `已翻卡：${state.flipCount} 次`;
  
    // 多翻才醒
    if (!state.secretReady && state.flipCount >= 10) {
      state.secretReady = true;
      if (secretTrigger) secretTrigger.classList.remove("asleep");
    }
  }
  
  function onDailyCardFlip(card) {
    state.flipCount += 1;
    state.dailyFlipCount += 1;
    updateFlipUI();
  
    if (state.dailyFlipCount >= 6) {
      unlockAch("flip6");
    }
  
    const r = card.getBoundingClientRect();
    burst(r.left + r.width / 2, r.top + r.height / 2, 8);
  }
  
  const dailyCards = $$(".card:not(#ssrCard)");
  dailyCards.forEach((card) => {
    card.addEventListener("click", () => {
      card.classList.toggle("flipped");
      onDailyCardFlip(card);
    });
  });
  
  updateFlipUI();
  
  /* ===== SSR 上锁卡（旧城以西） ===== */
  const ssrCard = $("#ssrCard");
  const ssrModal = $("#ssrModal");
  const ssrClose = $("#ssrClose");
  const ssrPassword = $("#ssrPassword");
  const ssrUnlockBtn = $("#ssrUnlockBtn");
  const ssrInfo = $("#ssrInfo");
  
  const SSR_PASSWORD = "旧城以西";
  
  function openModal(modal) {
    if (!modal) return;
    modal.classList.add("show");
    modal.setAttribute("aria-hidden", "false");
  }
  function closeModal(modal) {
    if (!modal) return;
    modal.classList.remove("show");
    modal.setAttribute("aria-hidden", "true");
  }
  
  function openSSRLock() {
    if (!ssrModal) return;
    if (ssrInfo) ssrInfo.textContent = "";
    if (ssrPassword) ssrPassword.value = "";
    openModal(ssrModal);
    setTimeout(() => ssrPassword && ssrPassword.focus(), 50);
  }
  
  function unlockSSR() {
    if (!ssrPassword || !ssrInfo || !ssrCard) return;
    const value = ssrPassword.value.trim();
    if (value === SSR_PASSWORD) {
      state.ssrUnlocked = true;
      closeModal(ssrModal);
  
      ssrCard.classList.remove("locked");
      ssrCard.classList.add("flipped");
  
      const r = ssrCard.getBoundingClientRect();
      burst(r.left + r.width / 2, r.top + r.height / 2, 18);
  
      state.flipCount += 1;
      updateFlipUI();
  
      unlockAch("ssr");
    } else {
      ssrInfo.textContent = "不太对，再想想。";
    }
  }
  
  if (ssrCard) {
    ssrCard.addEventListener("click", () => {
      if (!state.ssrUnlocked) {
        openSSRLock();
        return;
      }
      ssrCard.classList.toggle("flipped");
      state.flipCount += 1;
      updateFlipUI();
    });
  }
  if (ssrClose) ssrClose.addEventListener("click", () => closeModal(ssrModal));
  if (ssrModal) ssrModal.addEventListener("click", (e) => { if (e.target === ssrModal) closeModal(ssrModal); });
  if (ssrUnlockBtn) ssrUnlockBtn.addEventListener("click", unlockSSR);
  if (ssrPassword) ssrPassword.addEventListener("keydown", (e) => { if (e.key === "Enter") unlockSSR(); });
  
  /* ===== ★隐藏副本（031228） ===== */
  const secretModal = $("#secretModal");
  const secretClose = $("#secretClose");
  const secretLock = $("#secretLock");
  const secretBody = $("#secretBody");
  const secretPasswordInput = $("#secretPassword");
  const secretUnlockBtn = $("#secretUnlockBtn");
  const secretLockInfo = $("#secretLockInfo");
  
  const CORRECT_PASSWORD = "031228";
  
  function openSecret() {
    if (!secretModal) return;
  
    if (state.secretUnlocked) {
      if (secretLock) secretLock.style.display = "none";
      if (secretBody) secretBody.classList.add("show");
    } else {
      if (secretLock) secretLock.style.display = "block";
      if (secretBody) secretBody.classList.remove("show");
      if (secretPasswordInput) secretPasswordInput.value = "";
      if (secretLockInfo) {
        secretLockInfo.textContent = "小提示：是一个和 12·28 有关的数字。";
        secretLockInfo.style.color = "";
      }
    }
  
    openModal(secretModal);
    if (!state.secretUnlocked) setTimeout(() => secretPasswordInput && secretPasswordInput.focus(), 50);
  }
  
  function tryUnlockSecret() {
    if (!secretPasswordInput || !secretLockInfo || !secretLock || !secretBody) return;
    const value = secretPasswordInput.value.trim();
  
    if (value === CORRECT_PASSWORD) {
      state.secretUnlocked = true;
      secretLock.style.display = "none";
      secretBody.classList.add("show");
      unlockAch("secret");
  
      const box = secretBody.getBoundingClientRect();
      burst(box.left + box.width / 2, box.top + 120, 16);
    } else {
      secretLockInfo.textContent = "密码不太对，再试一次 : )";
      secretLockInfo.style.color = "#ff8888";
    }
  }
  
  if (secretTrigger) {
    secretTrigger.addEventListener("click", () => {
      if (!state.secretReady) {
        toast("★ 还在睡");
        toast("先多翻几张卡把它叫醒。");
        return;
      }
      openSecret();
    });
  }
  
  if (secretClose) secretClose.addEventListener("click", () => closeModal(secretModal));
  if (secretModal) secretModal.addEventListener("click", (e) => { if (e.target === secretModal) closeModal(secretModal); });
  if (secretUnlockBtn) secretUnlockBtn.addEventListener("click", tryUnlockSecret);
  if (secretPasswordInput) {
    secretPasswordInput.addEventListener("input", () => {
      if (secretPasswordInput.value.trim().length === 6) tryUnlockSecret();
    });
    secretPasswordInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") tryUnlockSecret();
    });
  }
  
  /* ===== 留言板（追加模式 + 永久保存） ===== */
  const boardInput = $("#boardInput");
  const boardAddBtn = $("#boardAddBtn");
  const boardClearBtn = $("#boardClearBtn");
  const boardClearAllBtn = $("#boardClearAllBtn");
  const boardList = $("#boardList");
  const boardInfo = $("#boardInfo");
  
  const BOARD_KEY = "diandian-board-v1";
  
  function loadBoard() {
    if (!boardList || !boardInfo) return;
    const raw = localStorage.getItem(BOARD_KEY);
    const arr = raw ? JSON.parse(raw) : [];
    renderBoard(arr);
  }
  
  function saveBoard(arr) {
    localStorage.setItem(BOARD_KEY, JSON.stringify(arr));
  }
  
  function formatTime(ts) {
    const d = new Date(ts);
    const y = d.getFullYear();
    const m = `${d.getMonth() + 1}`.padStart(2, "0");
    const day = `${d.getDate()}`.padStart(2, "0");
    const hh = `${d.getHours()}`.padStart(2, "0");
    const mm = `${d.getMinutes()}`.padStart(2, "0");
    return `${y}-${m}-${day} ${hh}:${mm}`;
  }
  
  function renderBoard(arr) {
    if (!boardList || !boardInfo) return;
    boardList.innerHTML = "";
  
    if (!arr.length) {
      boardInfo.textContent = "状态：还没有任何留言。";
      return;
    }
    boardInfo.textContent = `状态：已经有 ${arr.length} 条留言了。`;
  
    arr.slice().reverse().forEach((item) => {
      const card = document.createElement("div");
      card.className = "board-item";
      card.innerHTML = `
        <div class="time">${formatTime(item.ts)}</div>
        <div class="text"></div>
        <div class="ops">
          <button class="btn ghost tiny" data-op="copy">复制</button>
          <button class="btn ghost tiny" data-op="del">删除</button>
        </div>
      `;
      const textEl = card.querySelector(".text");
      if (textEl) textEl.textContent = item.text;
  
      card.addEventListener("click", async (e) => {
        const btn = e.target.closest("button");
        if (!btn) return;
  
        const op = btn.dataset.op;
        const raw = localStorage.getItem(BOARD_KEY);
        const list = raw ? JSON.parse(raw) : [];
        const idx = list.findIndex((x) => x.ts === item.ts);
  
        if (op === "copy") {
          try {
            await navigator.clipboard.writeText(item.text);
            toast("已复制");
          } catch {
            toast("复制失败（可能浏览器限制）");
          }
        }
        if (op === "del") {
          if (idx >= 0) {
            list.splice(idx, 1);
            saveBoard(list);
            renderBoard(list);
            toast("已删除");
          }
        }
      });
  
      boardList.appendChild(card);
    });
  }
  
  if (boardAddBtn && boardInput) {
    boardAddBtn.addEventListener("click", () => {
      const text = boardInput.value.trim();
      if (!text) { toast("先写一句再放进去"); return; }
  
      const raw = localStorage.getItem(BOARD_KEY);
      const arr = raw ? JSON.parse(raw) : [];
      arr.push({ ts: Date.now(), text });
      saveBoard(arr);
  
      boardInput.value = "";
      renderBoard(arr);
  
      unlockAch("board");
      const r = boardAddBtn.getBoundingClientRect();
      burst(r.left + r.width / 2, r.top + r.height / 2, 12);
    });
  }
  
  if (boardClearBtn && boardInput) {
    boardClearBtn.addEventListener("click", () => {
      boardInput.value = "";
      toast("输入框清空了");
    });
  }
  
  if (boardClearAllBtn) {
    boardClearAllBtn.addEventListener("click", () => {
      localStorage.removeItem(BOARD_KEY);
      loadBoard();
      toast("已清空全部留言");
    });
  }
  
  loadBoard();
  
  /* ===== 结尾：重播 + 额外烟花 ===== */
  const replayBtn = $("#replayBtn");
  if (replayBtn) replayBtn.addEventListener("click", () => window.scrollTo({ top: 0, behavior: "smooth" }));
  
  const extraFireBtn = $("#extraFireBtn");
  if (extraFireBtn) extraFireBtn.addEventListener("click", () => fireworks(26));
  
  /* ===== 烟花 ===== */
  function fireworks(count = 20) {
    const w = window.innerWidth;
    const h = window.innerHeight;
    for (let i = 0; i < count; i++) {
      const x = Math.random() * w * 0.9 + w * 0.05;
      const y = Math.random() * h * 0.45 + h * 0.12;
      burst(x, y, 14 + Math.floor(Math.random() * 10));
    }
  }
  
  /* ===== 小游戏：星光猎手 ===== */
  const gameStage = $("#gameStage");
  const gameStartBtn = $("#gameStartBtn");
  const gameRetryBtn = $("#gameRetryBtn");
  const gameTimeEl = $("#gameTime");
  const gameScoreEl = $("#gameScore");
  const gameTip = $("#gameTip");
  
  let gameTimer = null;
  let spawnTimer = null;
  
  // 星星点击锚点：更大
  const STAR_SIZE = 44;       // CSS改成 44px
  const STAR_SAFE_PAD = 14;   // 左右留白
  
  function setGameHUD() {
    if (gameTimeEl) gameTimeEl.textContent = state.gameTimeLeft.toFixed(1);
    if (gameScoreEl) gameScoreEl.textContent = `${state.gameScore}`;
  }
  
  function resetGame() {
    state.gameRunning = false;
    state.gameTimeLeft = 20.0;
    state.gameScore = 0;
    state.combo = 0;
    state.lastHitAt = 0;
    state.gameWon = state.gameWon; // 我不动这个，只由通关来置 true
  
    clearInterval(gameTimer);
    clearInterval(spawnTimer);
  
    if (gameStage) $$(".star").forEach((s) => s.remove());
    setGameHUD();
  
    if (gameRetryBtn) gameRetryBtn.disabled = true;
    if (gameTip) gameTip.textContent = "提示：蓝星会加时，金星会暴击。";
  }
  
  function startGame() {
    if (!gameStage) return;
  
    // 我开局不重置 gameWon（通关过就通关过了）
    const keepWon = state.gameWon;
  
    resetGame();
    state.gameWon = keepWon;
    state.gameRunning = true;
  
    const center = gameStage.querySelector(".game-center");
    if (center) center.style.display = "none";
  
    if (gameRetryBtn) gameRetryBtn.disabled = true;
    setGameHUD();
  
    const startAt = performance.now();
  
    gameTimer = setInterval(() => {
      const elapsed = (performance.now() - startAt) / 1000;
      const left = Math.max(0, 20 - elapsed);
      state.gameTimeLeft = left;
      setGameHUD();
      if (left <= 0) endGame(false);
    }, 50);
  
    spawnTimer = setInterval(() => {
      const t = 20 - state.gameTimeLeft;
      let rate = 520;
      if (t > 6 && t <= 14) rate = 420;
      if (t > 14) rate = 320;
      if (Math.random() < (520 / rate) * 0.55) spawnStar();
    }, 120);
  }
  
  function endGame(win) {
    if (!state.gameRunning) return;
    state.gameRunning = false;
  
    clearInterval(gameTimer);
    clearInterval(spawnTimer);
  
    if (gameRetryBtn) gameRetryBtn.disabled = false;
  
    const center = gameStage ? gameStage.querySelector(".game-center") : null;
    if (center) {
      center.style.display = "grid";
      const title = center.querySelector(".game-title");
      const desc = center.querySelector(".game-desc");
      if (title && desc) {
        if (win) {
          title.textContent = "通关！";
          desc.textContent = "你把 22 颗星都捞住了。";
        } else {
          title.textContent = "差一点点";
          desc.textContent = "没关系，再来一次也算你赢。";
        }
      }
    }
  
    if (win) {
      unlockAch("game");
      fireworks(24);
  
      // 关键：通关后把运气值解锁到 100
      unlockLuckTo100();
  
      if (extraFireBtn) extraFireBtn.disabled = false;
    } else {
      if (gameTip) gameTip.textContent = "提示：金星很猛，蓝星能续命，粉星有连击。";
    }
  }
  
  function spawnStar() {
    if (!gameStage || !state.gameRunning) return;
  
    const star = document.createElement("div");
    star.className = "star normal";
  
    const r = Math.random();
    let type = "normal";
    if (r < 0.10) type = "gold";
    else if (r < 0.18) type = "blue";
    else if (r < 0.32) type = "pink";
  
    star.classList.remove("normal");
    star.classList.add(type);
  
    const stageRect = gameStage.getBoundingClientRect();
    const maxX = Math.max(STAR_SAFE_PAD, stageRect.width - STAR_SIZE - STAR_SAFE_PAD);
    const x = Math.random() * (maxX - STAR_SAFE_PAD) + STAR_SAFE_PAD;
  
    star.style.left = `${x}px`;
    star.style.top = `-${STAR_SIZE}px`;
  
    const t = 20 - state.gameTimeLeft;
    let dur = 2400;
    if (t > 6 && t <= 14) dur = 2100;
    if (t > 14) dur = 1850;
    if (type === "gold") dur -= 200;
  
    star.style.animation = `fall ${dur}ms linear forwards`;
  
    star.addEventListener("click", (e) => {
      e.stopPropagation();
      collectStar(star, type);
    });
  
    star.addEventListener("animationend", () => star.remove());
    gameStage.appendChild(star);
  }
  
  function collectStar(star, type) {
    if (!state.gameRunning) return;
  
    const now = performance.now();
    if (now - state.lastHitAt <= 900) state.combo += 1;
    else state.combo = 1;
    state.lastHitAt = now;
  
    let add = 1;
  
    if (type === "gold") add = 3;
    if (type === "blue") {
      add = 1;
      state.gameTimeLeft = Math.min(22.0, state.gameTimeLeft + 1.0);
      toast("加时 +1s");
    }
    if (type === "pink") {
      add = 1;
      if (state.combo >= 3) {
        add += 2;
        toast("连击 +2");
        state.combo = 1;
      }
    }
  
    state.gameScore += add;
    setGameHUD();
  
    const rect = star.getBoundingClientRect();
    burst(rect.left + rect.width / 2, rect.top + rect.height / 2, 10);
  
    star.remove();
  
    if (state.gameScore >= state.gameTarget) endGame(true);
  }
  
  if (gameStartBtn) gameStartBtn.addEventListener("click", startGame);
  if (gameRetryBtn) gameRetryBtn.addEventListener("click", startGame);
  
  resetGame();
  
  /* ===== 终极彩蛋：10秒内点击“22”三次 → 密语入口 ===== */
  const hero22Hit = $("#hero22Hit");
  const spellModal = $("#spellModal");
  const spellClose = $("#spellClose");
  const spellInput = $("#spellInput");
  const spellBtn = $("#spellBtn");
  const spellInfo = $("#spellInfo");
  
  const finalModal = $("#finalModal");
  const finalClose = $("#finalClose");
  
  const SPELL = "天空之城";
  
  function openSpell() {
    if (!spellModal) return;
    if (spellInfo) spellInfo.textContent = "";
    if (spellInput) spellInput.value = "";
  
    if (state.spellUnlocked) {
      openFinal();
      return;
    }
  
    openModal(spellModal);
    setTimeout(() => spellInput && spellInput.focus(), 50);
  }
  
  function trySpell() {
    if (!spellInput || !spellInfo) return;
    const value = spellInput.value.trim();
    if (value === SPELL) {
      state.spellUnlocked = true;
      closeModal(spellModal);
      unlockAch("spell");
      openFinal();
    } else {
      spellInfo.textContent = "不对，再想想。";
    }
  }
  
  function openFinal() {
    openModal(finalModal);
    fireworks(32);
  }
  
  // 10秒窗口内三击
  let hitTimes = [];
  const HIT_WINDOW_MS = 10000;
  const HIT_NEED = 3;
  let lastTriggerAt = 0;
  
  if (hero22Hit) {
    hero22Hit.addEventListener("click", (e) => {
      e.stopPropagation();
  
      const now = Date.now();
  
      // 防止疯狂连触重复弹窗
      if (now - lastTriggerAt < 800) return;
  
      hitTimes.push(now);
      hitTimes = hitTimes.filter((t) => now - t <= HIT_WINDOW_MS);
  
      // 轻微反馈（不改外观，只提示）
      const remain = HIT_NEED - hitTimes.length;
      if (remain > 0) toast(`再点 ${remain} 次`);
  
      const rect = hero22Hit.getBoundingClientRect();
      burst(rect.left + rect.width / 2, rect.top + rect.height / 2, 8);
  
      if (hitTimes.length >= HIT_NEED) {
        hitTimes = [];
        lastTriggerAt = now;
        openSpell();
      }
    });
  }
  
  if (spellClose) spellClose.addEventListener("click", () => closeModal(spellModal));
  if (spellModal) spellModal.addEventListener("click", (e) => { if (e.target === spellModal) closeModal(spellModal); });
  if (spellBtn) spellBtn.addEventListener("click", trySpell);
  if (spellInput) spellInput.addEventListener("keydown", (e) => { if (e.key === "Enter") trySpell(); });
  
  if (finalClose) finalClose.addEventListener("click", () => closeModal(finalModal));
  if (finalModal) finalModal.addEventListener("click", (e) => { if (e.target === finalModal) closeModal(finalModal); });
  
  /* ===== 让 stats 的 reveal 之前先把 luck 初始值设到 0（避免闪一下） ===== */
  setLuck(0, "当前状态：暂定 80 / 100（通关小游戏解锁 100）");
  