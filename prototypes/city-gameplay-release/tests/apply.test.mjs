import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';

const tool = fileURLToPath(new URL('../tools/apply.mjs', import.meta.url));
const sha = bytes => createHash('sha256').update(bytes).digest('hex');

test('stage a verified code overlay without touching the live source or overwriting a prior stage', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'city-stage-test-'));
  t.after(() => fs.rmSync(dir, {recursive:true, force:true}));
  const live = path.join(dir, 'live'), bundle = path.join(dir, 'bundle'), output = path.join(dir, 'out');
  const source = path.join(live, 'public/game.js');
  fs.mkdirSync(path.dirname(source), {recursive:true});
  fs.mkdirSync(bundle);
  const before = 'const score = 1;\n', after = 'const score = 2;\n';
  const name = 'prototypes/city-interactions-release-20261110/public/game.js';
  const patch = 'diff --git a/'+name+' b/'+name+'\n--- a/'+name+'\n+++ b/'+name+'\n@@ -1 +1 @@\n-'+before+'+'+after;
  const files = [{path:'public/game.js', beforeSha256:sha(before), afterSha256:sha(after)}];
  const stable = {release:'prior', records:[{file:'public/game.js', sha256:sha('older'), kind:'public-city-play'}]};
  fs.writeFileSync(source, before);
  fs.writeFileSync(path.join(live, 'stable-manifest.json'), JSON.stringify(stable));
  fs.writeFileSync(path.join(bundle, 'manifest.json'), JSON.stringify({release:'game.2', patchSha256:sha(patch), files}));
  fs.writeFileSync(path.join(bundle, 'gameplay.patch'), patch);
  function run(...args) {
    return spawnSync(process.execPath, [tool, '--live', live, '--bundle', bundle, ...args], {encoding:'utf8'});
  }
  assert.equal(run('--check').status, 0);
  const result = run('--stage', output);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(fs.readFileSync(path.join(output, 'public/game.js'), 'utf8'), after);
  const updated = JSON.parse(fs.readFileSync(path.join(output, 'stable-manifest.json')));
  assert.equal(updated.gameplayRelease.release, 'game.2');
  assert.equal(updated.records[0].sha256, sha(after));
  assert.equal(updated.release, stable.release);
  assert.equal(fs.readFileSync(source, 'utf8'), before);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(live, 'stable-manifest.json'))), stable);
  assert.notEqual(run('--stage', output).status, 0);
  assert.equal(fs.readFileSync(path.join(output, 'public/game.js'), 'utf8'), after);
  assert.notEqual(run('--stage', path.join(live, 'out')).status, 0);
  fs.writeFileSync(source, '// concurrent repair\n' + before);
  assert.match(run('--check').stderr, /Live source differs/);
  fs.writeFileSync(path.join(bundle, 'gameplay.patch'), patch + '\n');
  assert.match(run('--check').stderr, /Patch digest mismatch/);
});
