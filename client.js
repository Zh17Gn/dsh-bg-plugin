/**
 * dsh-bg-plugin — client half (browser bundle).
 *
 * Hand-written lazy-CJS bundle for the DSH client module loader: running this
 * file only registers the factory; the body executes when the module is first
 * materialised. It contributes the "界面背景" page to the Settings dialog via
 * the `settings.section` list slot (the same slot DSH builds its own settings
 * navigation from), so there is no floating button anywhere on the page.
 *
 * The page itself is a thin React view over the background engine injected by
 * the host half (`assets/bg.js`), which owns the stage, the CSS variables and
 * persistence and exposes `window.__DSH_BG_PLUGIN__` plus `dshbg:change` /
 * `dshbg:ready` events. Both halves run in the same page, so the engine's
 * blob: URL and settings are shared directly.
 */
window.__ModuleLoader__.load({
  id: 'dsh-bg-plugin',
  factory: (require) => {
    const module = { exports: {} }
    const exports = module.exports
    const React = require('react')
    const h = React.createElement

    /** Host primitives when this build ships them; every use is guarded. */
    const primitives = (() => {
      try { return require('@deepseek-ai/dsh-client-ui-primitives') ?? null } catch (_) { return null }
    })()

    const SECTION_ID = 'dsh-bg-plugin'
    const POSITIONS = ['center', 'top', 'bottom', 'left', 'right']

    /* ---- copy ------------------------------------------------------------- */
    const STRINGS = {
      zh: {
        nav: '界面背景',
        title: '界面背景',
        groupImage: '背景图片',
        groupLook: '外观',
        choose: '选择图片',
        replace: '更换图片',
        clear: '清除',
        dropTitle: '点击选择图片，或拖拽到此处',
        dropHint: '支持 JPG / PNG / WebP / GIF / AVIF，最大 25 MB',
        dropOverlay: '点击更换图片',
        enabled: '启用背景',
        enabledDesc: '关闭后保留图片，只隐藏背景效果',
        enabledDescNoImage: '先选择一张图片',
        dim: '遮罩',
        dimDesc: '在图片上方叠一层与主题同色的半透明遮罩，让文字更清晰',
        blur: '模糊',
        blurDesc: '对背景图片做高斯模糊（0–40px）',
        panel: '面板不透明度',
        panelDesc: '侧边栏、卡片、输入框等表面的不透明度；越低越通透，文字清晰度由描边保证',
        fit: '适应',
        fitDesc: '填充会裁切铺满窗口，适应会完整显示整张图片',
        fitCover: '填充',
        fitContain: '适应',
        position: '对齐位置',
        positionDesc: '图片在窗口中的对齐方式',
        positions: { center: '居中', top: '顶部', bottom: '底部', left: '左侧', right: '右侧' },
        tip: '图片与设置只保存在当前浏览器，不会上传。',
        loading: '背景引擎尚未就绪，请稍后再试。',
        msgApplied: '已应用背景。',
        msgPersistFailed: '已应用背景，但浏览器存储不可用，刷新后需要重新上传。',
        msgCleared: '已清除背景。',
        errNotImage: '请选择图片文件（JPG / PNG / WebP / GIF / AVIF）。',
        errTooLarge: '图片超过 25 MB，请压缩后再试。',
      },
      en: {
        nav: 'Background',
        title: 'Background',
        groupImage: 'Background image',
        groupLook: 'Appearance',
        choose: 'Choose image',
        replace: 'Replace image',
        clear: 'Clear',
        dropTitle: 'Click to choose an image, or drop one here',
        dropHint: 'JPG / PNG / WebP / GIF / AVIF, up to 25 MB',
        dropOverlay: 'Click to replace',
        enabled: 'Enable background',
        enabledDesc: 'Turn off to hide the background while keeping the image',
        enabledDescNoImage: 'Choose an image first',
        dim: 'Scrim',
        dimDesc: 'Tints the photo with the theme colour so text stays readable',
        blur: 'Blur',
        blurDesc: 'Gaussian blur applied to the background image (0–40px)',
        panel: 'Surface opacity',
        panelDesc: 'Opacity of the sidebar, cards and inputs; lower is more see-through, text stays legible via a subtle outline',
        fit: 'Fit',
        fitDesc: 'Cover crops to fill the window; contain shows the whole image',
        fitCover: 'Cover',
        fitContain: 'Contain',
        position: 'Alignment',
        positionDesc: 'Where the image is anchored inside the window',
        positions: { center: 'Center', top: 'Top', bottom: 'Bottom', left: 'Left', right: 'Right' },
        tip: 'Image and settings are stored in this browser only; nothing is uploaded.',
        loading: 'The background engine is not ready yet. Try again in a moment.',
        msgApplied: 'Background applied.',
        msgPersistFailed: 'Background applied, but browser storage is unavailable — you will need to upload again after a reload.',
        msgCleared: 'Background cleared.',
        errNotImage: 'Please choose an image file (JPG / PNG / WebP / GIF / AVIF).',
        errTooLarge: 'The image is larger than 25 MB. Compress it and try again.',
      },
    }

    function pickLang(raw) {
      return String(raw || '').toLowerCase().indexOf('en') === 0 ? 'en' : 'zh'
    }

    /** Active UI language: the host locale service first, then the document. */
    function detectLang(ctx) {
      try {
        const snapshot = ctx && ctx.locale && typeof ctx.locale.getSnapshot === 'function'
          ? ctx.locale.getSnapshot()
          : null
        if (snapshot && typeof snapshot.active === 'string' && snapshot.active !== '') {
          return pickLang(snapshot.active)
        }
      } catch (_) { /* fall through */ }
      try {
        const docLang = document.documentElement && document.documentElement.lang
        if (docLang) return pickLang(docLang)
        if (typeof navigator !== 'undefined' && navigator.language) return pickLang(navigator.language)
      } catch (_) { /* fall through */ }
      return 'zh'
    }

    /* ---- bridge to the injected background engine -------------------------- */

    function getApi() {
      const api = typeof window !== 'undefined' ? window.__DSH_BG_PLUGIN__ : null
      return api && typeof api.getSnapshot === 'function' ? api : null
    }

    const EMPTY_SNAPSHOT = Object.freeze({
      ready: false,
      hasImage: false,
      enabled: false,
      dim: 30,
      blur: 0,
      panel: 62,
      fit: 'cover',
      position: 'center',
      imageUrl: '',
    })

    function getEngineSnapshot() {
      const api = getApi()
      return api ? api.getSnapshot() : EMPTY_SNAPSHOT
    }

    function subscribeEngine(onChange) {
      if (typeof window === 'undefined') return () => {}
      window.addEventListener('dshbg:change', onChange)
      window.addEventListener('dshbg:ready', onChange)
      return () => {
        window.removeEventListener('dshbg:change', onChange)
        window.removeEventListener('dshbg:ready', onChange)
      }
    }

    function useEngineSnapshot() {
      if (typeof React.useSyncExternalStore === 'function') {
        return React.useSyncExternalStore(subscribeEngine, getEngineSnapshot, getEngineSnapshot)
      }
      return getEngineSnapshot()
    }

    function useLang(ctx) {
      const subscribe = React.useCallback((onChange) => {
        try {
          if (ctx && ctx.locale && typeof ctx.locale.subscribe === 'function') {
            const off = ctx.locale.subscribe(onChange)
            return typeof off === 'function' ? off : () => {}
          }
        } catch (_) { /* ignore */ }
        return () => {}
      }, [ctx])
      const get = React.useCallback(() => detectLang(ctx), [ctx])
      if (typeof React.useSyncExternalStore === 'function') {
        return React.useSyncExternalStore(subscribe, get, get)
      }
      return get()
    }

    /* ---- presentational atoms ---------------------------------------------- */

    function uploadIcon() {
      return h('svg', {
        viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8,
        strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true',
      },
        h('path', { d: 'M12 16V4' }),
        h('path', { d: 'm7 9 5-5 5 5' }),
        h('path', { d: 'M4 16v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2' }))
    }

    function Toggle({ checked, disabled, label, onChange }) {
      if (primitives && typeof primitives.Switch === 'function') {
        return h(primitives.Switch, { checked: checked === true, disabled: disabled === true, label, onChange })
      }
      return h('button', {
        type: 'button',
        role: 'switch',
        'aria-checked': checked === true,
        'aria-label': label,
        disabled: disabled === true,
        className: 'dshbg-set-switch',
        onClick: () => { onChange(checked !== true) },
      }, h('span', { className: 'dshbg-set-switch-thumb' }))
    }

    function Btn({ variant, onClick, disabled, className, children }) {
      if (primitives && typeof primitives.Button === 'function') {
        const props = { variant: variant || 'outline', size: 'sm', onClick, disabled: disabled === true }
        if (className) props.className = className
        return h(primitives.Button, props, children)
      }
      return h('button', {
        type: 'button',
        className: className ? 'dshbg-set-btn ' + className : 'dshbg-set-btn',
        'data-variant': variant || 'outline',
        onClick,
        disabled: disabled === true,
      }, children)
    }

    function SliderRow({ label, desc, min, max, value, unit, onChange }) {
      return h('div', { className: 'dshbg-set-row' },
        h('div', { className: 'dshbg-set-copy' },
          h('div', { className: 'dshbg-set-label' }, label),
          h('div', { className: 'dshbg-set-desc' }, desc)),
        h('div', { className: 'dshbg-set-slider' },
          h('input', {
            type: 'range', min, max, step: 1, value, 'aria-label': label,
            onChange: (event) => { onChange(Number(event.target.value)) },
          }),
          h('span', { className: 'dshbg-set-val' }, value + unit)))
    }

    /* ---- the settings page -------------------------------------------------- */

    let pluginCtx = null

    function BackgroundSettings() {
      const s = STRINGS[useLang(pluginCtx)]
      const snap = useEngineSnapshot()
      const inputRef = React.useRef(null)
      const dragDepth = React.useRef(0)
      const noticeTimer = React.useRef(0)
      const [drag, setDrag] = React.useState(false)
      const [notice, setNotice] = React.useState(null)

      React.useEffect(() => () => {
        if (noticeTimer.current) window.clearTimeout(noticeTimer.current)
      }, [])

      const say = (text, tone) => {
        setNotice({ text, tone: tone === 'error' ? 'error' : 'info' })
        if (noticeTimer.current) window.clearTimeout(noticeTimer.current)
        noticeTimer.current = window.setTimeout(() => { setNotice(null) }, 4000)
      }

      const acceptFile = async (file) => {
        if (!file) return
        const api = getApi()
        if (!api) { say(s.loading, 'error'); return }
        let result = null
        try {
          result = await api.setImage(file)
        } catch (_) {
          result = { ok: false, error: 'failed' }
        }
        if (!result || result.ok !== true) {
          say(result && result.error === 'too-large' ? s.errTooLarge : s.errNotImage, 'error')
          return
        }
        if (result.persisted === false) say(s.msgPersistFailed, 'error')
        else say(s.msgApplied, 'info')
      }

      const clear = async () => {
        const api = getApi()
        if (!api) return
        try { await api.clear() } catch (_) { /* engine already reset what it could */ }
        say(s.msgCleared, 'info')
      }

      const update = (patch) => {
        const api = getApi()
        if (api) api.update(patch)
      }

      const openPicker = () => {
        if (inputRef.current) inputRef.current.click()
      }

      const onPick = (event) => {
        const input = event.target
        const file = input.files && input.files[0]
        input.value = ''
        void acceptFile(file)
      }

      const onDragEnter = (event) => {
        event.preventDefault()
        dragDepth.current += 1
        setDrag(true)
      }
      const onDragOver = (event) => {
        event.preventDefault()
        if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy'
        setDrag(true)
      }
      const onDragLeave = (event) => {
        event.preventDefault()
        dragDepth.current = Math.max(0, dragDepth.current - 1)
        if (dragDepth.current === 0) setDrag(false)
      }
      const onDrop = (event) => {
        event.preventDefault()
        dragDepth.current = 0
        setDrag(false)
        const file = event.dataTransfer && event.dataTransfer.files && event.dataTransfer.files[0]
        void acceptFile(file)
      }

      const hasImage = snap.hasImage === true
      const enabled = snap.enabled === true

      return h('div', { className: 'dshbg-set', 'data-dsh-bg-settings': '' },
        h('h2', { className: 'dshbg-set-title' }, s.title),

        h('section', { className: 'dshbg-set-group' },
          h('h3', { className: 'dshbg-set-group-title' }, s.groupImage),
          h('div', { className: 'dshbg-set-card' },
            h('div', { className: 'dshbg-set-image' },
              h('div', {
                className: 'dshbg-set-drop',
                role: 'button',
                tabIndex: 0,
                'data-has-image': hasImage ? 'true' : 'false',
                'data-drag': drag ? 'true' : 'false',
                'aria-label': hasImage ? s.replace : s.choose,
                style: hasImage && snap.imageUrl ? { backgroundImage: 'url("' + snap.imageUrl + '")' } : undefined,
                onClick: openPicker,
                onKeyDown: (event) => {
                  if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); openPicker() }
                },
                onDragEnter, onDragOver, onDragLeave, onDrop,
              },
                h('span', { className: 'dshbg-set-drop-empty' },
                  uploadIcon(),
                  h('span', null, s.dropTitle),
                  h('small', null, s.dropHint)),
                h('span', { className: 'dshbg-set-drop-hint' }, s.dropOverlay)),
              h('input', { ref: inputRef, type: 'file', accept: 'image/*', hidden: true, onChange: onPick }),
              h('div', { className: 'dshbg-set-actions' },
                h(Btn, { variant: 'primary', onClick: openPicker }, hasImage ? s.replace : s.choose),
                h(Btn, {
                  variant: 'ghost',
                  className: 'dshbg-set-clear',
                  disabled: !hasImage,
                  onClick: () => { void clear() },
                }, s.clear))))),

        h('section', { className: 'dshbg-set-group' },
          h('h3', { className: 'dshbg-set-group-title' }, s.groupLook),
          h('div', { className: 'dshbg-set-card' },
            h('div', { className: 'dshbg-set-row' },
              h('div', { className: 'dshbg-set-copy' },
                h('div', { className: 'dshbg-set-label' }, s.enabled),
                h('div', { className: 'dshbg-set-desc' }, hasImage ? s.enabledDesc : s.enabledDescNoImage)),
              h(Toggle, {
                checked: enabled,
                disabled: !hasImage,
                label: s.enabled,
                onChange: (next) => { update({ enabled: next === true }) },
              })),
            h(SliderRow, {
              label: s.dim, desc: s.dimDesc, min: 0, max: 90, value: snap.dim, unit: '%',
              onChange: (value) => { update({ dim: value }) },
            }),
            h(SliderRow, {
              label: s.blur, desc: s.blurDesc, min: 0, max: 40, value: snap.blur, unit: 'px',
              onChange: (value) => { update({ blur: value }) },
            }),
            h(SliderRow, {
              label: s.panel, desc: s.panelDesc, min: 10, max: 100, value: snap.panel, unit: '%',
              onChange: (value) => { update({ panel: value }) },
            }),
            h('div', { className: 'dshbg-set-row' },
              h('div', { className: 'dshbg-set-copy' },
                h('div', { className: 'dshbg-set-label' }, s.fit),
                h('div', { className: 'dshbg-set-desc' }, s.fitDesc)),
              h('div', { className: 'dshbg-set-seg', role: 'group', 'aria-label': s.fit },
                h('button', {
                  type: 'button',
                  'aria-pressed': snap.fit === 'cover' ? 'true' : 'false',
                  onClick: () => { update({ fit: 'cover' }) },
                }, s.fitCover),
                h('button', {
                  type: 'button',
                  'aria-pressed': snap.fit === 'contain' ? 'true' : 'false',
                  onClick: () => { update({ fit: 'contain' }) },
                }, s.fitContain))),
            h('div', { className: 'dshbg-set-row' },
              h('div', { className: 'dshbg-set-copy' },
                h('div', { className: 'dshbg-set-label' }, s.position),
                h('div', { className: 'dshbg-set-desc' }, s.positionDesc)),
              h('select', {
                className: 'dshbg-set-select',
                'aria-label': s.position,
                value: snap.position,
                onChange: (event) => { update({ position: event.target.value }) },
              }, POSITIONS.map((value) => h('option', { key: value, value }, s.positions[value])))))),

        h('p', { className: 'dshbg-set-tip' }, s.tip),

        notice
          ? h('div', { className: 'dshbg-set-msg', 'data-tone': notice.tone, role: 'status', 'aria-live': 'polite' }, notice.text)
          : null)
    }

    /* ---- plugin entry ------------------------------------------------------- */

    function apply(ctx) {
      pluginCtx = ctx
      const slots = (ctx && ctx.slots) || (ctx && typeof ctx.get === 'function' ? ctx.get('slots') : null)
      if (!slots || typeof slots.inject !== 'function' || typeof slots.register !== 'function') {
        console.warn('[dsh-bg-plugin] slots service unavailable; settings page not registered')
        return
      }
      // `settings.section` is the list DSH builds its settings navigation from:
      // one registration adds a page beside the built-in sections. Order 40
      // keeps it after General (0) and Plugins (15).
      slots.inject('settings.section', () => slots.register({
        name: 'settings.section',
        id: SECTION_ID,
        order: 40,
        label: () => STRINGS[detectLang(pluginCtx)].nav,
      }, BackgroundSettings))
      console.info('[dsh-bg-plugin] settings section registered')
    }

    exports.apply = apply
    exports.inject = ['slots']
    return module.exports
  },
})
