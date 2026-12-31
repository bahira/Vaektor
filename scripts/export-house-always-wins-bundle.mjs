#!/usr/bin/env node
// Zero-dependency bundle exporter for THE HOUSE ALWAYS WINS playable web demo.
// Usage:
//   node scripts/export-house-always-wins-bundle.mjs --check
//   node scripts/export-house-always-wins-bundle.mjs --out /tmp/haw-web-bundle

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, '..');
const DOCS_DIR = path.join(REPO_ROOT, 'docs');

function parseArgs(argv) {
  const opts = {
    outDir: '/tmp/haw-web-bundle',
    checkOnly: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--check') {
      opts.checkOnly = true;
    } else if (a === '--out' && argv[i + 1]) {
      opts.outDir = path.resolve(argv[++i]);
    } else if (a.startsWith('--out=')) {
      opts.outDir = path.resolve(a.slice('--out='.length));
    } else if (a === '-h' || a === '--help') {
      console.log('Usage: node scripts/export-house-always-wins-bundle.mjs [--check] [--out <dir>]');
      process.exit(0);
    } else {
      throw new Error(`Unknown argument: ${a}`);
    }
  }
  return opts;
}

function walkFiles(dirPath, predicate = () => true, out = []) {
  if (!fs.existsSync(dirPath)) return out;
  const entries = fs.readdirSync(dirPath, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
  for (const ent of entries) {
    const full = path.join(dirPath, ent.name);
    if (ent.isDirectory()) {
      walkFiles(full, predicate, out);
    } else if (ent.isFile() && predicate(full, ent.name)) {
      out.push(full);
    }
  }
  return out;
}

function sha256File(filePath) {
  const buf = fs.readFileSync(filePath);
  return {
    size: buf.byteLength,
    sha256: crypto.createHash('sha256').update(buf).digest('hex'),
  };
}

function collectBundleFiles() {
  const required = [
    path.join(DOCS_DIR, 'house-always-wins.html'),
    path.join(DOCS_DIR, 'vaektor-gl2.mjs'),
    path.join(DOCS_DIR, 'vaektor-xl-holostack.wasm'),
  ];

  const missing = required.filter((f) => !fs.existsSync(f));
  const hawModules = walkFiles(path.join(DOCS_DIR, 'house-always-wins'), (_full, name) => name.endsWith('.mjs'));
  const engineModules = walkFiles(path.join(DOCS_DIR, 'engine'), (_full, name) => name.endsWith('.mjs') || name.endsWith('.js') || name.endsWith('.wasm'));
  const hawSprites = walkFiles(path.join(DOCS_DIR, 'assets'), (full, name) => (
    path.dirname(full) === path.join(DOCS_DIR, 'assets') && name.startsWith('haw-') && name.endsWith('.png')
  ));
  const hawVoices = walkFiles(path.join(DOCS_DIR, 'assets', 'haw-vo'), (_full, name) => name.endsWith('.mp3'));

  const optionalExtras = [
    path.join(DOCS_DIR, 'vaektor.wasm'),
  ].filter((f) => fs.existsSync(f));

  if (hawModules.length === 0) missing.push(path.join(DOCS_DIR, 'house-always-wins/*.mjs'));
  if (engineModules.length === 0) missing.push(path.join(DOCS_DIR, 'engine/**/*.mjs'));
  if (hawSprites.length === 0) missing.push(path.join(DOCS_DIR, 'assets/haw-*.png'));
  if (hawVoices.length === 0) missing.push(path.join(DOCS_DIR, 'assets/haw-vo/*.mp3'));

  const all = [...required, ...optionalExtras, ...hawModules, ...engineModules, ...hawSprites, ...hawVoices];
  const unique = Array.from(new Set(all)).sort((a, b) => a.localeCompare(b));

  return {
    files: unique,
    missing,
    counts: {
      core: required.length + optionalExtras.length,
      hawModules: hawModules.length,
      engineModules: engineModules.length,
      hawSprites: hawSprites.length,
      hawVoices: hawVoices.length,
    },
  };
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  const { files, missing, counts } = collectBundleFiles();

  if (missing.length > 0) {
    console.error('Bundle check FAILED — missing required files:');
    for (const m of missing) console.error(`  - ${path.relative(REPO_ROOT, m)}`);
    process.exit(1);
  }

  let totalBytes = 0;
  const manifestFiles = [];
  for (const full of files) {
    const rel = path.relative(DOCS_DIR, full).split(path.sep).join('/');
    const { size, sha256 } = sha256File(full);
    totalBytes += size;
    manifestFiles.push({ path: rel, size, sha256 });
  }

  const summary = {
    entry: 'house-always-wins.html',
    totalFiles: manifestFiles.length,
    totalBytes,
    totalMB: Number((totalBytes / (1024 * 1024)).toFixed(2)),
    counts,
  };

  if (opts.checkOnly) {
    console.log(JSON.stringify({ status: 'ok', mode: 'check', ...summary }, null, 2));
    return;
  }

  fs.rmSync(opts.outDir, { recursive: true, force: true });
  fs.mkdirSync(opts.outDir, { recursive: true });

  for (const entry of manifestFiles) {
    const src = path.join(DOCS_DIR, entry.path);
    const dst = path.join(opts.outDir, entry.path);
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.copyFileSync(src, dst);
  }

  const manifest = {
    name: 'vaektor-house-always-wins',
    generatedAt: new Date().toISOString(),
    ...summary,
    files: manifestFiles,
  };
  fs.writeFileSync(path.join(opts.outDir, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n', 'utf8');

  console.log(JSON.stringify({ status: 'ok', mode: 'export', outDir: opts.outDir, ...summary }, null, 2));
}

main();
