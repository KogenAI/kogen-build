'use strict';
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {spawnSync} = require('node:child_process');
const O = require('../verify-preserved-archives-before-resuming__observer.js');
const ROOT = path.resolve(__dirname, '../../..');
const ITEM = 'bb13338f-045e-4853-8cc4-90ec80dc8b4f';
const SHA = 'ee87cf09b602ba3eec64112ecf8e85bbf1d539864308a2ab542ac467a9202cb4';
const hash = b => crypto.createHash('sha256').update(b).digest('hex');
const env = {...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1'};
let binary;
let binaryDir;
function build() {
  if (binary) return binary;
  binaryDir = fs.mkdtempSync(path.join(os.tmpdir(), 'archive-resume-bin-'));
  binary = path.join(binaryDir, 'kogen-build');
  const r = spawnSync('go', ['build', '-o', binary, './cmd/kogen-build'], {cwd: ROOT, encoding: 'utf8', timeout: 100000});
  assert.equal(r.status, 0, `go build ./cmd/kogen-build: ${r.stdout}${r.stderr}`);
  return binary;
}
function git(dir, ...args) {
  const r = spawnSync('git', ['-C', dir, '-c', 'user.name=fixture', '-c', 'user.email=fixture@example.invalid', ...args], {env, encoding: 'utf8', timeout: 10000});
  assert.equal(r.status, 0, `git ${args.join(' ')}: ${r.stdout}${r.stderr}`);
  return r.stdout.trim();
}
function execute(args) {
  const r = spawnSync(build(), args, {env, encoding: 'utf8', timeout: 15000});
  assert.ifError(r.error);
  return {status: r.status, stdout: r.stdout, stderr: r.stderr};
}
function tree(dir) {
  if (!fs.existsSync(dir)) return {};
  const out = {};
  function walk(p) {
    for (const entry of fs.readdirSync(p, {withFileTypes: true})) {
      const full = path.join(p, entry.name);
      if (entry.isDirectory()) walk(full);
      else out[path.relative(dir, full)] = fs.readFileSync(full).toString('base64');
    }
  }
  walk(dir);
  return out;
}
function snapshot(f) {
  return {
    archive: tree(f.archive), records: Object.fromEntries(Object.entries(tree(f.records)).map(([k, v]) => [k, Buffer.from(v, 'base64').toString('utf8')])),
    sources: Object.fromEntries([f.evidence, ...f.ev.prior.builds.map(b => b.path)].map(p => [p, fs.existsSync(p) ? fs.readFileSync(p).toString('base64') : null])),
  };
}
function reconstruct(f, extra = []) {
  return execute(['reconstruct', '--project', f.checkout, '--evidence', f.evidence, '--archive', f.archive, ...extra]);
}
function readback(f) {
  return execute(['reconstruction', '--project', f.checkout, '--item', ITEM]);
}
function fixture(phase) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'archive-adoption-'));
  const f = {dir, checkout: path.join(dir, 'checkout'), evidence: path.join(dir, 'evidence.json'), archive: path.join(dir, 'archive')};
  fs.mkdirSync(f.checkout);
  git(f.checkout, 'init', '-q');
  git(f.checkout, 'commit', '-q', '--allow-empty', '-m', 'baseline');
  const head = git(f.checkout, 'rev-parse', 'HEAD');
  const builds = ['b97d96270b9f4801aa09a7ba00e64f84', 'c3b576c985bb4299b1b443666eed172a'].map((id, i) => {
    const p = path.join(dir, id + '.json');
    const bytes = Buffer.from(JSON.stringify({receipt: i + 1}) + '\n');
    fs.writeFileSync(p, bytes);
    return {id, path: p, copy_sha256: hash(bytes), receipt_sha256: 'a'.repeat(63) + i, candidate_tree: 'b'.repeat(39) + i};
  });
  f.ev = {
    queue_item: {id: ITEM, version: 18}, obligation: 'Problem20', owner: 'fleet',
    request: {document: 'queue-request-' + ITEM, revision: 3, sha256: SHA},
    current_request: {revision: 3, sha256: SHA}, baseline: {head},
    prior: {attempts: ['577e7c601aab41a39eb0820fc5fee5fb'], builds, spend: {units: 42}},
    effects: {publication: 'none', external: 'none'}, owners: [], custody: {generation: 'gen-1', revoked: true}, claims: {},
  };
  fs.writeFileSync(f.evidence, JSON.stringify(f.ev) + '\n');
  f.records = path.join(f.checkout, '.kogen/local/reconstructions');
  f.expected = {archive: f.archive, revision: 3, sha256: SHA, head};
  const preserved = reconstruct(f, ['--stop-after', phase]);
  assert.equal(preserved.status, 1, `fixture preservation: ${preserved.stdout}${preserved.stderr}`);
  const r = JSON.parse(preserved.stdout).reconstruction;
  assert.equal(r.state, 'interrupted', 'fixture must stop at the preserved phase');
  assert.deepEqual([r.attempts, r.wakes], [[], []], 'setup must not create an attempt or wake');
  const manifest = JSON.parse(fs.readFileSync(path.join(f.archive, 'manifest.json')));
  assert.equal(manifest.evidence_sha256, hash(fs.readFileSync(f.evidence)), 'fixture manifest must match expected evidence');
  assert.deepEqual(fs.readFileSync(path.join(f.archive, 'evidence.json')), fs.readFileSync(f.evidence));
  f.targets = {'evidence': 'evidence.json'};
  builds.forEach((b, i) => {
    const item = manifest.files.find(e => e.source === b.path);
    assert.ok(item, 'fixture manifest must list retained receipt ' + b.id);
    assert.deepEqual(fs.readFileSync(path.join(f.archive, item.name)), fs.readFileSync(b.path));
    f.targets[i === 0 ? 'first retained receipt' : 'last retained receipt'] = item.name;
  });
  f.phase = phase;
  const initial = snapshot(f);
  assert.equal(Object.keys(initial.records).length, 1, 'fixture has one durable record');
  const rec = JSON.parse(Object.values(initial.records)[0]);
  assert.equal(rec.phase, phase, 'fixture records requested phase');
  assert.deepEqual(rec.report, r, 'record matches interruption report');
  f.targets.manifest = 'manifest.json';
  return f;
}
function resumeCase(phase, target, change) {
  const f = fixture(phase);
  try {
    if (target) {
      assert.ok(f.targets[target], 'unknown archived file ' + target);
      const p = path.join(f.archive, f.targets[target]);
      if (change === 'remove') fs.rmSync(p);
      else if (change === 'append a newline') fs.appendFileSync(p, '\n');
      else if (change === 'alter and rehash manifest') {
        fs.appendFileSync(p, '\n');
        const mp = path.join(f.archive, 'manifest.json');
        const m = JSON.parse(fs.readFileSync(mp));
        m.files.find(item => item.name === f.targets[target]).sha256 = hash(fs.readFileSync(p));
        if (target === 'evidence') m.evidence_sha256 = hash(fs.readFileSync(p));
        fs.writeFileSync(mp, JSON.stringify(m) + '\n');
      } else throw new Error('unknown change ' + change);
    }
    const before = snapshot(f);
    const ignored = f.archive + '-not-used';
    const run = execute(['reconstruct', '--project', f.checkout, '--evidence', f.evidence, '--archive', ignored, ...(phase === 'fenced' ? ['--stop-after', 'preserved'] : [])]);
    const back = readback(f);
    assert.equal(fs.existsSync(ignored), false, 'resume must not create another archive');
    return {phase, target, change, run, back, before, after: snapshot(f), expected: f.expected};
  } finally { fs.rmSync(f.dir, {recursive: true, force: true}); }
}
function cleanup() {
  if (binaryDir) fs.rmSync(binaryDir, {recursive: true, force: true});
  binary = undefined;
}
module.exports = {build, resumeCase, cleanup};
if (require.main === module) {
  try {
    const held = ['preserved', 'fenced'].map(p => resumeCase(p, 'manifest', 'remove'));
    const created = ['preserved', 'fenced'].map(p => resumeCase(p));
    held.forEach(O.held);
    created.forEach(O.created);
    if (process.argv[2] === 'good') console.log('resume observers accepted real CLI fixtures');
    else if (process.argv[2] === 'bad') {
      const cases = [
        () => { const r = structuredClone(held[0]); r.after.records = {}; O.held(r); },
        () => { const r = structuredClone(held[1]); r.after.archive = {}; O.held(r); },
        () => { const r = structuredClone(held[0]); const v = JSON.parse(r.back.stdout); v.reconstruction.attempts = [{}]; r.back.stdout = JSON.stringify(v); O.held(r); },
        () => { const r = structuredClone(created[1]); r.after.records = {}; O.created(r); },
        () => { const r = structuredClone(created[1]); const v = JSON.parse(r.run.stdout); v.reconstruction.generation.new += '-different'; r.run.stdout = JSON.stringify(v); O.created(r); },
        () => { const r = structuredClone(created[0]); r.after.sources = {}; O.created(r); },
        () => { const r = structuredClone(created[0]); const v = JSON.parse(r.run.stdout); v.reconstruction.wakes = []; r.run.stdout = JSON.stringify(v); O.created(r); },
      ];
      let rejected = 0;
      for (const test of cases) {
        try { test(); } catch (e) { if (e instanceof assert.AssertionError) rejected++; else throw e; }
      }
      assert.equal(rejected, cases.length, 'all deeper observer controls must reject');
      console.log('resume observers rejected all bad controls');
      process.exitCode = 1;
    } else throw new Error('expected good or bad');
  } finally { cleanup(); }
}
