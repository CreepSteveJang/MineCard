/* ==========================================================================
   MineCard — logique du jeu
   ========================================================================== */

(() => {
  'use strict';

  const DATA = window.MINECARD_DATA;

  if (!DATA || !Array.isArray(DATA.cards)) {
    document.body.innerHTML =
      '<div style="padding:48px;font-family:monospace;color:#fff;background:#070b10;min-height:100vh">' +
      'Impossible de charger les cartes. Vérifie que <b>data/cards.js</b> est bien présent.' +
      '</div>';
    return;
  }

  const CARDS = DATA.cards;
  const BY_ID = new Map(CARDS.map((card) => [card.id, card]));
  const TOTAL = CARDS.length;
  const RARITY_ORDER = ['common', 'uncommon', 'rare', 'super', 'ultra', 'legendary'];
  const RARITY_RANK = Object.fromEntries(RARITY_ORDER.map((r, i) => [r, i]));
  const RARITY_INFO = Object.fromEntries(DATA.rarities.map((r) => [r.id, r]));
  const RARITY_LABEL = Object.fromEntries(DATA.rarities.map((r) => [r.id, r.label]));
  const RARITY_COLOR = {
    common: '#9aa7b8',
    uncommon: '#45d17a',
    rare: '#3b9dff',
    super: '#b06cff',
    ultra: '#ff8a3d',
    legendary: '#ffd45e',
  };
  const RARITY_COUNTS = Object.fromEntries(RARITY_ORDER.map((r) => [r, CARDS.filter((c) => c.rarity === r).length]));
  const LEGENDARY_TOTAL = RARITY_COUNTS.legendary;
  const CATEGORY_ORDER = [
    'Entité', 'Arme', 'Armure', 'Outil', 'Nourriture', 'Potion', 'Matériau',
    'Bloc', 'Nature', 'Redstone', 'Décoration', 'Transport', 'Musique',
    'Spécial', 'Œuf',
  ];
  const CATEGORIES = [...new Set(CARDS.map((c) => c.category))].sort((a, b) => {
    const ia = CATEGORY_ORDER.indexOf(a);
    const ib = CATEGORY_ORDER.indexOf(b);
    return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a.localeCompare(b, 'fr');
  });
  const CATEGORY_COUNTS = Object.fromEntries(
    CATEGORIES.map((cat) => [cat, CARDS.filter((c) => c.category === cat).length])
  );

  const MAX_BOOSTERS = 10;
  const REGEN_MS = 10 * 60 * 1000;
  const LEGACY_SAVE_KEY = 'minecard.save.v1';
  const ACCOUNTS_KEY = 'minecard.accounts.v1';
  const SESSION_KEY = 'minecard.session.v1';
  const ACCOUNT_SAVE_PREFIX = 'minecard.save.account.';
  const PAGE_SIZE = 96;
  const PACK_SIZE = 5;
  const BASE_WEIGHTS = {
    common: 0.48,
    uncommon: 0.30,
    rare: 0.15,
    super: 0.055,
    ultra: 0.012,
    legendary: 0.003,
  };
  const HIT_WEIGHTS = {
    rare: 0.72,
    super: 0.19,
    ultra: 0.07,
    legendary: 0.02,
  };
  const RARITY_POOLS = Object.fromEntries(
    RARITY_ORDER.map((r) => [r, CARDS.filter((c) => c.rarity === r)])
  );

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

  const clamp = (n, min, max) => Math.min(max, Math.max(min, n));
  const pad3 = (n) => String(n).padStart(3, '0');
  const formatNumber = (n) => new Intl.NumberFormat('fr-FR').format(n);
  const formatPercent = (n, digits = 1) =>
    new Intl.NumberFormat('fr-FR', {
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    }).format(n) + ' %';
  const formatTime = (ms) => {
    const total = Math.max(0, Math.ceil(ms / 1000));
    const m = Math.floor(total / 60);
    const s = total % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };
  const formatDate = (ts) =>
    new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(ts));
  const formatDateShort = (ts) =>
    new Intl.DateTimeFormat('fr-FR', {
      day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit',
    }).format(new Date(ts));
  const formatDateOnly = (ts) =>
    new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium' }).format(new Date(ts));
  const normalizeText = (str) =>
    String(str).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const escapeHtml = (str) =>
    String(str).replace(/[&<>"']/g, (ch) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    }[ch]));
  const escapeAttr = escapeHtml;

  const rarityRankOf = (rarity) => RARITY_RANK[rarity] ?? 0;
  const rarityColorOf = (rarity) => RARITY_COLOR[rarity] || RARITY_COLOR.common;
  const maxRarity = (a, b) => (rarityRankOf(a) >= rarityRankOf(b) ? a : b);

  const PACK_INNER_HTML = `
    <span class="pack-crimp pack-crimp-top"></span>
    <span class="pack-body">
      <span class="pack-shine"></span>
      <span class="pack-brand">MINECARD</span>
      <span class="pack-serie">SÉRIE 1</span>
      <span class="creeper-face" aria-hidden="true">
        <span class="cf-eye cf-eye-l"></span>
        <span class="cf-eye cf-eye-r"></span>
        <span class="cf-mouth"></span>
      </span>
      <span class="pack-footer"><b>5</b> CARTES</span>
    </span>
    <span class="pack-crimp pack-crimp-bottom"></span>
  `;

  /* ------------------------------------------------------------------------
     Sauvegarde
     ------------------------------------------------------------------------ */

  function defaultState() {
    return {
      version: 1,
      boosters: MAX_BOOSTERS,
      nextAt: null,
      collection: {},
      opened: 0,
      history: [],
      recent: [],
      sound: true,
      createdAt: Date.now(),
    };
  }

  function normalizeState(input) {
    const base = defaultState();
    if (!input || typeof input !== 'object') return base;
    const out = { ...base, ...input };

    out.boosters = clamp(Math.floor(Number(out.boosters) || 0), 0, MAX_BOOSTERS);
    out.nextAt = Number.isFinite(Number(out.nextAt)) ? Number(out.nextAt) : null;
    out.opened = Math.max(0, Math.floor(Number(out.opened) || 0));
    out.sound = out.sound !== false;
    out.collection = out.collection && typeof out.collection === 'object' ? out.collection : {};
    out.history = Array.isArray(out.history) ? out.history.slice(0, 50) : [];
    out.recent = Array.isArray(out.recent) ? out.recent.filter((id) => BY_ID.has(id)).slice(0, 12) : [];

    for (const [id, entry] of Object.entries(out.collection)) {
      if (!BY_ID.has(id) || !entry || typeof entry !== 'object') {
        delete out.collection[id];
        continue;
      }
      entry.count = Math.max(0, Math.floor(Number(entry.count) || 0));
      if (!entry.count) {
        delete out.collection[id];
        continue;
      }
      entry.firstAt = Number(entry.firstAt) || Date.now();
      entry.lastAt = Number(entry.lastAt) || entry.firstAt;
    }

    if (out.boosters >= MAX_BOOSTERS) out.nextAt = null;
    else if (!out.nextAt) out.nextAt = Date.now() + REGEN_MS;

    return out;
  }

  function accountSaveKey(accountId) {
    return `${ACCOUNT_SAVE_PREFIX}${accountId}`;
  }

  function readSaveRaw(key) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return null;
      return normalizeState(JSON.parse(raw));
    } catch (err) {
      console.warn('Sauvegarde illisible :', key, err);
      return null;
    }
  }

  function loadLegacyState() {
    return readSaveRaw(LEGACY_SAVE_KEY);
  }

  function hasLegacyProgress(save) {
    if (!save) return false;
    return Boolean(
      save.opened > 0 ||
      (save.history && save.history.length) ||
      Object.keys(save.collection || {}).length > 0 ||
      save.boosters < MAX_BOOSTERS
    );
  }

  function loadStateForAccount(account) {
    if (!account) return defaultState();
    return readSaveRaw(accountSaveKey(account.id)) || defaultState();
  }

  let activeAccount = null;
  let state = defaultState();

  function saveState() {
    if (!activeAccount) return;
    try {
      localStorage.setItem(accountSaveKey(activeAccount.id), JSON.stringify(state));
    } catch (err) {
      console.warn('Impossible de sauvegarder :', err);
    }
  }

  /* ------------------------------------------------------------------------
     Comptes locaux
     ------------------------------------------------------------------------ */

  function loadAccountStore() {
    try {
      const raw = localStorage.getItem(ACCOUNTS_KEY);
      if (!raw) return { version: 1, accounts: [] };
      const parsed = JSON.parse(raw);
      if (!parsed || !Array.isArray(parsed.accounts)) return { version: 1, accounts: [] };
      parsed.accounts = parsed.accounts.filter(
        (account) =>
          account &&
          typeof account.id === 'string' &&
          typeof account.username === 'string' &&
          typeof account.salt === 'string' &&
          typeof account.hash === 'string'
      );
      return parsed;
    } catch (err) {
      console.warn('Comptes illisibles :', err);
      return { version: 1, accounts: [] };
    }
  }

  function saveAccountStore(store) {
    localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(store));
  }

  function normalizeUsername(name) {
    return normalizeText(String(name || '').trim());
  }

  function findAccountByName(store, name) {
    const wanted = normalizeUsername(name);
    return store.accounts.find((account) => normalizeUsername(account.username) === wanted) || null;
  }

  function makeAccountId() {
    if (window.crypto?.randomUUID) return window.crypto.randomUUID();
    return `acc_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
  }

  function randomHex(byteLength = 16) {
    const bytes = new Uint8Array(byteLength);
    if (window.crypto?.getRandomValues) {
      window.crypto.getRandomValues(bytes);
    } else {
      for (let i = 0; i < bytes.length; i += 1) bytes[i] = Math.floor(Math.random() * 256);
    }
    return [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');
  }

  async function hashPassword(password, salt) {
    const bytes = new TextEncoder().encode(`${salt}:${password}`);
    if (window.crypto?.subtle) {
      const digest = await window.crypto.subtle.digest('SHA-256', bytes);
      return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
    }
    let h1 = 0x811c9dc5;
    let h2 = 0x1000193;
    for (const byte of bytes) {
      h1 ^= byte;
      h1 = Math.imul(h1, 0x01000193);
      h2 = Math.imul(h2 ^ byte, 0x85ebca6b);
    }
    return (h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0');
  }

  function readSession() {
    try {
      const raw = localStorage.getItem(SESSION_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed.accountId === 'string' ? parsed.accountId : null;
    } catch {
      return null;
    }
  }

  function writeSession(accountId) {
    try {
      localStorage.setItem(SESSION_KEY, JSON.stringify({ accountId, at: Date.now() }));
    } catch (err) {
      console.warn('Session non enregistrée :', err);
    }
  }

  function clearSession() {
    try {
      localStorage.removeItem(SESSION_KEY);
    } catch {
      /* ignore */
    }
  }

  /* ------------------------------------------------------------------------
     Éléments du DOM
     ------------------------------------------------------------------------ */

  const el = {
    bgStars: $('#bgStars'),

    authScreen: $('#authScreen'),
    authPanel: $('#authPanel'),
    authTabLogin: $('#authTabLogin'),
    authTabRegister: $('#authTabRegister'),
    authStatus: $('#authStatus'),
    loginForm: $('#loginForm'),
    registerForm: $('#registerForm'),
    loginUsername: $('#loginUsername'),
    loginPassword: $('#loginPassword'),
    loginError: $('#loginError'),
    registerUsername: $('#registerUsername'),
    registerPassword: $('#registerPassword'),
    registerPassword2: $('#registerPassword2'),
    registerError: $('#registerError'),
    legacyImportRow: $('#legacyImportRow'),
    legacyImport: $('#legacyImport'),
    authAccountList: $('#authAccountList'),

    accountBtn: $('#accountBtn'),
    accountMenu: $('#accountMenu'),
    accountAvatar: $('#accountAvatar'),
    accountName: $('#accountName'),
    accountMenuAvatar: $('#accountMenuAvatar'),
    accountMenuName: $('#accountMenuName'),
    accountMenuSince: $('#accountMenuSince'),
    accountMenuUnique: $('#accountMenuUnique'),
    accountMenuOpened: $('#accountMenuOpened'),
    accountSwitchBtn: $('#accountSwitchBtn'),
    accountLogoutBtn: $('#accountLogoutBtn'),

    navCollectionCount: $('#navCollectionCount'),
    headerBoosterCount: $('#headerBoosterCount'),
    headerTimer: $('#headerTimer'),
    headerTimerText: $('#headerTimerText'),
    timerDot: $('#timerDot'),
    soundToggle: $('#soundToggle'),
    soundOn: $('.icon-sound-on'),
    soundOff: $('.icon-sound-off'),

    heroUnique: $('#heroUnique'),
    heroOpened: $('#heroOpened'),
    heroCompletion: $('#heroCompletion'),

    packStack: $('#packStack'),
    openBoosterBtn: $('#openBoosterBtn'),
    reserveCount: $('#reserveCount'),
    reservePips: $('#reservePips'),
    regenLine: $('#regenLine'),
    regenText: $('#regenText'),
    regenTime: $('#regenTime'),
    regenBar: $('#regenBar'),

    collectionRing: $('#collectionRing'),
    ringPercent: $('#ringPercent'),
    sideUnique: $('#sideUnique'),
    sideTotal: $('#sideTotal'),
    sideDupes: $('#sideDupes'),
    rarityMiniBars: $('#rarityMiniBars'),
    rarityOdds: $('#rarityOdds'),
    recentGrid: $('#recentGrid'),

    collectionUnique: $('#collectionUnique'),
    collectionBar: $('#collectionBar'),
    collectionPercent: $('#collectionPercent'),
    searchInput: $('#searchInput'),
    clearSearch: $('#clearSearch'),
    rarityFilters: $('#rarityFilters'),
    categoryFilter: $('#categoryFilter'),
    sortSelect: $('#sortSelect'),
    ownedOnly: $('#ownedOnly'),
    cardGrid: $('#cardGrid'),
    collectionResults: $('#collectionResults'),
    collectionEmpty: $('#collectionEmpty'),
    loadMoreWrap: $('#loadMoreWrap'),
    loadMoreBtn: $('#loadMoreBtn'),
    loadMoreInfo: $('#loadMoreInfo'),
    resetFilters: $('#resetFilters'),

    statOpened: $('#statOpened'),
    statUnique: $('#statUnique'),
    statUniqueSub: $('#statUniqueSub'),
    statCompletion: $('#statCompletion'),
    statLegendary: $('#statLegendary'),
    statLegendarySub: $('#statLegendarySub'),
    rarityProgress: $('#rarityProgress'),
    categoryBreakdown: $('#categoryBreakdown'),
    historyCount: $('#historyCount'),
    historyList: $('#historyList'),
    exportBtn: $('#exportBtn'),
    importBtn: $('#importBtn'),
    importFile: $('#importFile'),
    resetBtn: $('#resetBtn'),

    openingOverlay: $('#openingOverlay'),
    openingStage: $('#openingStage'),
    openingEyebrow: $('#openingEyebrow'),
    openingTitle: $('#openingTitle'),
    openingSubtitle: $('#openingSubtitle'),
    openingPackWrap: $('#openingPackWrap'),
    openingPack: $('#openingPack'),
    closeOpening: $('#closeOpening'),
    revealArea: $('#revealArea'),
    revealGrid: $('#revealGrid'),
    revealActions: $('#revealActions'),
    revealSummary: $('#revealSummary'),
    revealAllBtn: $('#revealAllBtn'),
    skipRevealBtn: $('#skipRevealBtn'),
    summaryNew: $('#summaryNew'),
    summaryDupes: $('#summaryDupes'),
    summaryBest: $('#summaryBest'),
    openAnotherBtn: $('#openAnotherBtn'),
    viewCollectionBtn: $('#viewCollectionBtn'),
    overlayTimer: $('#overlayTimer'),

    cardModal: $('#cardModal'),
    modalCardContent: $('#modalCardContent'),
    toastStack: $('#toastStack'),
    fxLayer: $('#fxLayer'),
  };

  const ui = {
    view: 'boosters',
    filters: {
      rarity: 'all',
      category: 'all',
      search: '',
      ownedOnly: false,
      sort: 'number',
    },
    pageSize: PAGE_SIZE,
    opening: null,
    modalOpen: false,
    lastFocus: null,
  };

  let lastTimerText = '';
  let lastTimerState = '';
  let authBusy = false;

  /* ------------------------------------------------------------------------
     Initialisation
     ------------------------------------------------------------------------ */

  function init() {
    buildBackground();
    buildStaticUI();
    bindEvents();
    initAccounts();

    setInterval(tick, 1000);
  }

  /* ------------------------------------------------------------------------
     Connexion, inscription et session
     ------------------------------------------------------------------------ */

  function initAccounts() {
    const store = loadAccountStore();
    const sessionId = readSession();
    const account = sessionId ? store.accounts.find((item) => item.id === sessionId) : null;

    if (account) {
      startGame(account, { fromSession: true });
    } else {
      clearSession();
      showAuthScreen({ tab: 'login' });
    }
  }

  function startGame(account, { fromSession = false } = {}) {
    activeAccount = account;
    state = loadStateForAccount(account);
    writeSession(account.id);

    el.authScreen.hidden = true;
    document.body.classList.remove('auth-locked');
    document.body.classList.remove('no-scroll');
    el.authStatus.hidden = true;
    el.loginForm.reset();
    el.registerForm.reset();
    hideAuthErrors();
    closeAccountMenu();

    updateAccountUI();
    renderAll();
    tick();

    const hash = location.hash.replace('#', '');
    showView(['boosters', 'collection', 'stats'].includes(hash) ? hash : 'boosters', {
      skipHash: true,
      instant: true,
    });
    window.scrollTo({ top: 0, behavior: 'auto' });

    if (!fromSession) {
      toast(`Bienvenue, ${account.username} !`, 'success');
      playSound('ready');
    }
  }

  function showAuthScreen({ tab = 'login', message = '' } = {}) {
    activeAccount = null;
    state = defaultState();

    document.body.classList.add('auth-locked');
    document.body.classList.remove('no-scroll');
    el.authScreen.hidden = false;
    el.authStatus.textContent = message;
    el.authStatus.hidden = !message;

    closeAccountMenu();
    hideAuthErrors();
    setAuthTab(tab);
    updateAuthLegacyRow();
    renderAuthAccountList();
  }

  function setAuthTab(tab, { focus = true } = {}) {
    const isLogin = tab !== 'register';
    el.authTabLogin.classList.toggle('active', isLogin);
    el.authTabRegister.classList.toggle('active', !isLogin);
    el.authTabLogin.setAttribute('aria-selected', String(isLogin));
    el.authTabRegister.setAttribute('aria-selected', String(!isLogin));
    el.loginForm.hidden = !isLogin;
    el.registerForm.hidden = isLogin;
    hideAuthErrors();

    if (focus && window.matchMedia?.('(pointer: fine)').matches) {
      requestAnimationFrame(() => {
        (isLogin ? el.loginUsername : el.registerUsername)?.focus({ preventScroll: true });
      });
    }
  }

  function hideAuthErrors() {
    if (el.loginError) {
      el.loginError.hidden = true;
      el.loginError.textContent = '';
    }
    if (el.registerError) {
      el.registerError.hidden = true;
      el.registerError.textContent = '';
    }
  }

  function showAuthError(node, message) {
    if (!node) return;
    node.textContent = message;
    node.hidden = false;
    node.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  function setAuthBusy(busy) {
    authBusy = busy;
    $$('button[type="submit"]', el.authScreen).forEach((button) => {
      button.disabled = busy;
    });
  }

  function updateAuthLegacyRow() {
    const legacy = loadLegacyState();
    const hasProgress = hasLegacyProgress(legacy);
    el.legacyImportRow.hidden = !hasProgress;
    el.legacyImport.checked = hasProgress;
  }

  function renderAuthAccountList() {
    const store = loadAccountStore();
    const accounts = [...store.accounts].sort((a, b) => (b.lastLoginAt || 0) - (a.lastLoginAt || 0));

    if (!accounts.length) {
      el.authAccountList.hidden = true;
      el.authAccountList.replaceChildren();
      return;
    }

    el.authAccountList.hidden = false;
    const label = document.createElement('span');
    label.className = 'auth-accounts-label';
    label.textContent = 'Comptes sur cet appareil';

    const frag = document.createDocumentFragment();
    frag.appendChild(label);
    for (const account of accounts) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'auth-account';
      btn.dataset.account = account.username;
      btn.innerHTML = `
        <span>${escapeHtml(account.username)}</span>
        <small>${account.lastLoginAt ? formatDateOnly(account.lastLoginAt) : 'Nouveau'}</small>
      `;
      frag.appendChild(btn);
    }
    el.authAccountList.replaceChildren(frag);
  }

  async function handleLogin(event) {
    event.preventDefault();
    if (authBusy) return;

    hideAuthErrors();
    const username = el.loginUsername.value.trim();
    const password = el.loginPassword.value;

    if (!username || !password) {
      showAuthError(el.loginError, 'Renseigne ton nom de joueur et ton mot de passe.');
      return;
    }

    const store = loadAccountStore();
    const account = findAccountByName(store, username);
    if (!account) {
      showAuthError(el.loginError, 'Nom de joueur ou mot de passe incorrect.');
      return;
    }

    setAuthBusy(true);
    try {
      const hash = await hashPassword(password, account.salt);
      if (hash !== account.hash) {
        showAuthError(el.loginError, 'Nom de joueur ou mot de passe incorrect.');
        return;
      }

      account.lastLoginAt = Date.now();
      saveAccountStore(store);
      startGame(account);
    } catch (err) {
      console.warn('Connexion impossible :', err);
      showAuthError(el.loginError, 'Connexion impossible. Réessaie dans un instant.');
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleRegister(event) {
    event.preventDefault();
    if (authBusy) return;

    hideAuthErrors();
    const username = el.registerUsername.value.trim();
    const password = el.registerPassword.value;
    const confirmation = el.registerPassword2.value;

    if (!/^[a-zA-Z0-9À-ÖØ-öø-ÿ_-]{3,20}$/.test(username)) {
      showAuthError(el.registerError, 'Choisis un nom de 3 à 20 caractères (lettres, chiffres, _ ou -).');
      return;
    }
    if (password.length < 4) {
      showAuthError(el.registerError, 'Ton mot de passe doit contenir au moins 4 caractères.');
      return;
    }
    if (password !== confirmation) {
      showAuthError(el.registerError, 'Les deux mots de passe ne correspondent pas.');
      return;
    }

    const store = loadAccountStore();
    if (findAccountByName(store, username)) {
      showAuthError(el.registerError, 'Ce nom de joueur est déjà utilisé sur cet appareil.');
      return;
    }

    setAuthBusy(true);
    try {
      const salt = randomHex(16);
      const hash = await hashPassword(password, salt);
      const account = {
        id: makeAccountId(),
        username,
        salt,
        hash,
        createdAt: Date.now(),
        lastLoginAt: Date.now(),
      };

      const importLegacy = !el.legacyImportRow.hidden && el.legacyImport.checked;
      const legacy = importLegacy ? loadLegacyState() : null;
      const legacyImported = Boolean(legacy && hasLegacyProgress(legacy));

      if (legacyImported) {
        localStorage.setItem(accountSaveKey(account.id), JSON.stringify(legacy));
        localStorage.removeItem(LEGACY_SAVE_KEY);
      }

      store.accounts.push(account);
      saveAccountStore(store);
      startGame(account);

      if (legacyImported) {
        toast('Progression locale importée sur ton compte.', 'success', 3800);
      }
    } catch (err) {
      console.warn('Création du compte impossible :', err);
      showAuthError(el.registerError, 'Création impossible. Vérifie l’espace de stockage du navigateur.');
    } finally {
      setAuthBusy(false);
    }
  }

  function logoutAccount(mode = 'logout') {
    if (!activeAccount) return;

    saveState();
    clearSession();
    closeOpening();
    closeCardModal();
    closeAccountMenu();
    activeAccount = null;
    state = defaultState();
    setAuthBusy(false);

    showAuthScreen({
      tab: 'login',
      message:
        mode === 'switch'
          ? 'Choisis un autre compte ou crées-en un nouveau.'
          : 'Tu es déconnecté. À bientôt !',
    });
  }

  function updateAccountUI() {
    if (!activeAccount) return;

    const initial = (activeAccount.username || '?').trim().charAt(0).toUpperCase() || '?';
    el.accountAvatar.textContent = initial;
    el.accountMenuAvatar.textContent = initial;
    el.accountName.textContent = activeAccount.username;
    el.accountMenuName.textContent = activeAccount.username;
    el.accountMenuSince.textContent = activeAccount.createdAt
      ? `Compte créé le ${formatDateOnly(activeAccount.createdAt)}`
      : 'Compte local';

    const unique = Object.keys(state.collection).length;
    el.accountMenuUnique.textContent = `${formatNumber(unique)} carte${unique > 1 ? 's' : ''}`;
    el.accountMenuOpened.textContent = `${formatNumber(state.opened)} booster${state.opened > 1 ? 's' : ''}`;
  }

  function toggleAccountMenu(force) {
    if (!activeAccount) return;
    const open = typeof force === 'boolean' ? force : el.accountMenu.hidden;
    el.accountMenu.hidden = !open;
    el.accountBtn.setAttribute('aria-expanded', String(open));
  }

  function closeAccountMenu() {
    if (!el.accountMenu) return;
    el.accountMenu.hidden = true;
    el.accountBtn.setAttribute('aria-expanded', 'false');
  }

  function buildBackground() {
    if (!el.bgStars) return;
    const frag = document.createDocumentFragment();
    for (let i = 0; i < 46; i += 1) {
      const star = document.createElement('span');
      star.className = 'bg-star';
      star.style.left = `${Math.random() * 100}%`;
      star.style.top = `${Math.random() * 72}%`;
      star.style.animationDelay = `${Math.random() * 4}s`;
      star.style.animationDuration = `${3 + Math.random() * 4}s`;
      if (Math.random() > 0.7) {
        star.style.width = '3px';
        star.style.height = '3px';
      }
      frag.appendChild(star);
    }
    el.bgStars.replaceChildren(frag);
  }

  function createPackElement(extraClass = '') {
    const pack = document.createElement('button');
    pack.type = 'button';
    pack.className = `pack ${extraClass}`.trim();
    pack.setAttribute('aria-label', 'Ouvrir un booster');
    pack.innerHTML = PACK_INNER_HTML;
    pack.addEventListener('click', startOpening);
    return pack;
  }

  function buildStaticUI() {
    el.packStack.appendChild(createPackElement());

    // Filtres de rareté
    const chips = document.createDocumentFragment();
    const allChip = document.createElement('button');
    allChip.type = 'button';
    allChip.className = 'chip active';
    allChip.dataset.rarity = 'all';
    allChip.style.setProperty('--rc', '#6ecb63');
    allChip.innerHTML = '<span class="dot"></span>Toutes';
    allChip.title = `${formatNumber(TOTAL)} cartes`;
    chips.appendChild(allChip);

    for (const rarity of RARITY_ORDER) {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'chip';
      chip.dataset.rarity = rarity;
      chip.style.setProperty('--rc', rarityColorOf(rarity));
      chip.innerHTML = `<span class="dot"></span>${escapeHtml(RARITY_LABEL[rarity])}`;
      chip.title = `${formatNumber(RARITY_COUNTS[rarity])} cartes`;
      chips.appendChild(chip);
    }
    el.rarityFilters.replaceChildren(chips);

    // Catégories
    const options = document.createDocumentFragment();
    const allOption = document.createElement('option');
    allOption.value = 'all';
    allOption.textContent = 'Toutes les catégories';
    options.appendChild(allOption);
    for (const category of CATEGORIES) {
      const option = document.createElement('option');
      option.value = category;
      option.textContent = `${category} (${CATEGORY_COUNTS[category]})`;
      options.appendChild(option);
    }
    el.categoryFilter.replaceChildren(options);

    // Pips de réserve
    const pips = document.createDocumentFragment();
    for (let i = 0; i < MAX_BOOSTERS; i += 1) {
      const pip = document.createElement('span');
      pip.className = 'pip';
      pip.dataset.index = String(i);
      pips.appendChild(pip);
    }
    el.reservePips.replaceChildren(pips);

    // Chances par booster
    const odds = document.createDocumentFragment();
    for (const rarity of RARITY_ORDER) {
      const weight = BASE_WEIGHTS[rarity];
      const row = document.createElement('div');
      row.className = 'odds-row';
      row.style.setProperty('--rc', rarityColorOf(rarity));
      const barWidth = Math.max(3, Math.pow(weight, 0.45) * 100);
      row.innerHTML = `
        <span class="odds-dot"></span>
        <span class="odds-label">${escapeHtml(RARITY_LABEL[rarity])}</span>
        <strong>${formatPercent(weight * 100)}</strong>
        <div class="odds-bar"><span style="width:${barWidth.toFixed(1)}%"></span></div>
      `;
      odds.appendChild(row);
    }
    el.rarityOdds.replaceChildren(odds);

    // Mini barres de progression
    const mini = document.createDocumentFragment();
    for (const rarity of RARITY_ORDER) {
      const row = document.createElement('div');
      row.className = 'mini-bar';
      row.style.setProperty('--rc', rarityColorOf(rarity));
      row.dataset.rarity = rarity;
      row.innerHTML = `
        <span>${escapeHtml(RARITY_LABEL[rarity])}</span>
        <div class="track"><div class="fill" style="width:0%"></div></div>
        <strong>0/${RARITY_COUNTS[rarity]}</strong>
      `;
      mini.appendChild(row);
    }
    el.rarityMiniBars.replaceChildren(mini);

    updateSoundUI();
  }

  /* ------------------------------------------------------------------------
     Événements
     ------------------------------------------------------------------------ */

  function bindEvents() {
    document.addEventListener('pointerdown', () => {
      if (state.sound) ensureAudio();
    }, { once: true });

    // Comptes
    el.authTabLogin.addEventListener('click', () => setAuthTab('login'));
    el.authTabRegister.addEventListener('click', () => setAuthTab('register'));
    el.loginForm.addEventListener('submit', handleLogin);
    el.registerForm.addEventListener('submit', handleRegister);
    el.authAccountList.addEventListener('click', (event) => {
      const btn = event.target.closest('.auth-account[data-account]');
      if (!btn) return;
      setAuthTab('login', { focus: false });
      el.loginUsername.value = btn.dataset.account;
      el.loginPassword.value = '';
      el.loginPassword.focus();
    });

    el.accountBtn.addEventListener('click', (event) => {
      event.stopPropagation();
      toggleAccountMenu();
    });
    el.accountMenu.addEventListener('click', (event) => {
      if (event.target.closest('button')) closeAccountMenu();
    });
    el.accountSwitchBtn.addEventListener('click', () => logoutAccount('switch'));
    el.accountLogoutBtn.addEventListener('click', () => logoutAccount('logout'));
    document.addEventListener('click', (event) => {
      if (!event.target.closest('.account-wrap')) closeAccountMenu();
    });

    document.addEventListener('click', (event) => {
      const nav = event.target.closest('[data-nav]');
      if (nav) {
        event.preventDefault();
        showView(nav.dataset.nav);
      }
    });

    el.openBoosterBtn.addEventListener('click', startOpening);
    el.openingPack.addEventListener('click', handlePackClick);
    el.closeOpening.addEventListener('click', closeOpening);
    $('.overlay-bg', el.openingOverlay)?.addEventListener('click', closeOpening);

    el.revealAllBtn.addEventListener('click', () => revealAll(false));
    el.skipRevealBtn.addEventListener('click', () => revealAll(true));
    el.revealGrid.addEventListener('click', handleRevealClick);
    el.openAnotherBtn.addEventListener('click', startAnotherPack);
    el.viewCollectionBtn.addEventListener('click', () => {
      closeOpening();
      showView('collection');
    });

    el.soundToggle.addEventListener('click', toggleSound);

    // Recherche et filtres
    let searchTimer = null;
    el.searchInput.addEventListener('input', () => {
      el.clearSearch.hidden = !el.searchInput.value;
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => {
        ui.filters.search = el.searchInput.value.trim();
        renderCollection(true);
      }, 160);
    });

    el.clearSearch.addEventListener('click', () => {
      el.searchInput.value = '';
      el.clearSearch.hidden = true;
      ui.filters.search = '';
      renderCollection(true);
      el.searchInput.focus();
    });

    el.rarityFilters.addEventListener('click', (event) => {
      const chip = event.target.closest('.chip[data-rarity]');
      if (!chip) return;
      setRarityFilter(chip.dataset.rarity);
    });

    el.categoryFilter.addEventListener('change', () => {
      ui.filters.category = el.categoryFilter.value;
      renderCollection(true);
    });

    el.sortSelect.addEventListener('change', () => {
      ui.filters.sort = el.sortSelect.value;
      renderCollection(true);
    });

    el.ownedOnly.addEventListener('change', () => {
      ui.filters.ownedOnly = el.ownedOnly.checked;
      renderCollection(true);
    });

    el.resetFilters.addEventListener('click', resetFilters);
    el.loadMoreBtn.addEventListener('click', () => {
      ui.pageSize += PAGE_SIZE;
      renderCollection(false);
    });

    el.cardGrid.addEventListener('click', (event) => {
      const card = event.target.closest('.card[data-id]');
      if (card) openCardModal(card.dataset.id);
    });

    el.recentGrid.addEventListener('click', (event) => {
      const item = event.target.closest('.recent-item[data-id]');
      if (item) openCardModal(item.dataset.id);
    });

    // Modale
    el.cardModal.addEventListener('click', (event) => {
      if (event.target.closest('[data-close-modal]')) closeCardModal();
    });

    el.modalCardContent.addEventListener('click', (event) => {
      const filterBtn = event.target.closest('[data-modal-filter]');
      if (!filterBtn) return;
      const type = filterBtn.dataset.modalFilter;
      const value = filterBtn.dataset.value;
      closeCardModal();
      if (type === 'rarity') {
        setRarityFilter(value);
      } else if (type === 'category') {
        ui.filters.category = value;
        el.categoryFilter.value = value;
        renderCollection(true);
      }
      showView('collection');
    });

    // Sauvegarde
    el.exportBtn.addEventListener('click', exportSave);
    el.importBtn.addEventListener('click', () => el.importFile.click());
    el.importFile.addEventListener('change', handleImportFile);
    el.resetBtn.addEventListener('click', resetProgress);

    // Clavier
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        if (!el.accountMenu.hidden) {
          closeAccountMenu();
          return;
        }
        if (!el.cardModal.hidden) {
          closeCardModal();
          return;
        }
        if (!el.openingOverlay.hidden) {
          closeOpening();
          return;
        }
      }

      if (event.code === 'Space' && !event.repeat) {
        if (!el.authScreen.hidden) return;

        const tag = document.activeElement?.tagName;
        if (['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON', 'A'].includes(tag)) return;

        if (!el.openingOverlay.hidden) {
          if (ui.opening?.phase === 'reveal') {
            event.preventDefault();
            revealAll(false);
          }
          return;
        }

        if (el.cardModal.hidden && ui.view === 'boosters') {
          event.preventDefault();
          startOpening();
        }
      }
    });

    // Reprise du timer après un onglet en arrière-plan
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) tick();
    });
    window.addEventListener('focus', tick);

    window.addEventListener('hashchange', () => {
      const name = location.hash.replace('#', '');
      if (['boosters', 'collection', 'stats'].includes(name)) {
        showView(name, { skipHash: true });
      }
    });
  }

  function showView(name, { skipHash = false, instant = false } = {}) {
    if (!activeAccount) return;
    if (!['boosters', 'collection', 'stats'].includes(name)) name = 'boosters';
    ui.view = name;

    $$('.view').forEach((view) => view.classList.toggle('active', view.dataset.view === name));
    $$('.nav-btn').forEach((btn) => btn.classList.toggle('active', btn.dataset.nav === name));

    if (!skipHash) {
      history.pushState(null, '', `#${name}`);
    }

    if (name === 'collection') {
      renderCollection(true);
    } else if (name === 'stats') {
      renderStats();
    }

    window.scrollTo({ top: 0, behavior: instant ? 'auto' : 'smooth' });
  }

  /* ------------------------------------------------------------------------
     Réserve et régénération
     ------------------------------------------------------------------------ */

  function tick() {
    if (!activeAccount) return;

    const now = Date.now();
    let gained = 0;

    if (state.boosters < MAX_BOOSTERS) {
      if (!state.nextAt) {
        state.nextAt = now + REGEN_MS;
        saveState();
      }

      while (state.boosters < MAX_BOOSTERS && now >= state.nextAt) {
        state.boosters += 1;
        gained += 1;
        if (state.boosters >= MAX_BOOSTERS) {
          state.nextAt = null;
        } else {
          state.nextAt += REGEN_MS;
        }
      }

      if (gained > 0) {
        saveState();
        updateBoosterUI();
        updateProgressUI();
        updateOverlayTimer();
        toast(
          gained === 1 ? 'Un nouveau booster est prêt !' : `${gained} boosters sont prêts !`,
          'success'
        );
        playSound('ready');
      }
    } else if (state.nextAt) {
      state.nextAt = null;
      saveState();
    }

    updateTimerUI(now);
  }

  function updateTimerUI(now = Date.now()) {
    const full = state.boosters >= MAX_BOOSTERS;
    let text = 'Plein';
    let stateClass = 'full';
    let remaining = 0;

    if (!full) {
      if (!state.nextAt) state.nextAt = now + REGEN_MS;
      remaining = Math.max(0, state.nextAt - now);
      text = formatTime(remaining);
      stateClass = remaining <= 60_000 ? 'ready' : 'waiting';
    }

    if (text !== lastTimerText) {
      lastTimerText = text;
      el.headerTimerText.textContent = text;
      if (full) {
        el.regenText.textContent = 'Réserve pleine';
        el.regenTime.textContent = '';
      } else {
        el.regenText.textContent = 'Prochain booster dans';
        el.regenTime.textContent = text;
      }
    }

    if (stateClass !== lastTimerState) {
      lastTimerState = stateClass;
      el.headerTimer.classList.toggle('full', full);
      el.headerTimer.classList.toggle('ready', stateClass === 'ready');
      el.regenLine.classList.toggle('full', full);
    }

    const progress = full ? 100 : clamp((1 - remaining / REGEN_MS) * 100, 0, 100);
    el.regenBar.style.width = `${progress.toFixed(2)}%`;

    if (ui.opening?.active && ui.opening.phase === 'summary') {
      updateOverlayTimer();
    }
  }

  function updateBoosterUI() {
    el.headerBoosterCount.textContent = String(state.boosters);
    el.reserveCount.textContent = `${state.boosters} / ${MAX_BOOSTERS}`;
    el.packStack.classList.toggle('is-empty', state.boosters <= 0);

    [...el.reservePips.children].forEach((pip, index) => {
      pip.classList.toggle('filled', index < state.boosters);
      pip.classList.toggle('next', index === state.boosters && state.boosters < MAX_BOOSTERS);
    });

    const hasBoosters = state.boosters > 0;
    el.openBoosterBtn.disabled = !hasBoosters;
    const label = el.openBoosterBtn.querySelector('.btn-label');
    if (label) label.textContent = hasBoosters ? 'Ouvrir un booster' : 'Plus de boosters';

    if (ui.opening?.active) {
      const canOpen = state.boosters > 0;
      el.openAnotherBtn.disabled = !canOpen;
      el.openAnotherBtn.textContent = canOpen ? 'Ouvrir un autre' : 'Plus de boosters';
    }
  }

  function updateOverlayTimer() {
    if (!ui.opening?.active || ui.opening.phase !== 'summary') return;
    if (state.boosters > 0) {
      el.overlayTimer.textContent = `${state.boosters} booster${state.boosters > 1 ? 's' : ''} restant${state.boosters > 1 ? 's' : ''} dans ta réserve.`;
    } else if (state.nextAt) {
      el.overlayTimer.textContent = `Prochain booster dans ${formatTime(state.nextAt - Date.now())}.`;
    } else {
      el.overlayTimer.textContent = '';
    }
  }

  /* ------------------------------------------------------------------------
     Progression
     ------------------------------------------------------------------------ */

  function collectionStats() {
    const ownedIds = Object.keys(state.collection).filter((id) => BY_ID.has(id));
    const unique = ownedIds.length;
    let total = 0;
    let dupes = 0;
    const byRarity = Object.fromEntries(RARITY_ORDER.map((r) => [r, 0]));
    const byCategory = Object.fromEntries(CATEGORIES.map((c) => [c, 0]));

    for (const id of ownedIds) {
      const card = BY_ID.get(id);
      const count = state.collection[id].count || 0;
      total += count;
      dupes += Math.max(0, count - 1);
      if (byRarity[card.rarity] !== undefined) byRarity[card.rarity] += 1;
      if (byCategory[card.category] !== undefined) byCategory[card.category] += 1;
    }

    return { unique, total, dupes, byRarity, byCategory };
  }

  function updateProgressUI() {
    const stats = collectionStats();
    const pct = TOTAL ? (stats.unique / TOTAL) * 100 : 0;
    const rounded = Math.round(pct);

    el.heroUnique.textContent = formatNumber(stats.unique);
    el.heroOpened.textContent = formatNumber(state.opened);
    el.heroCompletion.textContent = `${rounded}%`;
    el.sideUnique.textContent = formatNumber(stats.unique);
    el.sideTotal.textContent = formatNumber(stats.total);
    el.sideDupes.textContent = formatNumber(stats.dupes);
    el.navCollectionCount.textContent = formatNumber(stats.unique);
    el.collectionUnique.textContent = formatNumber(stats.unique);
    el.collectionPercent.textContent = `${formatPercent(pct, 1)} complété`;
    el.collectionBar.style.width = `${pct.toFixed(2)}%`;
    el.ringPercent.textContent = `${rounded}%`;
    el.collectionRing.style.setProperty('--p', pct.toFixed(2));

    $$('.mini-bar', el.rarityMiniBars).forEach((row) => {
      const rarity = row.dataset.rarity;
      const owned = stats.byRarity[rarity] || 0;
      const total = RARITY_COUNTS[rarity] || 1;
      row.querySelector('.fill').style.width = `${(owned / total) * 100}%`;
      row.querySelector('strong').textContent = `${owned}/${total}`;
    });

    if (ui.opening?.active) updateOverlayTimer();
    updateAccountUI();
  }

  /* ------------------------------------------------------------------------
     Dernières trouvailles
     ------------------------------------------------------------------------ */

  function updateRecentUI() {
    const ids = state.recent.filter((id) => BY_ID.has(id)).slice(0, 12);
    if (!ids.length) {
      el.recentGrid.innerHTML =
        '<div class="recent-empty">Ouvre ton premier booster pour commencer ta collection.</div>';
      return;
    }

    const frag = document.createDocumentFragment();
    for (const id of ids) {
      const card = BY_ID.get(id);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'recent-item';
      btn.dataset.id = id;
      btn.style.setProperty('--rc', rarityColorOf(card.rarity));
      btn.title = `${card.name} · ${RARITY_LABEL[card.rarity]}`;
      btn.setAttribute('aria-label', `Voir ${card.name}`);
      btn.innerHTML = `
        <img src="${card.art}" alt="" loading="lazy" decoding="async">
        <span>${escapeHtml(card.name)}</span>
      `;
      frag.appendChild(btn);
    }
    el.recentGrid.replaceChildren(frag);
  }

  /* ------------------------------------------------------------------------
     Génération et application d'un booster
     ------------------------------------------------------------------------ */

  function weightedPick(weights) {
    const entries = Object.entries(weights);
    const total = entries.reduce((sum, [, weight]) => sum + weight, 0);
    let roll = Math.random() * total;
    for (const [key, weight] of entries) {
      roll -= weight;
      if (roll < 0) return key;
    }
    return entries[entries.length - 1][0];
  }

  function pickCard(rarity, used) {
    const pool = RARITY_POOLS[rarity]?.length ? RARITY_POOLS[rarity] : RARITY_POOLS.common;
    for (let attempt = 0; attempt < 30; attempt += 1) {
      const card = pool[Math.floor(Math.random() * pool.length)];
      if (!used.has(card.id)) {
        used.add(card.id);
        return card;
      }
    }
    const fallback = pool[Math.floor(Math.random() * pool.length)];
    used.add(fallback.id);
    return fallback;
  }

  function generatePack() {
    const used = new Set();
    const cards = [];
    for (let i = 0; i < PACK_SIZE - 1; i += 1) {
      cards.push(pickCard(weightedPick(BASE_WEIGHTS), used));
    }
    cards.push(pickCard(weightedPick(HIT_WEIGHTS), used));
    cards.sort((a, b) => rarityRankOf(a.rarity) - rarityRankOf(b.rarity));
    return cards;
  }

  function applyPack(cards) {
    const now = Date.now();
    let newCount = 0;
    let dupes = 0;
    let best = 'common';

    for (const card of cards) {
      const entry = state.collection[card.id] || { count: 0, firstAt: now, lastAt: now };
      if (entry.count === 0) newCount += 1;
      else dupes += 1;
      entry.count += 1;
      entry.lastAt = now;
      state.collection[card.id] = entry;
      best = maxRarity(best, card.rarity);
    }

    state.opened += 1;
    state.history.unshift({
      at: now,
      ids: cards.map((card) => card.id),
      best,
      newCount,
      dupes,
    });
    state.history = state.history.slice(0, 40);
    state.recent = [...cards.map((card) => card.id), ...state.recent].slice(0, 12);

    saveState();
    updateBoosterUI();
    updateProgressUI();
    updateRecentUI();
    renderStats();

    return { newCount, dupes, best };
  }

  /* ------------------------------------------------------------------------
     Collection : rendu et filtres
     ------------------------------------------------------------------------ */

  function cardInnerHTML(card, { count = 0, isNew = false } = {}) {
    const owned = count > 0;
    const num = pad3(card.number);
    const rarity = RARITY_LABEL[card.rarity] || card.rarity;
    const countBadge = count > 1 ? `<span class="card-count">×${count}</span>` : '';
    const newBadge = isNew ? '<span class="card-new">NOUVEAU</span>' : '';
    return `
      <span class="card-shine"></span>
      ${newBadge}
      ${countBadge}
      <span class="card-top">
        <span class="card-num">#${num}</span>
        <span class="card-cat">${escapeHtml(card.category)}</span>
      </span>
      <span class="card-art">
        <img src="${card.art}" alt="" loading="lazy" decoding="async">
      </span>
      <span class="card-name">${escapeHtml(card.name)}</span>
      <span class="card-foot">
        <span class="card-rarity">${escapeHtml(rarity)}</span>
        <span class="card-power">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2l2.9 6.3 6.9.8-5.1 4.7 1.4 6.8L12 17.3 5.9 20.6l1.4-6.8L2.2 9.1l6.9-.8L12 2z" fill="currentColor"/></svg>
          ${card.power}
        </span>
      </span>
      ${owned ? '' : '<span class="card-lock" aria-hidden="true">?</span>'}
    `;
  }

  function cardVisualHTML(card, { count = 0, isNew = false, detail = false } = {}) {
    const owned = count > 0;
    return `<div class="card r-${card.rarity}${owned ? '' : ' unowned'}${detail ? ' card--detail' : ''}" data-id="${escapeAttr(card.id)}">
      ${cardInnerHTML(card, { count, isNew })}
    </div>`;
  }

  function buildCardButton(card) {
    const count = state.collection[card.id]?.count || 0;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `card r-${card.rarity}${count ? '' : ' unowned'}`;
    btn.dataset.id = card.id;
    btn.title = `${card.name} · ${RARITY_LABEL[card.rarity]}`;
    btn.setAttribute(
      'aria-label',
      `${card.name}, ${RARITY_LABEL[card.rarity]}${count ? `, possédée ×${count}` : ', non possédée'}`
    );
    btn.innerHTML = cardInnerHTML(card, { count });
    return btn;
  }

  function setRarityFilter(rarity) {
    ui.filters.rarity = rarity || 'all';
    $$('.chip', el.rarityFilters).forEach((chip) => {
      chip.classList.toggle('active', chip.dataset.rarity === ui.filters.rarity);
    });
    renderCollection(true);
  }

  function resetFilters() {
    ui.filters = {
      rarity: 'all',
      category: 'all',
      search: '',
      ownedOnly: false,
      sort: 'number',
    };
    el.searchInput.value = '';
    el.clearSearch.hidden = true;
    el.categoryFilter.value = 'all';
    el.sortSelect.value = 'number';
    el.ownedOnly.checked = false;
    $$('.chip', el.rarityFilters).forEach((chip) => {
      chip.classList.toggle('active', chip.dataset.rarity === 'all');
    });
    renderCollection(true);
  }

  function getFilteredCards() {
    const query = normalizeText(ui.filters.search);
    const list = CARDS.filter((card) => {
      if (ui.filters.rarity !== 'all' && card.rarity !== ui.filters.rarity) return false;
      if (ui.filters.category !== 'all' && card.category !== ui.filters.category) return false;
      const count = state.collection[card.id]?.count || 0;
      if (ui.filters.ownedOnly && count === 0) return false;
      if (query) {
        const haystack = normalizeText(
          `${card.name} ${card.en} ${card.id} ${card.category} ${RARITY_LABEL[card.rarity]}`
        );
        if (!haystack.includes(query)) return false;
      }
      return true;
    });

    switch (ui.filters.sort) {
      case 'rarity':
        list.sort((a, b) => rarityRankOf(b.rarity) - rarityRankOf(a.rarity) || a.number - b.number);
        break;
      case 'name':
        list.sort((a, b) => a.name.localeCompare(b.name, 'fr'));
        break;
      case 'power':
        list.sort((a, b) => b.power - a.power || a.number - b.number);
        break;
      case 'owned':
        list.sort((a, b) => {
          const ca = state.collection[a.id]?.count || 0;
          const cb = state.collection[b.id]?.count || 0;
          return (cb > 0) - (ca > 0) || rarityRankOf(b.rarity) - rarityRankOf(a.rarity) || a.number - b.number;
        });
        break;
      default:
        list.sort((a, b) => a.number - b.number);
    }

    return list;
  }

  function renderCollection(reset = false) {
    if (reset) ui.pageSize = PAGE_SIZE;
    const filtered = getFilteredCards();
    const visible = filtered.slice(0, ui.pageSize);

    const frag = document.createDocumentFragment();
    for (const card of visible) {
      frag.appendChild(buildCardButton(card));
    }
    el.cardGrid.replaceChildren(frag);

    el.collectionResults.textContent = `${formatNumber(filtered.length)} carte${filtered.length > 1 ? 's' : ''}`;
    el.collectionEmpty.hidden = filtered.length > 0;
    el.loadMoreWrap.hidden = visible.length >= filtered.length;
    el.loadMoreInfo.textContent = `${formatNumber(visible.length)} sur ${formatNumber(filtered.length)}`;
  }

  /* ------------------------------------------------------------------------
     Statistiques
     ------------------------------------------------------------------------ */

  function renderStats() {
    const stats = collectionStats();
    const pct = TOTAL ? (stats.unique / TOTAL) * 100 : 0;

    el.statOpened.textContent = formatNumber(state.opened);
    el.statUnique.textContent = formatNumber(stats.unique);
    el.statUniqueSub.textContent = `sur ${formatNumber(TOTAL)}`;
    el.statCompletion.textContent = `${Math.round(pct)}%`;
    el.statLegendary.textContent = formatNumber(stats.byRarity.legendary || 0);
    el.statLegendarySub.textContent = `sur ${formatNumber(LEGENDARY_TOTAL)}`;

    const rarityFrag = document.createDocumentFragment();
    for (const rarity of RARITY_ORDER) {
      const owned = stats.byRarity[rarity] || 0;
      const total = RARITY_COUNTS[rarity] || 1;
      const ratio = (owned / total) * 100;
      const row = document.createElement('div');
      row.className = 'rarity-row';
      row.style.setProperty('--rc', rarityColorOf(rarity));
      row.innerHTML = `
        <span class="label"><span class="dot"></span>${escapeHtml(RARITY_LABEL[rarity])}</span>
        <div class="track"><div class="fill" style="width:${ratio.toFixed(1)}%"></div></div>
        <div><strong>${owned}/${total}</strong><small>${ratio.toFixed(1)} %</small></div>
      `;
      rarityFrag.appendChild(row);
    }
    el.rarityProgress.replaceChildren(rarityFrag);

    const categoryFrag = document.createDocumentFragment();
    const sortedCategories = [...CATEGORIES].sort((a, b) => CATEGORY_COUNTS[b] - CATEGORY_COUNTS[a]);
    for (const category of sortedCategories) {
      const owned = stats.byCategory[category] || 0;
      const total = CATEGORY_COUNTS[category] || 1;
      const row = document.createElement('div');
      row.className = 'cat-row';
      row.innerHTML = `
        <span>${escapeHtml(category)}</span>
        <div class="track"><div class="fill" style="width:${((owned / total) * 100).toFixed(1)}%"></div></div>
        <strong>${owned}/${total}</strong>
      `;
      categoryFrag.appendChild(row);
    }
    el.categoryBreakdown.replaceChildren(categoryFrag);

    const history = state.history.slice(0, 20);
    el.historyCount.textContent = `${formatNumber(state.history.length)} ouverture${state.history.length > 1 ? 's' : ''}`;
    if (!history.length) {
      el.historyList.innerHTML =
        '<div class="history-empty">Aucune ouverture pour le moment. Ouvre un booster pour remplir le journal.</div>';
      return;
    }

    const historyFrag = document.createDocumentFragment();
    for (const entry of history) {
      const row = document.createElement('div');
      row.className = 'history-row';
      const bestColor = rarityColorOf(entry.best);
      const images = entry.ids
        .map((id) => BY_ID.get(id))
        .filter(Boolean)
        .map((card) => `<img src="${card.art}" alt="" loading="lazy" style="--rc:${rarityColorOf(card.rarity)}" title="${escapeAttr(card.name)}">`)
        .join('');
      row.innerHTML = `
        <span class="history-date">${formatDateShort(entry.at)}</span>
        <div class="history-cards">${images}</div>
        <div class="history-meta" style="--rc:${bestColor}">
          <strong>${escapeHtml(RARITY_LABEL[entry.best] || 'Commun')}</strong>
          +${entry.newCount || 0} nouvelle${(entry.newCount || 0) > 1 ? 's' : ''} · ${entry.dupes || 0} doublon${(entry.dupes || 0) > 1 ? 's' : ''}
        </div>
      `;
      historyFrag.appendChild(row);
    }
    el.historyList.replaceChildren(historyFrag);
  }

  /* ------------------------------------------------------------------------
     Ouverture d'un booster
     ------------------------------------------------------------------------ */

  let openingTimer = null;
  let summaryTimer = null;

  function clearOpeningTimers() {
    clearTimeout(openingTimer);
    clearTimeout(summaryTimer);
    openingTimer = null;
    summaryTimer = null;
  }

  function startOpening() {
    if (state.boosters <= 0) {
      toast('Ta réserve est vide. Reviens dans quelques minutes !', 'warning');
      playSound('error');
      return;
    }

    clearOpeningTimers();

    const wasFull = state.boosters >= MAX_BOOSTERS;
    state.boosters -= 1;
    if (wasFull || !state.nextAt) {
      state.nextAt = Date.now() + REGEN_MS;
    }

    const cards = generatePack();
    const newIds = new Set(
      cards.filter((card) => !(state.collection[card.id]?.count > 0)).map((card) => card.id)
    );
    const result = applyPack(cards);
    saveState();

    ui.opening = {
      active: true,
      phase: 'pack',
      cards,
      result,
      newIds,
      revealed: new Set(),
      revealEls: [],
      lastFocus: document.activeElement,
    };

    el.openingPackWrap.hidden = false;
    el.openingPack.hidden = false;
    el.openingPack.disabled = false;
    el.openingPack.classList.remove('opening', 'burst');
    el.revealArea.hidden = true;
    el.revealGrid.replaceChildren();
    el.revealActions.hidden = false;
    el.revealSummary.hidden = true;
    el.openingEyebrow.textContent = 'Booster · Série 1';
    el.openingTitle.textContent = 'Un nouveau booster !';
    el.openingSubtitle.textContent = 'Clique sur le pack pour révéler tes 5 cartes.';
    el.openingOverlay.hidden = false;
    document.body.classList.add('no-scroll');

    updateBoosterUI();
    updateTimerUI();
    playSound('open');
    requestAnimationFrame(() => el.openingPack.focus({ preventScroll: true }));
  }

  function handlePackClick() {
    if (!ui.opening?.active || ui.opening.phase !== 'pack') return;

    ui.opening.phase = 'opening';
    el.openingPack.disabled = true;
    el.openingPack.classList.add('opening');
    playSound('tear');

    openingTimer = setTimeout(() => {
      el.openingPack.classList.add('burst');
      openingTimer = setTimeout(() => {
        el.openingPackWrap.hidden = true;
        showReveal();
      }, 380);
    }, 380);
  }

  function showReveal() {
    const opening = ui.opening;
    if (!opening?.active) return;

    opening.phase = 'reveal';
    opening.revealed.clear();
    opening.revealEls = [];

    const frag = document.createDocumentFragment();
    opening.cards.forEach((card, index) => {
      const count = state.collection[card.id]?.count || 0;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'reveal-card';
      btn.dataset.index = String(index);
      btn.style.setProperty('--rc', rarityColorOf(card.rarity));
      btn.setAttribute('aria-label', `Retourner la carte ${index + 1}`);
      btn.innerHTML = `
        <span class="flip-inner">
          <span class="reveal-face reveal-back">
            <span class="back-logo">MINECARD</span>
            <span class="back-q">?</span>
            <span class="back-hint">Carte ${index + 1}</span>
          </span>
          <span class="reveal-face reveal-front">
            ${cardVisualHTML(card, { count, isNew: opening.newIds.has(card.id) })}
          </span>
        </span>
      `;
      frag.appendChild(btn);
      opening.revealEls.push(btn);
    });

    el.revealGrid.replaceChildren(frag);
    el.revealArea.hidden = false;
    el.revealActions.hidden = false;
    el.revealSummary.hidden = true;
    el.openingEyebrow.textContent = 'Ouverture · Série 1';
    el.openingTitle.textContent = 'Tes 5 cartes';
    el.openingSubtitle.textContent = 'Clique sur une carte pour la retourner, ou révèle tout d\'un coup.';
    playSound('reveal');
  }

  function handleRevealClick(event) {
    const btn = event.target.closest('.reveal-card');
    if (!btn || !ui.opening?.active) return;

    const index = Number(btn.dataset.index);
    const card = ui.opening.cards[index];
    if (!card) return;

    if (btn.classList.contains('revealed')) {
      openCardModal(card.id);
      return;
    }

    revealCard(index);
  }

  function revealCard(index, { silent = false } = {}) {
    const opening = ui.opening;
    if (!opening?.active) return;

    const btn = opening.revealEls[index];
    const card = opening.cards[index];
    if (!btn || !card || opening.revealed.has(index)) return;

    opening.revealed.add(index);
    btn.classList.add('revealed');
    btn.setAttribute('aria-label', `${card.name}, ${RARITY_LABEL[card.rarity]}`);

    if (!silent) {
      playRevealSound(card.rarity);
      if (rarityRankOf(card.rarity) >= rarityRankOf('ultra')) {
        const rect = btn.getBoundingClientRect();
        burstParticles(
          rect.left + rect.width / 2,
          rect.top + rect.height / 2,
          rarityColorOf(card.rarity),
          card.rarity === 'legendary' ? 30 : 18,
          card.rarity === 'legendary' ? 220 : 150
        );
      }
    }

    if (opening.revealed.size === opening.cards.length && opening.phase === 'reveal') {
      opening.phase = 'reveal-done';
      summaryTimer = setTimeout(showSummary, silent ? 180 : 720);
    }
  }

  function revealAll(skip = false) {
    const opening = ui.opening;
    if (!opening?.active || opening.phase !== 'reveal') return;

    opening.phase = 'reveal-done';
    opening.cards.forEach((_, index) => revealCard(index, { silent: true }));
    playSound(skip ? 'skip' : 'revealAll');

    const best = opening.result.best;
    if (rarityRankOf(best) >= rarityRankOf('super')) {
      flashScreen(rarityColorOf(best));
    }

    clearTimeout(summaryTimer);
    summaryTimer = setTimeout(showSummary, skip ? 120 : 620);
  }

  function showSummary() {
    const opening = ui.opening;
    if (!opening?.active || opening.phase === 'summary') return;

    opening.phase = 'summary';
    el.revealActions.hidden = true;
    el.revealSummary.hidden = false;
    el.summaryNew.textContent = String(opening.result.newCount);
    el.summaryDupes.textContent = String(opening.result.dupes);

    const best = opening.result.best;
    el.summaryBest.textContent = RARITY_LABEL[best] || '—';
    el.summaryBest.style.color = rarityColorOf(best);

    el.openingEyebrow.textContent = 'Butin · Série 1';
    el.openingTitle.textContent = 'Booster ouvert !';
    el.openingSubtitle.textContent =
      best === 'legendary'
        ? 'Une carte légendaire. Ton nom entre dans la légende.'
        : best === 'ultra'
          ? 'Une Ultra Rare dans ce booster. Excellente pioche !'
          : 'Tes nouvelles cartes ont rejoint ta collection.';

    updateBoosterUI();
    updateOverlayTimer();
    playSound(best === 'legendary' ? 'legendary' : 'summary');
    celebrate(best);

    setTimeout(() => {
      el.revealSummary.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 60);
  }

  function startAnotherPack() {
    if (state.boosters <= 0) {
      toast('Plus de boosters disponibles. Le prochain arrive bientôt !', 'warning');
      playSound('error');
      return;
    }
    startOpening();
  }

  function closeOpening() {
    if (!ui.opening?.active && el.openingOverlay.hidden) return;

    const lastFocus = ui.opening?.lastFocus;
    clearOpeningTimers();
    ui.opening = null;
    el.openingOverlay.hidden = true;

    if (el.cardModal.hidden) {
      document.body.classList.remove('no-scroll');
    }

    if (lastFocus && typeof lastFocus.focus === 'function') {
      lastFocus.focus({ preventScroll: true });
    }

    updateBoosterUI();
  }

  function celebrate(rarity) {
    const rank = rarityRankOf(rarity);
    if (rank < rarityRankOf('super')) return;

    const color = rarityColorOf(rarity);
    flashScreen(color);
    burstParticles(
      window.innerWidth / 2,
      window.innerHeight * 0.42,
      color,
      rarity === 'legendary' ? 64 : rarity === 'ultra' ? 38 : 22,
      rarity === 'legendary' ? 320 : 210
    );

    if (rarity === 'legendary') {
      toast('CARTE LÉGENDAIRE !', 'legendary', 4400);
    } else if (rarity === 'ultra') {
      toast('Ultra Rare trouvée !', 'legendary', 3200);
    }
  }

  /* ------------------------------------------------------------------------
     Modale de détail
     ------------------------------------------------------------------------ */

  function openCardModal(id) {
    const card = BY_ID.get(id);
    if (!card) return;

    const entry = state.collection[id];
    const count = entry?.count || 0;
    const kindLabel = card.kind === 'entity' ? 'Créature' : card.kind === 'egg' ? 'Œuf d\'apparition' : 'Objet';
    const firstAt = entry?.firstAt ? formatDate(entry.firstAt) : '';

    ui.lastFocus = document.activeElement;
    ui.modalOpen = true;

    el.modalCardContent.innerHTML = `
      <div class="detail-layout">
        <div class="detail-visual">
          ${cardVisualHTML(card, { count, detail: true })}
        </div>
        <div class="detail-body">
          <span class="eyebrow">${escapeHtml(card.category)} · ${escapeHtml(kindLabel)}</span>
          <h2 id="modalCardName">${escapeHtml(card.name)}</h2>
          <div class="detail-badges">
            <span class="rarity-badge" style="--rc:${rarityColorOf(card.rarity)}">${escapeHtml(RARITY_LABEL[card.rarity])}</span>
            <span class="pill pill-soft">#${pad3(card.number)}</span>
            <span class="pill pill-soft">${escapeHtml(card.set || 'Série 1')}</span>
          </div>
          <p class="detail-flavor">« ${escapeHtml(card.flavor)} »</p>
          <div class="detail-stats">
            <div><span>PV</span><strong>${formatNumber(card.hp)}</strong></div>
            <div><span>ATK</span><strong>${formatNumber(card.atk)}</strong></div>
            <div><span>Puissance</span><strong>${formatNumber(card.power)}</strong></div>
            <div><span>Valeur</span><strong>${formatNumber(card.value)}</strong></div>
          </div>
          <div class="detail-owned${count ? '' : ' not-owned'}">
            <span>${count ? `Dans ta collection${firstAt ? ` · obtenue le ${firstAt}` : ''}` : 'Pas encore dans ta collection'}</span>
            <strong>${count ? `×${formatNumber(count)}` : '—'}</strong>
          </div>
          <div class="detail-actions">
            <button class="btn btn-ghost" type="button" data-modal-filter="rarity" data-value="${escapeAttr(card.rarity)}">Toutes les ${escapeHtml(RARITY_LABEL[card.rarity])}</button>
            <button class="btn btn-ghost" type="button" data-modal-filter="category" data-value="${escapeAttr(card.category)}">Catégorie ${escapeHtml(card.category)}</button>
          </div>
          <p class="detail-en">Nom original : ${escapeHtml(card.en)}</p>
        </div>
      </div>
    `;

    el.cardModal.hidden = false;
    document.body.classList.add('no-scroll');
    requestAnimationFrame(() => $('.modal-close', el.cardModal)?.focus({ preventScroll: true }));
  }

  function closeCardModal() {
    if (el.cardModal.hidden) return;

    el.cardModal.hidden = true;
    ui.modalOpen = false;

    if (el.openingOverlay.hidden) {
      document.body.classList.remove('no-scroll');
    }

    const focus = ui.lastFocus;
    ui.lastFocus = null;
    if (focus && typeof focus.focus === 'function') {
      focus.focus({ preventScroll: true });
    }
  }

  /* ------------------------------------------------------------------------
     Son
     ------------------------------------------------------------------------ */

  let audioCtx = null;

  function getAudioContext() {
    if (audioCtx) return audioCtx;
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    try {
      audioCtx = new Ctx();
    } catch (err) {
      console.warn('Audio indisponible :', err);
      return null;
    }
    return audioCtx;
  }

  function ensureAudio() {
    const ctx = getAudioContext();
    if (!ctx) return null;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  function tone(ctx, { freq = 440, start = 0, dur = 0.15, type = 'sine', gain = 0.05, slideTo = null }) {
    const at = ctx.currentTime + start;
    const osc = ctx.createOscillator();
    const amp = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, at);
    if (slideTo) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), at + dur);
    }
    amp.gain.setValueAtTime(0.0001, at);
    amp.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), at + 0.012);
    amp.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    osc.connect(amp).connect(ctx.destination);
    osc.start(at);
    osc.stop(at + dur + 0.03);
  }

  function noiseBurst(ctx, { start = 0, dur = 0.22, gain = 0.035, freq = 1800 } = {}) {
    const length = Math.max(1, Math.floor(ctx.sampleRate * dur));
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / length);
    }
    const src = ctx.createBufferSource();
    const filter = ctx.createBiquadFilter();
    const amp = ctx.createGain();
    src.buffer = buffer;
    filter.type = 'bandpass';
    filter.frequency.value = freq;
    filter.Q.value = 0.8;
    amp.gain.value = gain;
    src.connect(filter).connect(amp).connect(ctx.destination);
    src.start(ctx.currentTime + start);
  }

  function playSound(name) {
    if (!state.sound) return;
    const ctx = ensureAudio();
    if (!ctx) return;

    switch (name) {
      case 'click':
        tone(ctx, { freq: 640, dur: 0.05, type: 'triangle', gain: 0.025 });
        break;
      case 'open':
        tone(ctx, { freq: 330, dur: 0.12, type: 'triangle', gain: 0.04, slideTo: 520 });
        tone(ctx, { freq: 660, start: 0.1, dur: 0.14, type: 'sine', gain: 0.035 });
        break;
      case 'tear':
        noiseBurst(ctx, { dur: 0.3, gain: 0.045, freq: 2200 });
        tone(ctx, { freq: 190, dur: 0.2, type: 'sawtooth', gain: 0.02, slideTo: 90 });
        break;
      case 'flip':
        tone(ctx, { freq: 480, dur: 0.08, type: 'triangle', gain: 0.035, slideTo: 760 });
        break;
      case 'reveal':
        tone(ctx, { freq: 392, dur: 0.14, type: 'sine', gain: 0.03 });
        tone(ctx, { freq: 523, start: 0.08, dur: 0.18, type: 'sine', gain: 0.035 });
        break;
      case 'rare':
        tone(ctx, { freq: 523, dur: 0.12, type: 'triangle', gain: 0.035 });
        tone(ctx, { freq: 659, start: 0.09, dur: 0.18, type: 'triangle', gain: 0.035 });
        break;
      case 'super':
        tone(ctx, { freq: 523, dur: 0.11, type: 'triangle', gain: 0.04 });
        tone(ctx, { freq: 659, start: 0.08, dur: 0.12, type: 'triangle', gain: 0.04 });
        tone(ctx, { freq: 784, start: 0.16, dur: 0.22, type: 'sine', gain: 0.045 });
        break;
      case 'ultra':
        tone(ctx, { freq: 523, dur: 0.1, type: 'triangle', gain: 0.04 });
        tone(ctx, { freq: 659, start: 0.07, dur: 0.11, type: 'triangle', gain: 0.04 });
        tone(ctx, { freq: 784, start: 0.14, dur: 0.12, type: 'triangle', gain: 0.04 });
        tone(ctx, { freq: 1046, start: 0.21, dur: 0.3, type: 'sine', gain: 0.05 });
        break;
      case 'legendary':
        [523, 659, 784, 1046, 1318].forEach((freq, index) => {
          tone(ctx, {
            freq,
            start: index * 0.09,
            dur: index === 4 ? 0.55 : 0.22,
            type: index < 3 ? 'triangle' : 'sine',
            gain: 0.045,
          });
        });
        noiseBurst(ctx, { start: 0.1, dur: 0.5, gain: 0.018, freq: 3200 });
        break;
      case 'summary':
        tone(ctx, { freq: 440, dur: 0.13, type: 'sine', gain: 0.03 });
        tone(ctx, { freq: 554, start: 0.1, dur: 0.22, type: 'sine', gain: 0.03 });
        break;
      case 'revealAll':
        [392, 523, 659].forEach((freq, index) => {
          tone(ctx, { freq, start: index * 0.05, dur: 0.2, type: 'triangle', gain: 0.03 });
        });
        break;
      case 'skip':
        tone(ctx, { freq: 520, dur: 0.12, type: 'triangle', gain: 0.025, slideTo: 260 });
        break;
      case 'ready':
        tone(ctx, { freq: 880, dur: 0.1, type: 'sine', gain: 0.03 });
        tone(ctx, { freq: 1174, start: 0.1, dur: 0.2, type: 'sine', gain: 0.035 });
        break;
      case 'error':
        tone(ctx, { freq: 190, dur: 0.12, type: 'sawtooth', gain: 0.025, slideTo: 140 });
        break;
      default:
        break;
    }
  }

  function playRevealSound(rarity) {
    const rank = rarityRankOf(rarity);
    if (rank >= RARITY_RANK.legendary) playSound('legendary');
    else if (rank === RARITY_RANK.ultra) playSound('ultra');
    else if (rank === RARITY_RANK.super) playSound('super');
    else if (rank === RARITY_RANK.rare) playSound('rare');
    else playSound('flip');
  }

  function toggleSound() {
    state.sound = !state.sound;
    saveState();
    updateSoundUI();
    if (state.sound) playSound('click');
    toast(state.sound ? 'Son activé.' : 'Son coupé.', 'info', 1800);
  }

  function updateSoundUI() {
    if (!el.soundToggle) return;
    el.soundToggle.setAttribute('aria-label', state.sound ? 'Couper le son' : 'Activer le son');
    el.soundToggle.title = state.sound ? 'Couper le son' : 'Activer le son';
    if (el.soundOn) el.soundOn.hidden = !state.sound;
    if (el.soundOff) el.soundOff.hidden = state.sound;
  }

  /* ------------------------------------------------------------------------
     Effets visuels et notifications
     ------------------------------------------------------------------------ */

  const reduceMotion = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;

  function burstParticles(x, y, color, count = 18, spread = 160) {
    if (reduceMotion?.matches) return;

    for (let i = 0; i < count; i += 1) {
      const particle = document.createElement('span');
      const angle = Math.random() * Math.PI * 2;
      const distance = spread * (0.3 + Math.random() * 0.8);
      particle.className = 'fx-particle';
      particle.style.left = `${x}px`;
      particle.style.top = `${y}px`;
      particle.style.setProperty('--c', color);
      particle.style.setProperty('--dx', `${Math.cos(angle) * distance}px`);
      particle.style.setProperty('--dy', `${Math.sin(angle) * distance}px`);
      particle.style.animationDelay = `${Math.random() * 130}ms`;
      if (Math.random() > 0.65) {
        particle.style.width = '4px';
        particle.style.height = '11px';
      }
      el.fxLayer.appendChild(particle);
      setTimeout(() => particle.remove(), 1300);
    }
  }

  function flashScreen(color) {
    if (reduceMotion?.matches) return;
    const flash = document.createElement('div');
    flash.className = 'fx-flash';
    flash.style.setProperty('--c', color);
    el.fxLayer.appendChild(flash);
    setTimeout(() => flash.remove(), 650);
  }

  function toast(message, type = 'info', duration = 3200) {
    if (!el.toastStack) return;

    while (el.toastStack.children.length > 3) {
      el.toastStack.firstElementChild?.remove();
    }

    const node = document.createElement('div');
    node.className = `toast ${type}`.trim();
    node.textContent = message;
    el.toastStack.appendChild(node);

    const remove = () => {
      node.classList.add('leaving');
      setTimeout(() => node.remove(), 280);
    };
    setTimeout(remove, duration);
  }

  /* ------------------------------------------------------------------------
     Sauvegarde : export, import, réinitialisation
     ------------------------------------------------------------------------ */

  function exportSave() {
    const payload = {
      app: 'MineCard',
      version: 1,
      exportedAt: new Date().toISOString(),
      account: activeAccount ? activeAccount.username : null,
      state,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const date = new Date().toISOString().slice(0, 10);
    link.href = url;
    link.download = `minecard-sauvegarde-${date}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1200);
    toast('Sauvegarde exportée.', 'success');
    playSound('click');
  }

  function handleImportFile(event) {
    const file = event.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        const raw = parsed?.state && typeof parsed.state === 'object' ? parsed.state : parsed;
        if (!raw || typeof raw !== 'object' || (!raw.collection && raw.boosters === undefined && raw.opened === undefined)) {
          throw new Error('Format de sauvegarde inconnu');
        }

        const imported = normalizeState(raw);
        const unique = Object.keys(imported.collection).length;
        const ok = window.confirm(
          `Importer cette sauvegarde ?\n\n` +
            `${formatNumber(unique)} carte${unique > 1 ? 's' : ''} unique${unique > 1 ? 's' : ''} · ` +
            `${formatNumber(imported.opened)} booster${imported.opened > 1 ? 's' : ''} ouvert${imported.opened > 1 ? 's' : ''}.\n\n` +
            `La progression actuelle de ce compte sera remplacée.`
        );
        if (!ok) return;

        if (ui.opening?.active) closeOpening();
        closeCardModal();
        state = imported;
        saveState();
        resetFilters();
        renderAll();
        tick();
        toast('Sauvegarde importée avec succès.', 'success');
        playSound('ready');
      } catch (err) {
        console.warn('Import impossible :', err);
        toast('Fichier de sauvegarde invalide.', 'warning');
        playSound('error');
      } finally {
        event.target.value = '';
      }
    };
    reader.onerror = () => {
      toast('Impossible de lire le fichier.', 'warning');
      event.target.value = '';
    };
    reader.readAsText(file);
  }

  function resetProgress() {
    const ok = window.confirm(
      `Réinitialiser toute la progression de ${activeAccount?.username || 'ce compte'} ?\n\n` +
        'Cette action supprime la collection, les boosters et l’historique de ce compte. Elle est irréversible.'
    );
    if (!ok) return;

    if (ui.opening?.active) closeOpening();
    closeCardModal();
    state = defaultState();
    saveState();
    resetFilters();
    renderAll();
    tick();
    toast('Progression du compte réinitialisée. Bonne chance !', 'success');
    playSound('ready');
  }

  /* ------------------------------------------------------------------------
     Rendu global et démarrage
     ------------------------------------------------------------------------ */

  function renderAll() {
    updateSoundUI();
    updateBoosterUI();
    updateProgressUI();
    updateRecentUI();
    updateTimerUI();
    renderCollection(true);
    renderStats();
    updateAccountUI();
  }

  init();
})();
