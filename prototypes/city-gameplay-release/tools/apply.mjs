#!/usr/bin/env node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const { values } = parseArgs({ options: {
  live: { type: 'string' }, bundle: { type: 'string' }, stage: { type: 'string' },
  check: { type: 'boolean' }, help: { type: 'boolean' }
} });
const usage = 'node apply.mjs --live <city-service-directory> [--bundle <bundle-directory>] [--check | --stage <new-output-directory>]';
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const validHash = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const codePath = /^(public|runtime)\/(?:[A-Za-z0-9_-][A-Za-z0-9_.-]*\/)*[A-Za-z0-9_-][A-Za-z0-9_.-]*\.(?:m?js|html|css)$/;
function requireValue(assertion, message) { if (!assertion) throw Error(message); }
function regularFile(root, name) {
  const target = path.join(root, name);
  requireValue(fs.realpathSync(target) === target && fs.statSync(target).isFile(), 'Expected a regular file: ' + name);
  return fs.readFileSync(target);
}
function within(root, entry) {
  const rel = path.relative(root, entry);
  return !path.isAbsolute(rel) && rel !== '..' && !rel.startsWith('..' + path.sep);
}

function stage() {
  requireValue(values.live && !(values.check && values.stage), usage);
  const live = fs.realpathSync(values.live);
  const bundle = fs.realpathSync(values.bundle || path.dirname(fileURLToPath(import.meta.url)));
  const manifest = JSON.parse(regularFile(bundle, 'manifest.json'));
  const patch = regularFile(bundle, 'gameplay.patch');
  requireValue(typeof manifest.release === 'string' && /^[A-Za-z0-9._-]{1,100}$/.test(manifest.release), 'Invalid release ID');
  requireValue(validHash(manifest.patchSha256) && hash(patch) === manifest.patchSha256, 'Patch digest mismatch');
  requireValue(Array.isArray(manifest.files) && manifest.files.length > 0, 'Missing file inventory');
  const files = new Map();
  for (const file of manifest.files) {
    requireValue(codePath.test(file.path) && validHash(file.beforeSha256) && validHash(file.afterSha256) &&
      !files.has(file.path), 'Invalid or duplicate file entry: ' + file.path);
    files.set(file.path, file);
  }
  const stable = JSON.parse(regularFile(live, 'stable-manifest.json'));
  requireValue(typeof stable.release === 'string' && Array.isArray(stable.records), 'Invalid live stable manifest');
  if (manifest.sourceRelease !== undefined) requireValue(stable.release === manifest.sourceRelease, 'Unexpected source release');
  const records = new Map(stable.records.map(r => [r.file, r]));
  requireValue(records.size === stable.records.length, 'Duplicate entries in stable manifest');
  const scratch = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'city-gameplay-'));
  let output;
  try {
    const git = args => execFileSync('git', ['apply', '-p3', ...args, '-'], {
      cwd: scratch, input: patch, encoding: 'utf8',
      env: { PATH: process.env.PATH, GIT_CEILING_DIRECTORIES: path.dirname(scratch), GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: os.devNull }
    });
    const stats = git(['--numstat', '-z']).split('\0').filter(Boolean);
    const changed = new Set(stats.map(row => row.split('\t')[2]));
    requireValue(stats.length === files.size && changed.size === files.size && [...changed].every(name => files.has(name)),
      'Patch file list differs from manifest');
    for (const [name, file] of files) {
      const bytes = regularFile(live, name);
      requireValue(hash(bytes) === file.beforeSha256, 'Live source differs: ' + name);
      const record = records.get(name);
      // The later employee-owner repair can have newer source than the
      // November inventory. Actual file bytes above are the precondition.
      requireValue(record && validHash(record.sha256), 'Missing live manifest entry: ' + name);
      const destination = path.join(scratch, name);
      fs.mkdirSync(path.dirname(destination), { recursive: true });
      fs.writeFileSync(destination, bytes);
    }
    git(['--check']);
    git([]);
    for (const [name, file] of files) {
      requireValue(hash(regularFile(scratch, name)) === file.afterSha256, 'Unexpected patched digest: ' + name);
      if (/\.m?js$/.test(name)) execFileSync(process.execPath, ['--check', path.join(scratch, name)]);
      records.get(name).sha256 = file.afterSha256;
    }
    // The live backend release and entrypoint are independent of this partial
    // overlay. Preserve their identifiers and add a separate gameplay receipt.
    stable.gameplayRelease = { release: manifest.release, patchSha256: manifest.patchSha256 };
    if (values.stage) {
      const requested = path.resolve(values.stage);
      const target = path.join(fs.realpathSync(path.dirname(requested)), path.basename(requested));
      requireValue(!within(live, target) && !within(bundle, target), 'Stage outside the live service and bundle');
      fs.mkdirSync(target, { mode: 0o700 }); // Exclusive even when a prior stage is empty.
      output = target;
      for (const name of files.keys()) {
        const destination = path.join(target, name);
        fs.mkdirSync(path.dirname(destination), { recursive: true, mode: 0o700 });
        fs.copyFileSync(path.join(scratch, name), destination, fs.constants.COPYFILE_EXCL);
      }
      fs.writeFileSync(path.join(target, 'stable-manifest.json'), JSON.stringify(stable, null, 2) + '\n', { flag: 'wx' });
    }
    console.log(JSON.stringify({ status: output ? 'staged' : 'verified', release: manifest.release, files: files.size,
      liveBackendRelease: stable.release, ...(output ? { stage: output } : {}) }));
  } catch (error) {
    if (output) fs.rmSync(output, { recursive: true, force: true });
    throw error;
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
  }
}
try { if (values.help) console.log(usage); else stage(); }
catch (error) { console.error(error.message); process.exitCode = 1; }
