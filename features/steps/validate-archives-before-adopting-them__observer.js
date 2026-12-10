'use strict';
const assert = require('node:assert/strict');

function envelope(run, status, state) {
  assert.equal(run.status, status, `process exit: ${run.stdout}\n${run.stderr}`);
  const out = JSON.parse(run.stdout);
  assert.equal(out.exit_code, status, 'envelope exit_code');
  assert.equal(out.reconstruction.state, state, 'reconstruction state');
  return out;
}
function held(run, readback, before, after) {
  const out = envelope(run, 1, 'held');
  assert.ok(out.error && out.error.message, 'a hold must report a structured error');
  const r = out.reconstruction;
  assert.ok(r.reason && r.owner && r.next_action, 'hold must name reason, owner and next action');
  assert.deepEqual(r.attempts, [], 'hold must create no attempt');
  assert.deepEqual(r.wakes, [], 'hold must create no wake');
  assert.equal(r.generation, undefined, 'hold must not advance fencing');
  const back = envelope(readback, 1, 'absent').reconstruction;
  assert.deepEqual(back.attempts, [], 'readback must show no attempt');
  assert.deepEqual(back.wakes, [], 'readback must show no wake');
  assert.deepEqual(after.records, {}, 'hold must not publish a reconstruction record');
  unchanged(before, after);
}
function unchanged(before, after) {
  assert.deepEqual(after.archive, before.archive, 'candidate archive must not be repaired or rewritten');
  assert.deepEqual(after.sources, before.sources, 'expected evidence and retained receipts must not change');
}
function created(run, readback, before, after, expected) {
  const out = envelope(run, 0, 'created');
  assert.equal(out.error, null, 'created reconstruction has no error');
  const r = out.reconstruction;
  assert.equal(r.archive, expected.archive, 'adopt the supplied archive');
  assert.equal(r.attempts.length, 1, 'create exactly one attempt');
  assert.equal(r.wakes.length, 1, 'create exactly one wake');
  const a = r.attempts[0];
  assert.ok(a.id && a.generation && r.wakes[0].id, 'fresh identities must be present');
  assert.equal(r.wakes[0].attempt, a.id, 'wake is bound to the new attempt');
  assert.equal(a.request_revision, expected.revision, 'original request revision');
  assert.equal(a.request_sha256, expected.sha256, 'original request digest');
  assert.equal(a.baseline_head, expected.head, 'original baseline');
  assert.equal(r.generation.new, a.generation, 'new generation is used');
  assert.notEqual(r.generation.new, r.generation.old, 'generation must advance');
  assert.deepEqual(envelope(readback, 0, 'created').reconstruction, r, 'durable readback equals result');
  assert.equal(Object.keys(after.records).length, 1, 'one durable reconstruction record');
  const record = JSON.parse(Object.values(after.records)[0]);
  assert.equal(record.phase, 'created', 'durable phase advances to created');
  assert.deepEqual(record.report, r, 'record contains the created report');
  unchanged(before, after);
}
module.exports = {held, created, unchanged};

// These controls exercise the final observer bytes, including assertions beyond the
// first missing-feature failure. They are observer inputs, not product evidence.
if (require.main === module) {
  const run = (status, r, error = null) => ({status, stdout: JSON.stringify({exit_code: status, reconstruction: r, error}), stderr: ''});
  const empty = {state: 'absent', attempts: [], wakes: []};
  const h = {state: 'held', reason: 'archive differs', owner: 'fleet', next_action: 'restore archive', attempts: [], wakes: []};
  const expected = {archive: '/archive', revision: 3, sha256: 'request', head: 'head'};
  const c = {state: 'created', archive: '/archive', generation: {old: 'old', new: 'new'}, attempts: [{id: 'attempt', generation: 'new', request_revision: 3, request_sha256: 'request', baseline_head: 'head'}], wakes: [{id: 'wake', attempt: 'attempt'}]};
  const before = {archive: {'evidence.json': 'bytes'}, sources: {evidence: 'bytes'}, records: {}};
  const after = {...before, records: {record: JSON.stringify({phase: 'created', report: c})}};
  if (process.argv[2] === 'good') {
    held(run(1, h, {message: 'archive differs'}), run(1, empty), before, before);
    created(run(0, c), run(0, c), before, after, expected);
    console.log('observer accepted');
  } else {
    const cases = [
      () => held(run(1, {...h, attempts: [{}]}, {message: 'archive differs'}), run(1, empty), before, before),
      () => held(run(1, {...h, wakes: [{}]}, {message: 'archive differs'}), run(1, empty), before, before),
      () => held(run(1, {...h, generation: {new: 'new'}}, {message: 'archive differs'}), run(1, empty), before, before),
      () => held(run(1, h, {message: 'archive differs'}), run(1, {...empty, attempts: [{}]}), before, before),
      () => held(run(1, h, {message: 'archive differs'}), run(1, empty), before, {...before, records: {record: '{}'}}),
      () => unchanged(before, {...before, archive: {}}),
      () => unchanged(before, {...before, sources: {}}),
      () => created(run(0, {...c, attempts: []}), run(0, c), before, after, expected),
      () => created(run(0, {...c, wakes: []}), run(0, c), before, after, expected),
      () => created(run(0, c), run(0, c), before, after, {...expected, head: 'wrong'}),
      () => created(run(0, c), run(0, c), before, before, expected),
      () => created(run(0, c), run(0, c), before, {...after, records: {record: JSON.stringify({phase: 'preserved', report: c})}}, expected),
    ];
    let rejected = 0;
    for (const test of cases) {
      try { test(); } catch (e) { if (e instanceof assert.AssertionError) rejected++; else throw e; }
    }
    if (rejected !== cases.length) throw new Error(`observer missed ${cases.length - rejected} bad controls`);
    console.log('observer rejected all bad controls');
    process.exitCode = 1;
  }
}
