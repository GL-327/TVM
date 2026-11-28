import { execFile } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join, resolve, sep } from 'node:path';
import { promisify } from 'node:util';

const exec = promisify(execFile);
// TVM's own .zip repack comes first: Windows 10's tar.exe can't unpack shinchiro's .7z (no LZMA), and every
// Windows since 1803 unpacks a .zip. The upstream .7z stays as the fallback for Windows 11.
const RELEASES = [
  { api: 'https://api.github.com/repos/GL-327/TVM/releases/tags/mpv', download: 'https://github.com/GL-327/TVM/releases/download/mpv/' },
  { api: 'https://api.github.com/repos/shinchiro/mpv-winbuild-cmake/releases/latest', download: 'https://github.com/shinchiro/mpv-winbuild-cmake/releases/download/' },
] as const;
const LIMIT = 200 * 1024 * 1024;

// Windows' own bsdtar (System32, Windows 10 1803 and later) reads .zip; a GNU tar earlier on PATH, such as Git's, does not.
function windowsTar(env: NodeJS.ProcessEnv): string {
  return join(env['SystemRoot'] ?? env['SYSTEMROOT'] ?? 'C:\\Windows', 'System32', 'tar.exe');
}
export interface MpvAsset { name: string; browser_download_url: string; digest: string; size: number }

export function pickMpvAsset(assets: readonly MpvAsset[], arch: string, download: string = RELEASES[1].download): MpvAsset | undefined {
  return assets.find(asset => {
    const name = asset.name.toLowerCase();
    if (!/^mpv-.+\.(7z|zip)$/.test(name) || /dev|debug|ffmpeg|src|x86_64-v[2-9]|x64-v[2-9]/.test(name)) return false;
    const supported = arch === 'arm64' ? /aarch64|arm64/.test(name) : arch === 'x64' && /x86_64|x64|win64/.test(name) && !/arm|aarch|i686/.test(name);
    return supported && /^sha256:[a-f0-9]{64}$/.test(asset.digest) && asset.size > 0 && asset.size <= LIMIT &&
      asset.browser_download_url.startsWith(download);
  });
}

export function safeMpvEntries(list: string): boolean {
  const entries = list.split(/\r?\n/).filter(Boolean);
  return entries.length > 0 && entries.length <= 4096 && entries.every(entry => {
    const path = entry.replaceAll('\\', '/');
    return path.length <= 1024 && !path.startsWith('/') && !path.includes(':') && !path.includes('\0') && !path.split('/').includes('..');
  });
}

const installs = new Map<string, Promise<boolean>>();
// TVM's x64 mpv imports vulkan-1.dll. A PC without a Vulkan driver has none, and Windows then refuses to start mpv
// ("vulkan-1.dll was not found"), so an install without the loader beside it (or in System32) is set up again.
export function mpvReady(folder: string, env: NodeJS.ProcessEnv, arch: string): boolean {
  if (!existsSync(join(folder, 'mpv.exe'))) return false;
  if (arch !== 'x64') return true;
  return existsSync(join(folder, 'vulkan-1.dll')) || existsSync(join(env['SystemRoot'] ?? env['SYSTEMROOT'] ?? 'C:\\Windows', 'System32', 'vulkan-1.dll'));
}

