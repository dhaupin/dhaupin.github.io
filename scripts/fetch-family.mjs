#!/usr/bin/env node
/**
 * fetch-family.mjs - the suite-launcher bridge to govstruct.
 *
 * The docs hub is the lander for every family docs site, so its `apps` list
 * (the header launcher) is the family roster, not a hand-kept list. govstruct
 * is the system of record; this script reads its registry, maps each member to
 * the `{ id, name, url, blurb }` shape the coreforge shell's apps menu renders,
 * and writes that block into site.config.js.
 *
 *   node scripts/fetch-family.mjs                     # write the apps block
 *   node scripts/fetch-family.mjs --check             # refuse drift
 *   node scripts/fetch-family.mjs --source <url|file> # another registry
 *
 * Zero dependencies. A deterministic writer: same registry, same bytes.
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const CONFIG = join(ROOT, 'site.config.js')
const DEFAULT_SOURCE = 'https://govstruct.creadev.org/registry.v1.json'
const CHECK = process.argv.includes('--check')
const srcArg = process.argv.indexOf('--source')
const SOURCE = srcArg >= 0 ? process.argv[srcArg + 1] : DEFAULT_SOURCE
const vendArg = process.argv.indexOf('--vendored')
const VENDORED = vendArg >= 0 ? process.argv[vendArg + 1] : null

const die = (msg) => {
  console.error(`fetch-family: REFUSED - ${msg}`)
  process.exit(1)
}

async function readRegistry() {
  if (/^https?:\/\//.test(SOURCE)) {
    const res = await fetch(SOURCE, { headers: { accept: 'application/json' } })
    if (!res.ok) die(`registry fetch ${res.status} for ${SOURCE}`)
    return res.json()
  }
  if (!existsSync(SOURCE)) die(`registry file not found: ${SOURCE}`)
  return JSON.parse(readFileSync(SOURCE, 'utf8'))
}

const q = (v) => JSON.stringify(v)

function renderBlock(apps) {
  const lines = apps.map(
    (a) => `    { id: ${q(a.id)}, name: ${q(a.name)}, url: ${q(a.url)}, blurb: ${q(a.blurb)} },`
  )
  return `  apps: [\n${lines.join('\n')}\n  ],`
}

const registry = await readRegistry()
if (!Array.isArray(registry.members) || registry.members.length === 0) {
  die('registry carries no members')
}
if (VENDORED) {
  writeFileSync(VENDORED, JSON.stringify(registry, null, 2) + '\n')
  console.log(`fetch-family: vendored the registry at ${VENDORED}`)
}

const apps = registry.members
  .filter((m) => m.url)
  .map((m) => ({ id: m.id, name: m.name, url: m.url, blurb: m.blurb || '' }))

const block = renderBlock(apps)
let config = readFileSync(CONFIG, 'utf8')

const existing = config.match(/^  apps: \[\n[\s\S]*?\n  \],$/m)
if (existing) {
  if (existing[0] === block) {
    console.log(CHECK ? 'fetch-family:check: PASS (apps matches the registry)' : 'fetch-family: apps up to date')
    process.exit(0)
  }
  if (CHECK) {
    console.error(`fetch-family:check: FAIL - site.config.js apps drifted from ${SOURCE}`)
    process.exit(1)
  }
  config = config.replace(existing[0], block)
} else {
  if (CHECK) {
    console.error('fetch-family:check: FAIL - site.config.js carries no apps block')
    process.exit(1)
  }
  const marker = '\n  // --- portfolio'
  if (!config.includes(marker)) die('site.config.js has no portfolio marker to insert before')
  config = config.replace(marker, `\n${block}\n${marker}`)
}

writeFileSync(CONFIG, config)
console.log(`fetch-family: wrote ${apps.length} app(s) from ${SOURCE}`)
