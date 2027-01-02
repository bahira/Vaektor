#!/usr/bin/env node
// Audit all docs/*.html against auditCraftHtml() and enforce docs/ hygiene invariants
// (excluding docs/vendor/): zero external CDN URLs, zero ctx.filter='blur(...)' calls,
// zero broken local relative href/src links, and every file < 5 MiB.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { auditCraftHtml } from '../engine/visual-oracle.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DOCS_DIR = path.join(REPO_ROOT, 'docs');
const MAX_FILE_BYTES = 5 * 1024 * 1024; // 5,242,880 B

const CDN_URL_RE = /https?:\/\/[^\s"'<>)]*(?:cdn\.|unpkg|jsdelivr|fonts\.googleapis|pexels|cdnjs)[^\s"'<>)]*/gi;
// Exclude literal documentation ellipsis `blur(...)` while catching real static and dynamic filter calls.
const FILTER_BLUR_RE = /\.filter\s*=\s*['"`][^'"`]*blur\s*\((?!\s*\.\.\.\s*\))/gi;
const LOCAL_LINK_RE = /\b(?:href|src)\s*=\s*(['"])([^'"]+)\1/gi;
const TEXT_EXTS = new Set(['.html', '.htm', '.mjs', '.js', '.cjs', '.css', '.svg', '.md', '.json', '.wgsl']);

const jsonMode = process.argv.includes('--json');

function walkDocs(dir, out = []) {
  const entries = fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
  for (const ent of entries) {
    const full = path.join(dir, ent.name);
    const rel = path.relative(DOCS_DIR, full).split(path.sep).join('/');
    if (rel === 'vendor' || rel.startsWith('vendor/')) continue;
    if (ent.isDirectory()) {
      walkDocs(full, out);
    } else if (ent.isFile()) {
      out.push({ full, rel });
    }
  }
  return out;
}

function findLineNumber(text, index) {
  let line = 1;
  for (let i = 0; i < index; i++) {
    if (text.charCodeAt(i) === 10) line++;
  }
  return line;
}

function safeDecode(str) {
  try {
    return decodeURIComponent(str);
  } catch {
    return str;
  }
}

const allHtmlFiles = fs
  .readdirSync(DOCS_DIR)
  .filter((name) => name.endsWith('.html'))
  .sort((a, b) => a.localeCompare(b));

const htmlResults = [];
const brokenLinks = [];

for (const name of allHtmlFiles) {
  const full = path.join(DOCS_DIR, name);
  const src = fs.readFileSync(full, 'utf8');
  const report = auditCraftHtml(src);
  htmlResults.push({
    file: `docs/${name}`,
    score: report.score,
    ok: report.ok,
    defects: report.defects.map((d) => d.id),
    warnings: report.warnings.map((w) => w.id),
  });

  const withoutComments = src.replace(/<!--[\s\S]*?-->/g, (m) => m.replace(/[^\n]/g, ' '));
  LOCAL_LINK_RE.lastIndex = 0;
  let m;
  while ((m = LOCAL_LINK_RE.exec(withoutComments)) !== null) {
    const raw = m[2].trim();
    if (!raw) continue;
    if (/^(?:https?:|mailto:|data:|#)/i.test(raw)) continue;
    if (raw.includes('${')) continue;
    const clean = raw.split('#')[0].split('?')[0];
    if (!clean || clean === '.') continue;
    const target = path.resolve(DOCS_DIR, safeDecode(clean));
    if (!fs.existsSync(target)) {
      brokenLinks.push({
        file: `docs/${name}`,
        line: findLineNumber(withoutComments, m.index),
        attr: m[0],
        target: raw,
      });
    }
  }
}

const docsFiles = walkDocs(DOCS_DIR);
const cdnUrls = [];
const filterBlur = [];
const oversizeFiles = [];

for (const { full, rel } of docsFiles) {
  const stat = fs.statSync(full);
  if (stat.size >= MAX_FILE_BYTES) {
    oversizeFiles.push({
      file: `docs/${rel}`,
      bytes: stat.size,
      limitBytes: MAX_FILE_BYTES,
    });
  }

  const ext = path.extname(rel).toLowerCase();
  if (!TEXT_EXTS.has(ext)) continue;

  const content = fs.readFileSync(full, 'utf8');

  CDN_URL_RE.lastIndex = 0;
  let cm;
  while ((cm = CDN_URL_RE.exec(content)) !== null) {
    cdnUrls.push({
      file: `docs/${rel}`,
      line: findLineNumber(content, cm.index),
      match: cm[0],
    });
  }

  FILTER_BLUR_RE.lastIndex = 0;
  let bm;
  while ((bm = FILTER_BLUR_RE.exec(content)) !== null) {
    filterBlur.push({
      file: `docs/${rel}`,
      line: findLineNumber(content, bm.index),
      match: bm[0],
    });
  }
}

const htmlPassCount = htmlResults.filter((r) => r.ok).length;
const htmlFailCount = htmlResults.length - htmlPassCount;
const hygieneOk =
  cdnUrls.length === 0 &&
  filterBlur.length === 0 &&
  brokenLinks.length === 0 &&
  oversizeFiles.length === 0;
const ok = htmlFailCount === 0 && hygieneOk;

const payload = {
  ok,
  htmlCount: htmlResults.length,
  htmlPassCount,
  htmlFailCount,
  scannedDocsFiles: docsFiles.length,
  maxFileBytes: MAX_FILE_BYTES,
  files: htmlResults,
  hygiene: {
    ok: hygieneOk,
    cdnUrls,
    filterBlur,
    brokenLinks,
    oversizeFiles,
  },
};

if (jsonMode) {
  process.stdout.write(`${JSON.stringify(payload, null, 2)}\n`);
} else {
  const fileW = Math.max(4, ...htmlResults.map((r) => r.file.length));
  const defW = Math.max(7, ...htmlResults.map((r) => (r.defects.join(', ') || '-').length));
  const warnW = Math.max(8, ...htmlResults.map((r) => (r.warnings.join(', ') || '-').length));

  const hdr = `${'file'.padEnd(fileW)} | score | ok   | ${'defects'.padEnd(defW)} | ${'warnings'.padEnd(warnW)}`;
  const sep = `${'-'.repeat(fileW)}-+-${'-'.repeat(5)}-+-${'-'.repeat(4)}-+-${'-'.repeat(defW)}-+-${'-'.repeat(warnW)}`;
  console.log(hdr);
  console.log(sep);
  for (const r of htmlResults) {
    const scoreStr = String(r.score).padStart(5);
    const okStr = (r.ok ? 'PASS' : 'FAIL').padEnd(4);
    const defStr = (r.defects.join(', ') || '-').padEnd(defW);
    const warnStr = (r.warnings.join(', ') || '-').padEnd(warnW);
    console.log(`${r.file.padEnd(fileW)} | ${scoreStr} | ${okStr} | ${defStr} | ${warnStr}`);
  }
  console.log('');
  console.log(
    `HTML: ${htmlPassCount}/${htmlResults.length} PASS | Hygiene (${docsFiles.length} files, excl. docs/vendor/): ` +
      `cdn=${cdnUrls.length}, filterBlur=${filterBlur.length}, brokenLinks=${brokenLinks.length}, >=5MiB=${oversizeFiles.length}`,
  );
  for (const hit of cdnUrls) console.log(`  [CDN] ${hit.file}:${hit.line} -> ${hit.match}`);
  for (const hit of filterBlur) console.log(`  [BLUR] ${hit.file}:${hit.line} -> ${hit.match}`);
  for (const hit of brokenLinks) console.log(`  [LINK] ${hit.file}:${hit.line} -> ${hit.target}`);
  for (const hit of oversizeFiles) console.log(`  [SIZE] ${hit.file} -> ${hit.bytes} B (>= ${hit.limitBytes} B)`);
}

process.exitCode = ok ? 0 : 1;
