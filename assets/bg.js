/* ==========================================================================
   dsh-bg-plugin — background engine
   Injected as an index-injection <script> row by the host half (index.js).

   Owns the background stage, the `html.dshbg-on` class and the `--dshbg-*`
   CSS variables, plus persistence (IndexedDB with a localStorage fallback).
   It no longer draws any UI of its own: the settings page lives in the
   client half (`client.js`), which drives this engine through
   `window.__DSH_BG_PLUGIN__` and listens for the `dshbg:change` event.

   The image and settings stay in this browser only; nothing is uploaded.
   ========================================================================== */
(function () {
  'use strict'

  const existing = window.__DSH_BG_PLUGIN__
  if (existing && existing.version === 2) return

  /* ---- constants -------------------------------------------------------- */
  const DB_NAME = 'dsh-bg-plugin'
  const DB_STORE = 'kv'
  const DB_KEY = 'image'
  const LS_SETTINGS = 'dsh-bg-plugin:settings'
  const LS_IMAGE = 'dsh-bg-plugin:image'
  const MAX_BYTES = 25 * 1024 * 1024
  const POSITIONS = {
    center: 'center',
    top: 'center top',
    bottom: 'center bottom',
    left: 'left center',
    right: 'right center',
  }
  const DEFAULTS = { enabled: false, dim: 30, blur: 0, panel: 62, fit: 'cover', position: 'center' }

  /* ---- runtime state ---------------------------------------------------- */
  let state = normalize(DEFAULTS)
  let currentUrl = ''
  let ready = false
  let saveTimer = 0
  let snapshot = null
  const listeners = new Set()

  /* ---- tiny helpers ----------------------------------------------------- */
  function clamp(value, min, max) {
    const n = Number(value)
    if (!Number.isFinite(n)) return min
    return Math.min(max, Math.max(min, n))
  }

  function normalize(raw) {
    const src = raw && typeof raw === 'object' ? raw : {}
    return {
      enabled: src.enabled === true,
      dim: clamp(src.dim, 0, 90),
      blur: clamp(src.blur, 0, 40),
      panel: clamp(src.panel, 10, 100),
      fit: src.fit === 'contain' ? 'contain' : 'cover',
      position: Object.prototype.hasOwnProperty.call(POSITIONS, src.position) ? src.position : 'center',
    }
  }

  function buildSnapshot() {
    return {
      ready: ready === true,
      hasImage: currentUrl !== '',
      enabled: state.enabled === true && currentUrl !== '',
      dim: state.dim,
      blur: state.blur,
      panel: state.panel,
      fit: state.fit,
      position: state.position,
      imageUrl: currentUrl,
    }
  }

  function getSnapshot() {
    if (!snapshot) snapshot = buildSnapshot()
    return snapshot
  }

  function emit() {
    snapshot = buildSnapshot()
    for (const listener of Array.from(listeners)) {
      try { listener(snapshot) } catch (error) { console.error('[dsh-bg-plugin] listener failed', error) }
    }
    try { window.dispatchEvent(new Event('dshbg:change')) } catch (_) { /* ignore */ }
  }

  /* ---- settings persistence (localStorage, best effort) ----------------- */
  function loadSettings() {
    try {
      const raw = window.localStorage.getItem(LS_SETTINGS)
      return raw ? normalize(JSON.parse(raw)) : normalize(DEFAULTS)
    } catch (_) {
      return normalize(DEFAULTS)
    }
  }

  function saveSettings() {
    try {
      window.localStorage.setItem(LS_SETTINGS, JSON.stringify(state))
    } catch (_) {
      /* storage may be unavailable (private mode / opaque origin): keep in memory */
    }
  }

  function scheduleSave() {
    if (saveTimer) window.clearTimeout(saveTimer)
    saveTimer = window.setTimeout(function () {
      saveTimer = 0
      saveSettings()
    }, 120)
  }

  function flushSave() {
    if (!saveTimer) return
    window.clearTimeout(saveTimer)
    saveTimer = 0
    saveSettings()
  }

  /* ---- image persistence: IndexedDB first, localStorage data URL second -- */

  /**
   * Some origins (notably `file://` in Chromium) leave `indexedDB.open()`
   * pending forever instead of rejecting. Race every IDB step against a
   * timeout so the caller can fall back instead of hanging.
   */
  function withTimeout(promise, ms) {
    return new Promise(function (resolve, reject) {
      const timer = window.setTimeout(function () { reject(new Error('IndexedDB timed out')) }, ms)
      promise.then(
        function (value) { window.clearTimeout(timer); resolve(value) },
        function (error) { window.clearTimeout(timer); reject(error) },
      )
    })
  }

  function openDb() {
    return new Promise(function (resolve, reject) {
      if (!('indexedDB' in window) || !window.indexedDB) {
        reject(new Error('IndexedDB is unavailable'))
        return
      }
      let request
      try {
        request = window.indexedDB.open(DB_NAME, 1)
      } catch (error) {
        reject(error)
        return
      }
      request.onupgradeneeded = function () {
        const db = request.result
        if (!db.objectStoreNames.contains(DB_STORE)) db.createObjectStore(DB_STORE)
      }
      request.onsuccess = function () { resolve(request.result) }
      request.onerror = function () { reject(request.error || new Error('IndexedDB open failed')) }
      request.onblocked = function () { reject(new Error('IndexedDB blocked')) }
    })
  }

  async function idbRun(mode, run) {
    const db = await openDb()
    try {
      return await new Promise(function (resolve, reject) {
        const tx = db.transaction(DB_STORE, mode)
        const store = tx.objectStore(DB_STORE)
        let result
        try {
          result = run(store)
        } catch (error) {
          reject(error)
          return
        }
        tx.oncomplete = function () { resolve(result && 'result' in result ? result.result : undefined) }
        tx.onerror = function () { reject(tx.error || new Error('IndexedDB transaction failed')) }
        tx.onabort = function () { reject(tx.error || new Error('IndexedDB transaction aborted')) }
      })
    } finally {
      try { db.close() } catch (_) { /* ignore */ }
    }
  }

  function blobToDataUrl(blob) {
    return new Promise(function (resolve, reject) {
      const reader = new FileReader()
      reader.onload = function () { resolve(String(reader.result || '')) }
      reader.onerror = function () { reject(reader.error || new Error('read failed')) }
      reader.readAsDataURL(blob)
    })
  }

  const imageStore = {
    async load() {
      try {
        const blob = await withTimeout(idbRun('readonly', function (store) { return store.get(DB_KEY) }), 1500)
        if (blob && typeof blob.size === 'number') return blob
      } catch (_) { /* fall through to the data URL copy */ }
      try {
        const dataUrl = window.localStorage.getItem(LS_IMAGE)
        if (!dataUrl) return null
        return await (await fetch(dataUrl)).blob()
      } catch (_) {
        return null
      }
    },
    async save(blob) {
      try {
        await withTimeout(idbRun('readwrite', function (store) { return store.put(blob, DB_KEY) }), 3000)
        try { window.localStorage.removeItem(LS_IMAGE) } catch (_) { /* ignore */ }
        return { persisted: true }
      } catch (_) { /* try the small-payload fallback */ }
      try {
        const dataUrl = await blobToDataUrl(blob)
        // localStorage is ~5 MB per origin; keep a safety margin for the JSON wrapper.
        if (dataUrl.length <= 4 * 1024 * 1024) {
          window.localStorage.setItem(LS_IMAGE, dataUrl)
          return { persisted: true }
        }
      } catch (_) { /* ignore */ }
      return { persisted: false }
    },
    async clear() {
      try { await withTimeout(idbRun('readwrite', function (store) { return store.delete(DB_KEY) }), 1500) } catch (_) { /* ignore */ }
      try { window.localStorage.removeItem(LS_IMAGE) } catch (_) { /* ignore */ }
    },
  }

  /* ---- stage DOM -------------------------------------------------------- */
  function injectStage() {
    if (document.getElementById('dshbg-stage')) return
    const stage = document.createElement('div')
    stage.id = 'dshbg-stage'
    stage.setAttribute('aria-hidden', 'true')
    stage.innerHTML = '<div id="dshbg-image"></div><div id="dshbg-scrim"></div>'
    document.body.prepend(stage)
  }

  /* ---- state -> page ---------------------------------------------------- */
  function applyState() {
    const root = document.documentElement
    const on = state.enabled === true && currentUrl !== ''
    root.classList.toggle('dshbg-on', on)

    if (currentUrl) root.style.setProperty('--dshbg-url', 'url("' + currentUrl + '")')
    else root.style.removeProperty('--dshbg-url')

    root.style.setProperty('--dshbg-dim', String(state.dim / 100))
    root.style.setProperty('--dshbg-blur', state.blur + 'px')
    root.style.setProperty('--dshbg-panel', String(state.panel / 100))
    root.style.setProperty('--dshbg-fit', state.fit === 'contain' ? 'contain' : 'cover')
    root.style.setProperty('--dshbg-pos', POSITIONS[state.position] || 'center')
  }

  /* ---- image handling --------------------------------------------------- */
  function setImageUrl(blob) {
    const next = URL.createObjectURL(blob)
    const previous = currentUrl
    currentUrl = next
    if (previous) {
      try { URL.revokeObjectURL(previous) } catch (_) { /* ignore */ }
    }
  }

  async function setImage(file) {
    if (!file) return { ok: false, error: 'no-file' }
    if (!file.type || file.type.indexOf('image/') !== 0) return { ok: false, error: 'not-image' }
    if (file.size > MAX_BYTES) return { ok: false, error: 'too-large' }

    // Apply first so the photo shows immediately, then persist in the
    // background: storage can be slow or unavailable on some origins.
    setImageUrl(file)
    state.enabled = true
    applyState()
    saveSettings()
    emit()

    let persisted = true
    try {
      const result = await imageStore.save(file)
      persisted = !(result && result.persisted === false)
    } catch (_) {
      persisted = false
    }
    return persisted ? { ok: true } : { ok: true, persisted: false }
  }

  async function clearImage() {
    try { await imageStore.clear() } catch (_) { /* ignore */ }
    const previous = currentUrl
    currentUrl = ''
    if (previous) {
      try { URL.revokeObjectURL(previous) } catch (_) { /* ignore */ }
    }
    state.enabled = false
    applyState()
    saveSettings()
    emit()
  }

  /* ---- public API ------------------------------------------------------- */
  function update(patch) {
    const merged = Object.assign({}, state, patch && typeof patch === 'object' ? patch : {})
    const next = normalize(merged)
    if (!currentUrl) next.enabled = false
    const changed = next.enabled !== state.enabled || next.dim !== state.dim || next.blur !== state.blur ||
      next.panel !== state.panel || next.fit !== state.fit || next.position !== state.position
    state = next
    applyState()
    scheduleSave()
    if (changed) emit()
    return getSnapshot()
  }

  const api = {
    version: 2,
    getSnapshot: getSnapshot,
    subscribe: function (listener) {
      if (typeof listener !== 'function') return function () {}
      listeners.add(listener)
      return function () { listeners.delete(listener) }
    },
    update: update,
    setImage: setImage,
    clear: clearImage,
  }
  window.__DSH_BG_PLUGIN__ = api

  /* ---- boot ------------------------------------------------------------- */
  async function init() {
    state = loadSettings()
    injectStage()

    try {
      const blob = await imageStore.load()
      if (blob) setImageUrl(blob)
    } catch (_) { /* no stored image */ }

    ready = true
    applyState()
    emit()
    try { window.dispatchEvent(new Event('dshbg:ready')) } catch (_) { /* ignore */ }
    console.info('[dsh-bg-plugin] ready')
  }

  function boot() {
    init().catch(function (error) { console.error('[dsh-bg-plugin] init failed', error) })
  }

  window.addEventListener('pagehide', flushSave)

  if (document.body) boot()
  else document.addEventListener('DOMContentLoaded', boot, { once: true })
})()
