'use strict';
const assert = require('node:assert/strict');

// Judge the Build's own refusal, not progress diagnostics or the driver's compiler output.
function judge(obs, kind, value) {
  assert.equal(obs.build.exit, 1, `${kind}: Build must refuse`);
  assert.equal(obs.outcome, 'executor_round_limit', `${kind}: wrong outcome`);
  assert.equal(obs.rounds, value, `${kind}: unexpected number of rounds`);
  const lines = obs.build.stdout.split('\n');
  if (kind === 'stall') {
    assert.ok(lines.some(line => /identical/i.test(line) && /red|fail/i.test(line) && /pass/i.test(line) && new RegExp('(^|\\D)' + value + '(\\D|$)').test(line)), `stall refusal must name the identical-red-pass limit and ${value}:\n${obs.build.stdout}`);
  } else {
    assert.ok(lines.some(line => /round/i.test(line) && new RegExp('(^|\\D)' + value + '(\\D|$)').test(line)), `round refusal must name the round limit and ${value}:\n${obs.build.stdout}`);
  }
}
module.exports = {judge};

if (require.main === module) {
  const base = {build: {exit: 1, stdout: 'candidate/executor_round_limit: the executor used its 3 rounds without a verified, reviewed candidate; the candidate is left in place\n'}, outcome: 'executor_round_limit', rounds: 3};
  const correct = {...base, build: {...base.build, stdout: base.build.stdout + 'identical red pass limit: 3\n'}};
  if (process.argv[2] === 'good') {
    judge(correct, 'stall', 3);
    console.log('observer accepted');
  } else if (process.argv[2] === 'bad') {
    for (const text of ['identical red pass limit reached\n', 'limit: 3\n', 'request refused\n']) {
      let rejected = false;
      try { judge({...base, build: {...base.build, stdout: base.build.stdout + text}}, 'stall', 3); } catch { rejected = true; }
      if (!rejected) throw Error('observer accepted bad refusal ' + JSON.stringify(text));
    }
    console.log('observer rejected');
    process.exitCode = 1;
  } else { throw Error('expected good or bad'); }
}
