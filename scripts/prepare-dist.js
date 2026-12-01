const fs = require('node:fs')
const path = require('node:path')

const rootDir = path.resolve(__dirname, '..')

// Dual-format markers: the package root is CommonJS (the legacy "main" field
// and maintenance scripts), while each dist flavor declares its own module system.
fs.writeFileSync(path.join(rootDir, 'dist/esm/package.json'), `${JSON.stringify({ type: 'module' })}\n`)
fs.writeFileSync(path.join(rootDir, 'dist/cjs/package.json'), `${JSON.stringify({ type: 'commonjs' })}\n`)

// Dual type declarations: ship the CJS flavor as .d.cts, so the "require"
// condition never resolves the ESM-shaped .d.ts (attw's FalseESM problem).
// Declaration maps are renamed alongside and their "file"/sourceMappingURL
// fields are patched to match.
const cjsDir = path.join(rootDir, 'dist/cjs')
for (const file of fs.readdirSync(cjsDir)) {
  if (!file.endsWith('.d.ts')) continue
  const base = file.slice(0, -'.d.ts'.length)
  const dtsPath = path.join(cjsDir, file)
  const dctsPath = path.join(cjsDir, `${base}.d.cts`)
  fs.renameSync(dtsPath, dctsPath)
  const contents = fs.readFileSync(dctsPath, 'utf8')
  fs.writeFileSync(dctsPath, contents
    .replaceAll(`sourceMappingURL=${base}.d.ts.map`, `sourceMappingURL=${base}.d.cts.map`)
    // A './x.js' specifier resolves to './x.d.ts', which the rename above just
    // removed: NodeNext would fall back to the untyped .js file and every
    // re-exported symbol would silently degrade to `any`. '.cjs' resolves to
    // the renamed './x.d.cts'.
    .replaceAll(/(from\s+'\.[^']*?)\.js(')/g, '$1.cjs$2'))
  const mapPath = path.join(cjsDir, `${base}.d.ts.map`)
  if (fs.existsSync(mapPath)) {
    const map = JSON.parse(fs.readFileSync(mapPath, 'utf8'))
    map.file = `${base}.d.cts`
    fs.writeFileSync(path.join(cjsDir, `${base}.d.cts.map`), `${JSON.stringify(map)}\n`)
    fs.rmSync(mapPath)
  }
}

// Sources import with explicit .js specifiers, so the emitted ESM files
// are valid Node ESM as-is — no specifier patching is needed anymore.
