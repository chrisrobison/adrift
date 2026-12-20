#!/usr/bin/env node
/**
 * Zero-dependency production bundler for Adrift.
 * Reads ./index.html, inlines local CSS and the ES module graph starting from
 * <script type="module" src="...">, and writes a single self-contained ./dist/index.html.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const entryHtmlPath = path.join(root, 'index.html');
const distDir = path.join(root, 'dist');
const outHtmlPath = path.join(distDir, 'index.html');

function toId(absPath) {
  return path.relative(root, absPath).split(path.sep).join('/');
}

/**
 * Splits JS source into top-level code segments vs. comments/strings/templates,
 * so we only rewrite real top-level import/export statements and never touch
 * shader strings, HTML template strings, or comments.
 */
function scanTopLevel(src) {
  const tokens = []; // { type: 'code'|'other', text, start, end }
  let i = 0, len = src.length, depth = 0, codeStart = 0;

  const flushCode = end => {
    if (end > codeStart) tokens.push({ type: 'code', text: src.slice(codeStart, end), start: codeStart, end, depth });
  };

  function scanTemplate() {
    i++; // opening `
    while (i < len) {
      if (src[i] === '\\') { i += 2; continue; }
      if (src[i] === '`') { i++; return; }
      if (src[i] === '$' && src[i + 1] === '{') {
        i += 2;
        let td = 1;
        while (i < len && td > 0) {
          const ch = src[i];
          if (ch === '{') { td++; i++; }
          else if (ch === '}') { td--; i++; }
          else if (ch === '\'' || ch === '"') scanString(ch);
          else if (ch === '`') scanTemplate();
          else if (ch === '/' && src[i + 1] === '/') { while (i < len && src[i] !== '\n') i++; }
          else if (ch === '/' && src[i + 1] === '*') { i += 2; while (i < len && !(src[i] === '*' && src[i + 1] === '/')) i++; i += 2; }
          else i++;
        }
        continue;
      }
      i++;
    }
  }

  function scanString(quote) {
    i++;
    while (i < len) {
      if (src[i] === '\\') { i += 2; continue; }
      if (src[i] === quote) { i++; return; }
      i++;
    }
  }

  while (i < len) {
    const ch = src[i];
    if (ch === '/' && src[i + 1] === '/') {
      flushCode(i);
      const s = i;
      while (i < len && src[i] !== '\n') i++;
      tokens.push({ type: 'other', text: src.slice(s, i), start: s, end: i });
      codeStart = i;
    } else if (ch === '/' && src[i + 1] === '*') {
      flushCode(i);
      const s = i;
      i += 2;
      while (i < len && !(src[i] === '*' && src[i + 1] === '/')) i++;
      i = Math.min(len, i + 2);
      tokens.push({ type: 'other', text: src.slice(s, i), start: s, end: i });
      codeStart = i;
    } else if (ch === '\'' || ch === '"') {
      flushCode(i);
      const s = i;
      scanString(ch);
      tokens.push({ type: 'other', text: src.slice(s, i), start: s, end: i });
      codeStart = i;
    } else if (ch === '`') {
      flushCode(i);
      const s = i;
      scanTemplate();
      tokens.push({ type: 'other', text: src.slice(s, i), start: s, end: i });
      codeStart = i;
    } else if (ch === '{') {
      flushCode(i + 1);
      depth++;
      codeStart = i + 1;
      i++;
    } else if (ch === '}') {
      flushCode(i);
      depth = Math.max(0, depth - 1);
      tokens.push({ type: 'code', text: '}', start: i, end: i + 1, depth });
      codeStart = i + 1;
      i++;
    } else {
      i++;
    }
  }
  flushCode(len);
  return tokens;
}

/**
 * Extracts top-level declared binding names from a const/let/var declaration list.
 * Handles simple identifiers, destructuring, and multi-declarator lists like `const a = 1, b = [2, 3];`.
 */
