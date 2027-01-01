// Drives a real Roku in developer mode from this PC, so a build can be tested as a viewer would use it.
//   node apps/roku/scripts/device.mjs install [zip]       sideload (default apps/roku/tvm-roku.zip)
//   node apps/roku/scripts/device.mjs keys Down Down Select   remote presses, 700 ms apart (ECP, no password)
//   node apps/roku/scripts/device.mjs text "FF5"           types into the on-screen keyboard
//   node apps/roku/scripts/device.mjs shot out.png        screenshot of the TV
//   node apps/roku/scripts/device.mjs log 30 [file]        debug console for N seconds (crashes, warnings)
//   node apps/roku/scripts/device.mjs launch | home | info
// Needs TVM_ROKU_HOST (the Roku's IP). install and shot also need the developer password the owner set on the Roku:
// it is read from TVM_ROKU_PASSWORD, or asked for without showing it. It is never printed or written anywhere.
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { Socket } from 'node:net';
import { createInterface } from 'node:readline';
import { resolve } from 'node:path';

const host = process.env.TVM_ROKU_HOST;
if (!host || !/^[0-9.]+$/.test(host)) {
  console.error('Set TVM_ROKU_HOST to the Roku\'s IP address, for example 192.168.1.30.');
  process.exit(2);
}
const ecp = `http://${host}:8060`;
const [command, ...args] = process.argv.slice(2);
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

async function askPassword() {
  if (process.env.TVM_ROKU_PASSWORD || !process.stdin.isTTY) return;
  const label = 'Roku developer password (hidden as you type): ';
  const prompt = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
  // Readline redraws the line on every key: let the label through and nothing that was typed.
  prompt._writeToOutput = (text) => { if (text.startsWith(label)) process.stdout.write(label); };
  process.env.TVM_ROKU_PASSWORD = await new Promise((done) => prompt.question(label, done));
  prompt.close();
  process.stdout.write('\n');
}

function password() {
  const value = process.env.TVM_ROKU_PASSWORD;
  if (!value) {
    console.error('Set TVM_ROKU_PASSWORD to the Roku developer password first (only install and shot need it).');
    process.exit(2);
  }
  return value;
}

// curl does the HTTP digest sign-in the Roku's developer page uses. The password goes in through a config on stdin,
// so it never appears in the process list.
function devCurl(path, form = [], output) {
  const config = `user = "rokudev:${password().replaceAll('\\', '\\\\').replaceAll('"', '\\"')}"\n`;
  const argv = ['--silent', '--show-error', '--digest', '--config', '-', ...form.flatMap((f) => ['-F', f])];
  if (output) argv.push('--fail', '--output', output);
  argv.push(`http://${host}${path}`);
  return execFileSync('curl.exe', argv, { input: config, encoding: output ? undefined : 'utf8', maxBuffer: 32 * 1024 * 1024, stdio: ['pipe', 'pipe', 'pipe'] });
}

async function press(key) {
  const response = await fetch(`${ecp}/keypress/${encodeURIComponent(key)}`, { method: 'POST' });
  if (!response.ok) throw new Error(`Key ${key} refused (${response.status}). Check Settings > System > Advanced system settings > Control by mobile apps.`);
}

if (command === 'install' || command === 'shot') await askPassword();

if (command === 'install') {
  const zip = resolve(args[0] ?? 'apps/roku/tvm-roku.zip');
  const page = devCurl('/plugin_install', ['mysubmit=Install', `archive=@${zip}`]);
  const message = /<font color="red">([^<]+)</i.exec(page)?.[1] ?? /Install (Success|Failure)[^<]*/i.exec(page)?.[0] ?? 'Installed.';
  console.log(message.trim());
} else if (command === 'keys') {
  for (const key of args) { await press(key); await sleep(700); }
} else if (command === 'text') {
  for (const ch of args.join(' ')) { await press(`Lit_${encodeURIComponent(ch)}`); await sleep(150); }
} else if (command === 'shot') {
  const out = resolve(args[0] ?? 'roku-shot.png');
  devCurl('/plugin_inspect', ['mysubmit=Screenshot', 'archive=']);
  // The TV takes a moment to write the picture, and saves it as .jpg or .png depending on the firmware.
  let saved = false;
  for (let attempt = 0; attempt < 6 && !saved; attempt += 1) {
    if (attempt > 0) await sleep(1000);
    for (const ext of ['jpg', 'png']) {
      try { devCurl(`/pkgs/dev.${ext}?t=${Date.now()}`, [], out); saved = true; break; } catch { /* not there yet */ }
    }
  }
  console.log(saved ? out : 'The TV did not return a screenshot.');
  if (!saved) process.exitCode = 1;
} else if (command === 'log') {
  const seconds = Number(args[0] ?? 30);
  const chunks = [];
  const socket = new Socket();
  socket.on('data', (data) => chunks.push(data));
  socket.on('error', (error) => { console.error(error.message); process.exit(1); });
  socket.connect(8085, host);
  await sleep(seconds * 1000);
  socket.destroy();
  const text = Buffer.concat(chunks).toString('utf8');
  if (args[1]) writeFileSync(args[1], text);
  const problems = text.split(/\r?\n/).filter((line) => /runtime error|BRIGHTSCRIPT: ERROR|Backtrace|CRASH|Warning occurred/i.test(line));
  console.log(problems.length ? problems.join('\n') : `No errors in ${seconds} s.`);
} else if (command === 'launch') {
  const response = await fetch(`${ecp}/launch/dev`, { method: 'POST' });
  console.log(response.ok ? 'Launched TVM.' : `Launch refused (${response.status}).`);
} else if (command === 'home') {
  await press('Home');
} else if (command === 'info') {
  const xml = await (await fetch(`${ecp}/query/device-info`)).text();
  const app = await (await fetch(`${ecp}/query/active-app`)).text();
  const pick = (tag) => new RegExp(`<${tag}>([^<]*)`).exec(xml)?.[1];
  console.log(`${pick('model-name')}, Roku OS ${pick('software-version')}, UI ${pick('ui-resolution')}; open: ${/<app[^>]*>([^<]*)/.exec(app)?.[1] ?? 'Home'}`);
} else {
  console.error('Commands: install [zip] | keys <Key...> | text <words> | shot [out.png] | log [seconds] [file] | launch | home | info');
  process.exit(2);
}
