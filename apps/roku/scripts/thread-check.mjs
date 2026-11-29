// Static checks for two things the Roku simulator does not enforce and a real TV does:
//  1. MAIN|TASK-only objects (roUrlTransfer, roAppManager, ...) created in code that runs on the RENDER thread.
//     Everything a non-Task component includes runs on the render thread, so only Task components may use them.
//  2. Fields set on nodes whose type does not declare them (each one logs a warning on the TV, and reading the
//     field back later gives invalid).
// Run: node apps/roku/scripts/thread-check.mjs
// Silence one line with a trailing comment containing: thread-ok
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const RENDER_FORBIDDEN = ['rourltransfer', 'rofilesystem', 'roappmanager', 'rochannelstore', 'roinput', 'roimagemetadata', 'rovideoplayer', 'roaudioplayer', 'roaudioresource', 'rotexturemanager', 'rodatagramsocket', 'rostreamsocket'];
const RENDER_BLOCKING = [/\bwait\s*\(/i, /\bsleep\s*\(/i, /\.waitmessage\s*\(/i];

const BASE = ['id', 'visible', 'opacity', 'translation', 'rotation', 'scale', 'scaleRotateCenter', 'childRenderOrder', 'inheritParentTransform', 'inheritParentOpacity', 'clippingRect', 'renderPass', 'muteAudioGuide', 'focusable', 'focusedChild', 'change', 'metadata', 'enableRenderTracking', 'renderTracking'];
const BUILTIN = {
  Node: ['id', 'focusedChild', 'change', 'metadata'],
  Group: BASE,
  Rectangle: [...BASE, 'color', 'width', 'height'],
  Poster: [...BASE, 'uri', 'loadSync', 'loadWidth', 'loadHeight', 'loadDisplayMode', 'loadStatus', 'bitmapWidth', 'bitmapHeight', 'bitmapMargins', 'blendColor', 'width', 'height', 'failedBitmapUri', 'loadingBitmapUri', 'loadingBitmapOpacity', 'audioGuideText', 'isFailedBitmapUri'],
  Label: [...BASE, 'text', 'color', 'font', 'horizAlign', 'vertAlign', 'wrap', 'lineSpacing', 'maxLines', 'numLines', 'truncateOnDelimiter', 'ellipsisText', 'ellipsizeOnBoundary', 'isTextEllipsized', 'displayPartialLines', 'width', 'height', 'infoText'],
  MaskGroup: [...BASE, 'maskUri', 'maskSize', 'maskOffset', 'maskBitmapWidth', 'maskBitmapHeight', 'maskContentOffset'],
  LayoutGroup: [...BASE, 'layoutDirection', 'horizAlignment', 'vertAlignment', 'itemSpacings', 'addItemSpacingAfterChild'],
  Timer: ['id', 'control', 'duration', 'repeat', 'fire'],
  Animation: ['id', 'control', 'duration', 'easeFunction', 'repeat', 'optional', 'delay', 'state', 'easePosition', 'fraction', 'reverse'],
  Task: ['id', 'control', 'state', 'functionName', 'progress'],
  Scene: [...BASE, 'backgroundURI', 'backgroundColor', 'backgroundUri', 'currentDesignResolution', 'dialog', 'palette', 'overhangVisible', 'allowScreenSaver'],
};
for (const t of ['FloatFieldInterpolator', 'Vector2DFieldInterpolator', 'ColorFieldInterpolator', 'StringFieldInterpolator']) BUILTIN[t] = ['id', 'key', 'keyValue', 'fieldToInterp', 'reverse', 'fraction', 'value'];

const read = (file) => readFileSync(file, 'utf8');
const rel = (file) => file.replace(root, 'apps/roku').replace(/\\/g, '/');
const code = (line) => line.replace(/'.*$/, '');

function parseComponents() {
  const dir = join(root, 'components');
  const comps = {};
  for (const name of readdirSync(dir).filter((f) => f.endsWith('.xml'))) {
    const xml = read(join(dir, name));
    const head = /<component\s+name="([^"]+)"(?:\s+extends="([^"]+)")?/.exec(xml);
    if (!head) continue;
    const iface = /<interface>([\s\S]*?)<\/interface>/.exec(xml);
    const fields = new Set();
    if (iface) for (const m of iface[1].matchAll(/<field\s+id="([^"]+)"/g)) fields.add(m[1]);
    const scripts = [...xml.matchAll(/<script[^>]*uri="([^"]+)"/g)].map((m) => m[1]);
    const children = xml.split('<children>')[1] || '';
    const ids = {};
    for (const m of children.matchAll(/<([A-Za-z0-9_]+)\s[^>]*?\bid="([^"]+)"/g)) ids[m[2]] = m[1];
    comps[head[1]] = { name: head[1], extends: head[2] || 'Group', fields, scripts, ids, xml, file: join(dir, name) };
  }
  return comps;
}

function allowedFields(comps, type) {
  if (!type) return null;
  if (comps[type]) {
    const parent = allowedFields(comps, comps[type].extends);
    if (!parent) return null;
    return new Set([...parent, ...comps[type].fields]);
  }
  const b = BUILTIN[type];
  return b ? new Set(b) : null;
}

const resolveScript = (comp, uri) => (uri.startsWith('pkg:/') ? join(root, uri.slice(5)) : join(dirname(comp.file), uri));

function isTask(comps, comp) {
  for (let t = comp; t; t = comps[t.extends]) if (t.extends === 'Task') return true;
  return false;
}

function checkRenderThread(comp, file, lines, problems) {
  lines.forEach((line, i) => {
    if (line.includes('thread-ok')) return;
    const text = code(line);
    for (const m of text.matchAll(/CreateObject\(\s*"([A-Za-z0-9_]+)"/gi)) {
      if (RENDER_FORBIDDEN.includes(m[1].toLowerCase())) problems.push(`${rel(file)}:${i + 1}: ${m[1]} is MAIN|TASK-only but ${comp.name} runs on the render thread`);
    }
    if (/\.(un)?escape\s*\(/i.test(text)) problems.push(`${rel(file)}:${i + 1}: Escape/Unescape needs a roUrlTransfer, but ${comp.name} runs on the render thread`);
    for (const re of RENDER_BLOCKING) if (re.test(text)) problems.push(`${rel(file)}:${i + 1}: blocking call on the render thread (${comp.name})`);
  });
}

function checkFields(comps, comp, file, lines, problems) {
  // variable name -> node types it was assigned from findNode / CreateObject("roSGNode", ...)
  const kinds = {};
  const note = (name, type) => { (kinds[name] ||= new Set()).add(type); };
  for (const raw of lines) {
    const line = code(raw);
    let m = /^\s*(m\.[A-Za-z0-9_]+|[A-Za-z_][A-Za-z0-9_]*)\s*=\s*m\.top\.findNode\(\s*"([^"]+)"\s*\)/.exec(line);
    if (m) note(m[1], comp.ids[m[2]] || '?');
    m = /^\s*(m\.[A-Za-z0-9_]+|[A-Za-z_][A-Za-z0-9_]*)\s*=\s*CreateObject\(\s*"roSGNode"\s*,\s*"([A-Za-z0-9_]+)"/i.exec(line);
    if (m) note(m[1], m[2]);
  }
  const mine = allowedFields(comps, comp.name);
  lines.forEach((raw, i) => {
    if (raw.includes('thread-ok')) return;
    const m = /^\s*(m\.top|m\.[A-Za-z0-9_]+|[A-Za-z_][A-Za-z0-9_]*)\.([A-Za-z_][A-Za-z0-9_]*)\s*=[^=]/.exec(code(raw));
    if (!m) return;
    const [, target, field] = m;
    let allowed = null;
    let type = comp.name;
    if (target === 'm.top') allowed = mine;
    else if (kinds[target] && kinds[target].size === 1) {
      type = [...kinds[target]][0];
      allowed = allowedFields(comps, type);
    }
    if (!allowed) return;
    if (![...allowed].some((f) => f.toLowerCase() === field.toLowerCase())) {
      problems.push(`${rel(file)}:${i + 1}: sets "${field}" on ${target} (${type}), which does not declare it`);
    }
  });
}

function checkHangPatterns(comp, file, lines, problems) {
  const xmlLines = comp.xml.split(/\r?\n/);
  if (file === join(dirname(comp.file), comp.name + '.brs')) {
    xmlLines.forEach((line, i) => {
      if (line.includes('thread-ok')) return;
      if (/<Timer\b/i.test(line) && /repeat\s*=\s*"true"/i.test(line)) {
        const dm = /duration\s*=\s*"([0-9.]+)"/i.exec(line);
        if (dm && parseFloat(dm[1]) < 0.05) {
          problems.push(`${rel(comp.file)}:${i + 1}: repeating Timer with duration ${dm[1]}s (< 0.05s) can starve the render thread`);
        }
      }
      if (/<Animation\b/i.test(line) && /repeat\s*=\s*"true"/i.test(line) && !/optional\s*=\s*"true"/i.test(line)) {
        problems.push(`${rel(comp.file)}:${i + 1}: repeating Animation without optional="true" can stall the render thread`);
      }
    });
  }

  // Self-assigning field observers can loop infinitely on the render thread.
  const observers = [];
  for (const m of comp.xml.matchAll(/<field\s+([^>]+)>/g)) {
    const attrs = m[1];
    const id = /id="([^"]+)"/.exec(attrs)?.[1];
    const oc = /onChange="([^"]+)"/.exec(attrs)?.[1];
    if (id && oc) observers.push({ target: 'm.top', field: id, fn: oc });
  }
  const text = lines.join('\n');
  for (const m of text.matchAll(/([A-Za-z0-9_.]+)\.observeField\(\s*"([^"]+)"\s*,\s*"([^"]+)"/gi)) {
    observers.push({ target: m[1], field: m[2], fn: m[3] });
  }
  const funcs = {};
  const fnRe = /(?:^|\n)\s*(?:sub|function)\s+([A-Za-z0-9_]+)\s*\([^)]*\)([\s\S]*?)\n\s*end\s+(?:sub|function)/gi;
  for (const m of text.matchAll(fnRe)) funcs[m[1].toLowerCase()] = m[2];
  for (const o of observers) {
    const body = funcs[o.fn.toLowerCase()];
    if (!body) continue;
    const tgt = o.target.replace(/\./g, '\\.');
    const assignRe = new RegExp(`^(?:if\\s+.*\\bthen\\s+)?(?:m\\.top|${tgt})\\.${o.field}\\s*=`, 'i');
    for (const raw of body.split(/\r?\n/)) {
      if (raw.includes('thread-ok')) continue;
      const l = code(raw).trim();
      if (assignRe.test(l)) {
        problems.push(`${rel(file)}: observer "${o.fn}" re-assigns its own observed field "${o.field}"`);
      }
    }
  }

  // Bare startApiGet/startApiRequest calls whose Task is never retained can be GC'd before firing done.
  lines.forEach((raw, i) => {
    if (raw.includes('thread-ok')) return;
    const l = code(raw).trim();
    if (/^startApi(?:Get|Request)\s*\(/i.test(l)) {
      problems.push(`${rel(file)}:${i + 1}: unretained ApiTask call (assign to m.* or return it)`);
    }
  });
}

export function runChecks() {
  const comps = parseComponents();
  const problems = [];
  for (const comp of Object.values(comps)) {
    const task = isTask(comps, comp);
    for (const uri of comp.scripts) {
      const file = resolveScript(comp, uri);
      let text;
      try { text = read(file); } catch { problems.push(`${comp.name}: script ${uri} not found`); continue; }
      const lines = text.split(/\r?\n/);
      if (!task) {
        checkRenderThread(comp, file, lines, problems);
        checkHangPatterns(comp, file, lines, problems);
      }
      if (file === join(dirname(comp.file), comp.name + '.brs')) checkFields(comps, comp, file, lines, problems);
    }
  }
  return [...new Set(problems)];
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const problems = runChecks();
  if (problems.length) {
    console.error(problems.join('\n'));
    console.error(`\n${problems.length} thread/field problem(s).`);
    process.exit(1);
  }
  console.log('thread-check: no MAIN|TASK-only objects on the render thread, no undeclared field sets.');
}