function extractDeclaredNames(declBody) {
  const names = [];
  let i = 0, len = declBody.length;
  let paren = 0, brace = 0, bracket = 0;

  function skipLiteral() {
    const ch = declBody[i];
    if (ch === '\'' || ch === '"') {
      i++;
      while (i < len) { if (declBody[i] === '\\') i += 2; else if (declBody[i] === ch) { i++; break; } else i++; }
      return true;
    }
    if (ch === '`') {
      i++;
      while (i < len) { if (declBody[i] === '\\') i += 2; else if (declBody[i] === '`') { i++; break; } else i++; }
      return true;
    }
    return false;
  }

  // Split top-level declarators by comma at depth 0
  const parts = [];
  let start = 0;
  while (i < len) {
    if (skipLiteral()) continue;
    const ch = declBody[i];
    if (ch === '(') paren++;
    else if (ch === ')') paren--;
    else if (ch === '{') brace++;
    else if (ch === '}') brace--;
    else if (ch === '[') bracket++;
    else if (ch === ']') bracket--;
    else if (ch === ',' && paren === 0 && brace === 0 && bracket === 0) {
      parts.push(declBody.slice(start, i));
      start = i + 1;
    } else if (ch === ';' && paren === 0 && brace === 0 && bracket === 0) {
      parts.push(declBody.slice(start, i));
      start = len;
      break;
    }
    i++;
  }
  if (start < len) parts.push(declBody.slice(start));

  for (const part of parts) {
    // Take only the LHS before `=` (at depth 0)
    let p = 0, br = 0, bk = 0, eq = part.length;
    for (let k = 0; k < part.length; k++) {
      const c = part[k];
      if (c === '{') br++; else if (c === '}') br--;
      else if (c === '[') bk++; else if (c === ']') bk--;
      else if (c === '=' && br === 0 && bk === 0) { eq = k; break; }
    }
    const lhs = part.slice(0, eq).trim();
    const idMatch = lhs.match(/^([A-Za-z_$][\w$]*)$/);
    if (idMatch) {
      names.push(idMatch[1]);
    } else if (lhs.startsWith('{') || lhs.startsWith('[')) {
      // Destructuring binding
      for (const m of lhs.matchAll(/(?:^|[,{\[\s])(?:[A-Za-z_$][\w$]*\s*:\s*)?([A-Za-z_$][\w$]*)(?=\s*(?:[,}\]=]|$))/g)) {
        names.push(m[1]);
      }
    }
  }
  return names;
}

const modules = new Map(); // id -> { absPath, code, deps }