export function ensureWindowsMpv(options: {
  env?: NodeJS.ProcessEnv; platform?: string; arch?: string; fetchImpl?: typeof fetch;
  extract?: (archive: string, destination: string) => Promise<void>;
} = {}): Promise<boolean> {
  const env = options.env ?? process.env;
  if ((options.platform ?? process.platform) !== 'win32' || env['TVM_SKIP_MPV_INSTALL'] === '1') return Promise.resolve(false);
  if (env['TVM_MPV_PATH']?.trim()) return Promise.resolve(existsSync(env['TVM_MPV_PATH'].trim()));
  const local = env['LOCALAPPDATA'];
  if (!local) return Promise.resolve(false);
  const destination = resolve(local, 'TVM', 'mpv');
  if (mpvReady(destination, env, options.arch ?? process.arch)) return Promise.resolve(true);
  const existing = installs.get(destination);
  if (existing) return existing;
  const task = install().finally(() => installs.delete(destination));
  installs.set(destination, task);
  return task;

  async function install(): Promise<boolean> {
    const fetchImpl = options.fetchImpl ?? fetch;
    let asset: MpvAsset | undefined;
    let reached = false;
    for (const source of RELEASES) {
      try {
        const response = await fetchImpl(source.api, { headers: { 'User-Agent': 'TVM', Accept: 'application/vnd.github+json' }, signal: AbortSignal.timeout(20_000) });
        if (!response.ok) continue;
        reached = true;
        const release = await response.json() as { assets?: MpvAsset[] };
        asset = pickMpvAsset(Array.isArray(release.assets) ? release.assets : [], options.arch ?? process.arch, source.download);
        if (asset) break;
      } catch { /* Try the next source. */ }
    }
    if (!reached) throw new Error('Playback setup could not reach the mpv release.');
    if (!asset) throw new Error('No verified mpv build is available for this computer.');
    const parent = resolve(local!, 'TVM');
    await mkdir(parent, { recursive: true });
    const stage = await mkdtemp(join(parent, 'mpv-stage-'));
    try {
      const download = await fetchImpl(asset.browser_download_url, { signal: AbortSignal.timeout(120_000) });
      if (!download.ok || !download.body) throw new Error('Playback setup download failed.');
      let length = 0;
      const chunks: Uint8Array[] = [];
      for await (const chunk of download.body) {
        length += chunk.byteLength;
        if (length > asset.size || length > LIMIT) throw new Error('Playback setup download exceeded its size limit.');
        chunks.push(chunk);
      }
      const bytes = Buffer.concat(chunks);
      if (length !== asset.size || `sha256:${createHash('sha256').update(bytes).digest('hex')}` !== asset.digest) throw new Error('Playback setup checksum failed.');
      const archive = join(stage, asset.name.replaceAll(/[^A-Za-z0-9._-]/g, '_'));
      await writeFile(archive, bytes);
      const extracted = join(stage, 'verified');
      await mkdir(extracted);
      if (options.extract) await options.extract(archive, extracted);
      else {
        const { stdout } = await exec(windowsTar(env), ['-tf', archive], { windowsHide: true, maxBuffer: 4 * 1024 * 1024, timeout: 30_000 });
        const { stdout: details } = await exec(windowsTar(env), ['-tvf', archive], { windowsHide: true, maxBuffer: 4 * 1024 * 1024, timeout: 30_000 });
        if (!safeMpvEntries(stdout) || details.split(/\r?\n/).some(line => /^[lh]/.test(line))) throw new Error('Unsafe playback setup archive.');
        await exec(windowsTar(env), ['-xf', archive, '-C', extracted, '--no-same-owner', '--no-same-permissions'], { windowsHide: true, timeout: 120_000 });
      }
      // Keep the existing installation until the replacement has a Windows executable.
      const executable = await readFile(join(extracted, 'mpv.exe'));
      if (executable[0] !== 0x4d || executable[1] !== 0x5a) throw new Error('Playback setup has no Windows player.');
      const backup = `${destination}.previous-${randomUUID()}`;
      const hadPrevious = existsSync(destination);
      if (hadPrevious) await rename(destination, backup);
      try { await rename(extracted, destination); }
      catch (error) { if (hadPrevious) await rename(backup, destination); throw error; }
      if (hadPrevious && backup.startsWith(parent + sep)) await rm(backup, { recursive: true, force: true });
      return true;
    } finally {
      if (stage.startsWith(parent + sep)) await rm(stage, { recursive: true, force: true });
    }
  }
}
