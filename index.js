/**
 * dsh-bg-plugin — host half.
 *
 * Contributes two structured index-injection rows (`style` + `script`) through
 * the `webserver/index-inject` event. Both the browser Web UI and the desktop
 * shell consume that table, so the background stage and its engine are present
 * in both.
 *
 * No build step and no runtime dependencies: the injected browser assets live
 * in `assets/bg.css` and `assets/bg.js` and are inlined into the boot HTML.
 * The settings page is the separate browser bundle `client.js`, declared via
 * `dsh.client` / `exports["./client"]` in package.json.
 */
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

/** Display name used in diagnostics. */
export const name = 'bg-plugin'

/** Wait for the HTTP carrier before activating; other profiles stay untouched. */
export const inject = ['webServer']

const here = dirname(fileURLToPath(import.meta.url))

/**
 * Escape a closing tag so inline text can never terminate its own element
 * early (the injection contract forbids `</script` / `</style`).
 * @param {string} text raw stylesheet or script source.
 * @param {string} tag element name to guard.
 * @returns {string} safe inline text.
 */
function escapeClosingTag(text, tag) {
  return text.replace(new RegExp(`</${tag}`, 'gi'), `<\\/${tag}`)
}

/**
 * The host renders head rows first and then locates the body insertion point
 * with a regex over the whole document, so a literal `<body>` / `<head>` tag
 * inside an injected asset would hijack that insertion point. Refuse loudly.
 * @param {string} text inline asset source.
 * @param {string} label asset name for the diagnostic.
 */
function assertNoTagHazards(text, label) {
  const hazard = /<(?:body|head)(?:\s[^>]*)?>/i.exec(text)
  if (hazard !== null) {
    throw new Error(
      `[dsh-bg-plugin] assets/${label} contains the literal tag ${hazard[0]}; ` +
      'remove it so index-injection placement stays intact',
    )
  }
}

/** Read the browser assets once, at activation. Throws loudly when missing. */
function loadAssets() {
  const css = readFileSync(join(here, 'assets', 'bg.css'), 'utf8')
  const js = readFileSync(join(here, 'assets', 'bg.js'), 'utf8')
  assertNoTagHazards(css, 'bg.css')
  assertNoTagHazards(js, 'bg.js')
  return {
    style: { kind: 'style', text: escapeClosingTag(css, 'style') },
    script: { kind: 'script', placement: 'body', text: escapeClosingTag(js, 'script') },
  }
}

/**
 * @param {import('@deepseek-ai/cordis').Context} ctx
 */
export function apply(ctx) {
  const rows = loadAssets()
  // Reversible listener: `ctx.on` removes it automatically when the plugin
  // is disabled, reloaded or disposed.
  ctx.on('webserver/index-inject', (table) => {
    table.push(rows.style, rows.script)
  })
}