function loadModule(absPath) {
  const id = toId(absPath);
  if (modules.has(id)) return id;
  const raw = fs.readFileSync(absPath, 'utf8');
  const dir = path.dirname(absPath);
  const deps = [];
  const exportsList = []; // [exportName, localExpr]

  // Build masked copy where comments/strings/nested blocks are spaces so regexes only match top-level statements
  const tokens = scanTopLevel(raw);
  let masked = '';
  for (const tok of tokens) {
    if (tok.type === 'code' && tok.depth === 0) {
      masked += tok.text;
    } else {
      masked += tok.text.replace(/[^\n]/g, ' ');
    }
  }

  const edits = []; // { start, end, replacement }

  const resolveDep = spec => {
    const depAbs = path.resolve(dir, spec);
    const depId = loadModule(depAbs);
    deps.push(depId);
    return depId;
  };

  // Match top-level import statements on masked text, reading exact specifier from raw text
  const importRe = /(^|\n)[ \t]*import\b([^;\n]*(?:\n[^;\n]*)*?)(?:;|\n(?=[ \t]*(?:import|export|const|let|var|function|class|if|for|while|switch|try|\/[/*]|$)))/g;
  // Simpler and exact: match specific import forms against raw using positions verified in masked
  const checkTop = idx => {
    const ch = masked[idx];
    return ch !== ' ';
  };

  // Scan top-level statements by finding `import` and `export` keywords at line-start in `masked`
  const stmtRe = /^[ \t]*(import|export)\b/gm;
  let m;
  while ((m = stmtRe.exec(masked)) !== null) {
    const kwStart = m.index + m[0].indexOf(m[1]);
    if (!checkTop(kwStart)) continue;
    const kw = m[1];

    if (kw === 'import') {
      // Find end of import statement: `from '...'` or side-effect `'...'`
      const rest = raw.slice(kwStart);
      const sideEff = rest.match(/^import\s+(['"])([^'"]+)\1\s*;?/);
      if (sideEff) {
        const depId = resolveDep(sideEff[2]);
        edits.push({ start: kwStart, end: kwStart + sideEff[0].length, replacement: `__req(${JSON.stringify(depId)});` });
        stmtRe.lastIndex = kwStart + sideEff[0].length;
        continue;
      }
      const fromMatch = rest.match(/^import\s+([\s\S]*?)\s+from\s+(['"])([^'"]+)\2\s*;?/);
      if (!fromMatch) throw new Error(`Unsupported import syntax in ${id}: ${rest.slice(0, 80)}`);
      const clause = fromMatch[1].trim();
      const depId = resolveDep(fromMatch[3]);
      let rep = '';
      if (clause.startsWith('*')) {
        const ns = clause.match(/^\*\s+as\s+([A-Za-z_$][\w$]*)$/);
        rep = `const ${ns[1]} = __req(${JSON.stringify(depId)});`;
      } else if (clause.startsWith('{')) {
        const inner = clause.slice(1, -1).replace(/\bas\b/g, ':');
        rep = `const { ${inner} } = __req(${JSON.stringify(depId)});`;
      } else if (clause.includes('{')) {
        const idx = clause.indexOf(',');
        const defName = clause.slice(0, idx).trim();
        const named = clause.slice(idx + 1).trim().slice(1, -1).replace(/\bas\b/g, ':');
        rep = `const __imp = __req(${JSON.stringify(depId)}), ${defName} = __imp.default, { ${named} } = __imp;`;
      } else {
        rep = `const ${clause} = __req(${JSON.stringify(depId)}).default;`;
      }
      edits.push({ start: kwStart, end: kwStart + fromMatch[0].length, replacement: rep });
      stmtRe.lastIndex = kwStart + fromMatch[0].length;
    } else if (kw === 'export') {
      const rest = raw.slice(kwStart);
      let hit;
      if ((hit = rest.match(/^export\s+default\s+/))) {
        edits.push({ start: kwStart, end: kwStart + hit[0].length, replacement: 'const __default = ' });
        exportsList.push(['default', '__default']);
      } else if ((hit = rest.match(/^export\s+(async\s+)?function\s+([A-Za-z_$][\w$]*)/))) {
        edits.push({ start: kwStart, end: kwStart + 'export '.length, replacement: '' });
        exportsList.push([hit[2], hit[2]]);
      } else if ((hit = rest.match(/^export\s+class\s+([A-Za-z_$][\w$]*)/))) {
        edits.push({ start: kwStart, end: kwStart + 'export '.length, replacement: '' });
        exportsList.push([hit[1], hit[1]]);
      } else if ((hit = rest.match(/^export\s+(const|let|var)\s+/))) {
        // Find terminating `;` in masked at top level
        let endSemi = masked.indexOf(';', kwStart + hit[0].length);
        if (endSemi < 0) endSemi = raw.length;
        const declBody = raw.slice(kwStart + hit[0].length, endSemi);
        for (const name of extractDeclaredNames(declBody)) exportsList.push([name, name]);
        edits.push({ start: kwStart, end: kwStart + 'export '.length, replacement: '' });
      } else if ((hit = rest.match(/^export\s+\*\s+from\s+(['"])([^'"]+)\1\s*;?/))) {
        const depId = resolveDep(hit[2]);
        edits.push({ start: kwStart, end: kwStart + hit[0].length, replacement: `Object.assign(__exp, __req(${JSON.stringify(depId)}));` });
        stmtRe.lastIndex = kwStart + hit[0].length;
      } else if ((hit = rest.match(/^export\s*\{([\s\S]*?)\}\s*(?:from\s*(['"])([^'"]+)\2)?\s*;?/))) {
        const specs = hit[1].split(',').map(s => s.trim()).filter(Boolean);
        if (hit[3]) {
          const depId = resolveDep(hit[3]);
          const lines = specs.map(s => {
            const [local, exp] = s.split(/\s+as\s+/).map(x => x.trim());
            return `Object.defineProperty(__exp, ${JSON.stringify(exp || local)}, { enumerable: true, get: () => __re[${JSON.stringify(local)}] });`;
          });
          edits.push({ start: kwStart, end: kwStart + hit[0].length, replacement: `{ const __re = __req(${JSON.stringify(depId)}); ${lines.join(' ')} }` });
        } else {
          for (const s of specs) {
            const [local, exp] = s.split(/\s+as\s+/).map(x => x.trim());
            exportsList.push([exp || local, local]);
          }
          edits.push({ start: kwStart, end: kwStart + hit[0].length, replacement: '' });
        }
        stmtRe.lastIndex = kwStart + hit[0].length;
      } else {
        throw new Error(`Unsupported export syntax in ${id}: ${rest.slice(0, 80)}`);
      }
    }
  }

  // Apply edits back-to-front
  let transformed = raw;
  for (let k = edits.length - 1; k >= 0; k--) {
    const e = edits[k];
    transformed = transformed.slice(0, e.start) + e.replacement + transformed.slice(e.end);
  }

  const exportFooter = exportsList.length
    ? '\n' + exportsList.map(([k, v]) => `Object.defineProperty(__exp, ${JSON.stringify(k)}, { enumerable: true, get: () => ${v} });`).join('\n')
    : '';

  modules.set(id, { absPath, code: transformed + exportFooter, deps });
  return id;
}

// Build ./dist/index.html
let html = fs.readFileSync(entryHtmlPath, 'utf8');

// 1. Inline local stylesheets
html = html.replace(/<link\s+rel="stylesheet"\s+href="(\.\/[^"]+)">/g, (_, href) => {
  const cssPath = path.resolve(root, href);
  const css = fs.readFileSync(cssPath, 'utf8').trim();
  return `<style>\n${css}\n</style>`;
});

// 2. Inline entry ES module graph
const scriptMatch = html.match(/<script\s+type="module"\s+src="(\.\/[^"]+)"><\/script>/);
if (!scriptMatch) throw new Error('Could not find local <script type="module" src="./..."> in index.html');
const entryAbs = path.resolve(root, scriptMatch[1]);
const entryId = loadModule(entryAbs);

const registry = [];
for (const [id, mod] of modules) {
  registry.push(`${JSON.stringify(id)}(__exp, __req) {\n${mod.code}\n}`);
}

const bundleJs = `
const __mods = {\n${registry.join(',\n')}\n};
const __cache = Object.create(null);
function __req(id) {
  if (__cache[id]) return __cache[id];
  const exp = {};
  __cache[id] = exp;
  __mods[id](exp, __req);
  return exp;
}
__req(${JSON.stringify(entryId)});
`.replace(/<\/script>/gi, '<\\/script>');

html = html.replace(scriptMatch[0], `<script type="module">\n${bundleJs}\n</script>`);

fs.mkdirSync(distDir, { recursive: true });
fs.writeFileSync(outHtmlPath, html, 'utf8');

const kb = (Buffer.byteLength(html, 'utf8') / 1024).toFixed(1);
console.log(`Built dist/index.html (${kb} KB, ${modules.size} modules)`);
