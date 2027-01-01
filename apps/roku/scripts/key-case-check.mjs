// A Roku stores `body.versionId = x` and `{ versionId: x }` under "versionid", and ParseJson only finds the exact
// spelling. Data that goes through JSON (requests, the registry, cache files) must therefore use quoted keys:
// body["versionId"] = x and { "versionId": x }. The simulator and brs 0.45 ignore case, so only this check and
// keyCase.test.mjs notice. Run: node apps/roku/scripts/key-case-check.mjs
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
// Everything in these files is data that is saved or sent. In the screens, only the lines that build a request are.
export const DATA_FILES = ['accountsCore', 'contentCore', 'extrasCore', 'localCore', 'media', 'reviewsCore', 'guideCore', 'syncCore', 'playbackCore', 'hub', 'hubCore'].map((n) => `source/${n}.brs`);
export const SCREEN_FILES = ['TVMScene', 'TVMExtras', 'TVMFeatures', 'PlayerScreen', 'PlayerExtras', 'PlayerQuality', 'HubScreen', 'HubAgent'].map((n) => `components/${n}.brs`);
const REQUEST_LINE = /\bbody\b\s*=\s*\{|FormatJson\(\{|saveRokuPreference\(\{|^\s*watch = \{/;
const CAMEL = /^[a-z][a-z0-9]*[A-Z]\w*$/;

export function unquotedKeys(source) {
  const found = [];
  const stack = [];
  let line = 1;
  let prev = '\n';
  for (let i = 0; i < source.length;) {
    const c = source[i];
    if (c === '\n') line += 1;
    if (c === '"') { i = source.indexOf('"', i + 1) + 1; prev = '"'; continue; }
    if (c === "'") { const end = source.indexOf('\n', i); i = end < 0 ? source.length : end; continue; }
    if ('{[('.includes(c)) stack.push(c);
    else if ('}])'.includes(c)) stack.pop();
    const word = /^[A-Za-z_]\w*/.exec(source.slice(i, i + 80))?.[0];
    if (word) {
      const after = source.slice(i + word.length, i + word.length + 8);
      if (stack.at(-1) === '{' && '{,\n'.includes(prev) && CAMEL.test(word) && /^\s*:/.test(after)) found.push({ line, key: word });
      i += word.length; prev = 'w'; continue;
    }
    if (!/[ \t\r]/.test(c)) prev = c;
    i += 1;
  }
  source.split('\n').forEach((text, n) => {
    const bare = text.replace(/"[^"]*"/g, '""').replace(/'.*$/, '');
    const m = /^(?:.*\bthen\s+|.*\s:\s+|\s*)((?!m\b)[A-Za-z_]\w*(?:\.\w+|\[[^\]]*\])*)\.([a-z][a-z0-9]*[A-Z]\w*) = /.exec(bare);
    if (m && !/\b(if|while)\b(?!.*\bthen\b)/.test(bare)) found.push({ line: n + 1, key: `${m[1]}.${m[2]}` });
  });
  return found;
}

export function keyCaseProblems() {
  const problems = [];
  const read = (file) => readFileSync(join(root, file), 'utf8').replaceAll('\r', '');
  for (const file of DATA_FILES) for (const p of unquotedKeys(read(file))) problems.push(`${file}:${p.line} quote the key "${p.key}": a Roku stores it in lower case and it is lost`);
  for (const file of SCREEN_FILES) {
    const text = read(file);
    const lines = text.split('\n');
    for (const p of unquotedKeys(text)) {
      if (p.key.includes('.') ? p.key.startsWith('body.') : REQUEST_LINE.test(lines[p.line - 1])) problems.push(`${file}:${p.line} quote the key "${p.key}": a Roku sends it in lower case and it is ignored`);
    }
  }
  return problems;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const problems = keyCaseProblems();
  problems.forEach((p) => console.error(p));
  console.log(problems.length ? `${problems.length} keys would be lost on a Roku.` : 'Key case ok.');
  process.exitCode = problems.length ? 1 : 0;
}
