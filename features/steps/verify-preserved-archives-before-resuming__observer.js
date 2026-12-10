'use strict';
const assert = require('node:assert/strict');
function envelope(run, status, state) {
  assert.equal(run.status, status, `CLI exit: ${run.stdout}\n${run.stderr}`);
  const out = JSON.parse(run.stdout);
  assert.equal(out.exit_code, status, 'JSON exit_code');
  assert.equal(out.reconstruction.state, state, 'reconstruction state');
  return out;
}
function unchanged(r) {
  assert.deepEqual(r.after.archive, r.before.archive, 'resume never repairs or rewrites archive bytes');
  assert.deepEqual(r.after.sources, r.before.sources, 'source evidence and receipts stay byte identical');
}
function held(r) {
  const out = envelope(r.run, 1, 'held');
  assert.ok(out.error && out.error.message, 'hold reports structured error');
  const report = out.reconstruction;
  assert.ok(report.reason && report.owner && report.next_action, 'hold names reason, owner and next action');
  assert.deepEqual(report.attempts, [], 'no attempt on hold');
  assert.deepEqual(report.wakes, [], 'no wake on hold');
  const back = envelope(r.back, 1, 'interrupted').reconstruction;
  assert.deepEqual(back.attempts, [], 'durable readback has no attempt');
  assert.deepEqual(back.wakes, [], 'durable readback has no wake');
  assert.deepEqual(r.after.records, r.before.records, 'hold must not advance or rewrite durable record');
  unchanged(r);
}
function created(r) {
  const out = envelope(r.run, 0, 'created');
  assert.equal(out.error, null, 'intact resume has no error');
  const report = out.reconstruction;
  assert.equal(report.archive, r.expected.archive, 'reuse recorded archive');
  assert.equal(report.attempts.length, 1, 'one fresh attempt');
  assert.equal(report.wakes.length, 1, 'one wake');
  const a = report.attempts[0];
  assert.ok(a.id && a.generation && report.wakes[0].id, 'fresh identities');
  assert.equal(report.wakes[0].attempt, a.id, 'wake binds attempt');
  assert.equal(a.request_revision, r.expected.revision, 'original request revision');
  assert.equal(a.request_sha256, r.expected.sha256, 'original request hash');
  assert.equal(a.baseline_head, r.expected.head, 'original baseline');
  assert.equal(report.generation.new, a.generation, 'attempt uses fenced generation');
  assert.notEqual(report.generation.new, report.generation.old, 'fresh generation');
  if (r.phase === 'fenced') {
    const prior = JSON.parse(Object.values(r.before.records)[0]);
    assert.deepEqual(report.generation, prior.report.generation, 'do not restart fencing or replace recorded generation');
  }
  assert.deepEqual(envelope(r.back, 0, 'created').reconstruction, report, 'durable readback equals created report');
  assert.deepEqual(Object.keys(r.after.records), Object.keys(r.before.records), 'same durable reconstruction identity');
  assert.equal(Object.keys(r.after.records).length, 1, 'one durable record');
  const record = JSON.parse(Object.values(r.after.records)[0]);
  assert.equal(record.phase, 'created', 'phase advances to created');
  assert.deepEqual(record.report, report, 'durable report');
  unchanged(r);
}
module.exports = {held, created};
