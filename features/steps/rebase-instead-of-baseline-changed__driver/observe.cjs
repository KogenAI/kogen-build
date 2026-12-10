const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const root = path.resolve(__dirname, '../../..');

function runWitness(mode) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kogen-moved-base-'));
  try {
    const report = path.join(tmp, 'report.json');
    const overlay = path.join(tmp, 'overlay.json');
    fs.writeFileSync(overlay, JSON.stringify({Replace: {
      [path.join(root, 'build/active_move_witness_test.go')]: path.join(__dirname, 'witness_test.go.txt')
    }}));
    const args = ['test', '-overlay', overlay, '-count=1', '-run', '^TestActiveMoveWitness$', './build'];
    const p = spawnSync('go', args, {cwd: root, encoding: 'utf8', timeout: 105000,
      env: {...process.env, KOGEN_ACTIVE_MOVE_MODE: mode, KOGEN_ACTIVE_MOVE_REPORT: report}});
    assert.equal(p.status, 0, `TestActiveMoveWitness did not complete: go ${args.join(' ')}; status ${p.status}; error ${p.error || ''}\n${p.stdout}\n${p.stderr}`);
    assert.ok(fs.existsSync(report), `TestActiveMoveWitness did not run or write its report: go ${args.join(' ')}\n${p.stdout}\n${p.stderr}`);
    return JSON.parse(fs.readFileSync(report, 'utf8'));
  } finally { fs.rmSync(tmp, {recursive: true, force: true}); }
}
function envelope(w) {
  const out = JSON.parse(w.stdout);
  assert.equal(out.exit_code, w.exit, 'CLI JSON and process status must agree');
  assert.equal(out.branch, 'main');
  return out;
}
function builders(w) {
  return w.events.filter(e => e.event === 'provider_attempt' && e.provider?.role === 'build').length;
}
function checkClean(w, expected) {
  const out = envelope(w);
  assert.equal(w.exit, 0, `Build did not land: ${w.stdout}\n${w.stderr}`);
  assert.equal(out.error, null);
  assert.equal(w.parent, w.destination, 'the candidate commit must be based on the moved branch');
  assert.notEqual(w.destination, w.start, 'the branch must actually have advanced');
  assert.equal(w.app, expected.app);
  assert.equal(w.upstream, expected.upstream);
  assert.deepEqual(w.check_log, expected.check_log, 'the configured check must run again against the rebased contents');
  assert.equal(builders(w), 1, 'a moved base must not restart the builder');
  assert.equal(out.checks.length, 1);
  assert.equal(out.checks[0].name, 'tree-witness');
  assert.equal(out.checks[0].status, 0);
}
function checkConflict(w) {
  const out = envelope(w);
  assert.notEqual(w.destination, w.start, 'the branch must actually have advanced');
  assert.notEqual(w.exit, 0, 'conflicting replay must stop');
  assert.equal(w.head, w.destination, 'no candidate commit may land on conflict');
  assert.ok(out.error && typeof out.error.message === 'string', `missing conflict diagnostic: ${w.stdout}`);
  assert.notEqual(out.error.kind, 'baseline_changed');
  assert.match(`${out.error.kind} ${out.error.message}`, /conflict/i, 'stop must explain the conflict');
  assert.equal(builders(w), 1, 'a conflict must not restart the builder');
}
module.exports = {runWitness, checkClean, checkConflict};
