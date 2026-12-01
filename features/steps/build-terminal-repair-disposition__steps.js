const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {spawnSync} = require('node:child_process');
const slug = 'build-terminal-repair-disposition';
const test = 'TestTerminalDispositionAcceptance';
const helper = `features/steps/${slug}__driver/fixture_test.go.txt`;
const cases = {
  blocking: ['Build receives a valid blocking verdict without edits by Review', 'the stop explains the unchanged repair count and identifies the exact Review receipt and checkpoint'],
  repair: ['a Review edit fails the tidy check and the same reviewer fixes it', 'the trace records automatic repair of the exact failed check before landing'],
  limit: ['Review repeatedly hits the same final tidy failure', 'the stop records the repair limit and the final failed check instead of a submitted changes verdict'],
  rejected: ['Review submits approve with a blocking finding and then submits a valid approval', 'the rejection remains separate from approval and does not become an automatic repair or a stop'],
  invalid: ['both review conversations end without a valid verdict', 'the stop records the review-only checkpoint but leaves the receipt unknown'],
};

function run(mode) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'terminal-disposition-'));
  try {
    const overlay = path.join(dir, 'overlay.json');
    const result = path.join(dir, 'result.json');
    fs.writeFileSync(overlay, JSON.stringify({Replace: {
      [path.resolve('build/terminal_disposition_acceptance_test.go')]: path.resolve(helper),
    }}));
    const args = ['test', '-count=1', '-timeout=25s', '-overlay', overlay, '-run', `^${test}$`, './build'];
    const p = spawnSync('go', args, {encoding: 'utf8', timeout: 95000, env: {
      ...process.env, TERMINAL_DISPOSITION_CASE: mode, TERMINAL_DISPOSITION_RESULT: result,
    }});
    const diagnostic = `go ${args.join(' ')} (${mode}, status ${p.status}): ${p.error || ''}\n${p.stdout}\n${p.stderr}`;
    assert.equal(p.status, 0, diagnostic);
    assert.ok(fs.existsSync(result), `${diagnostic}\n${test} was absent, skipped, or wrote no observation`);
    return JSON.parse(fs.readFileSync(result, 'utf8'));
  } finally {
    fs.rmSync(dir, {recursive: true, force: true});
  }
}

function observe(mode, o) {
  const prefix = `${test} (go test ./build, completed with observation; ${mode})`;
  const same = (actual, wanted, label) => assert.deepEqual(actual, wanted, `${prefix}: ${label}`);
  const ok = (value, label) => assert.ok(value, `${prefix}: ${label}`);
  const event = name => o.events.filter(row => row.event === name);
  const outcome = event('outcome');
  same(outcome.length, 1, 'one terminal outcome');
  const timing = event('phase_duration');
  for (const phase of ['build', 'verifying', 'review']) {
    ok(timing.some(row => row.phase === phase && Number.isFinite(Date.parse(row.timestamp)) &&
      Number.isInteger(row.wall_ms) && row.wall_ms >= 0), `retained phase_duration for ${phase}`);
  }
  const stop = o.result.terminal_stop;
  const repair = event('review_repair');
  const reviews = event('review');
  const rejected = event('review_allowance').filter(row => row.why === 'rejected_verdict');
  const stopExpected = (phase, kind, reason, stage, evidence) => ({
    phase, reason: {category: 'candidate', kind},
    repair: {disposition: 'handed_off', reason},
    resume_checkpoint: {run_id: o.run, stage}, next_owner: 'review', evidence,
  });
  const terminal = (kind, expected) => {
    same([o.exit, o.commits, o.result.outcome, outcome[0].outcome, o.facts.reason], [1, '0', kind, kind, kind], 'stopped without commit');
    same(o.checkpoint_stage, expected.resume_checkpoint.stage, 'saved checkpoint stage');
    same(stop, expected, 'result terminal_stop');
    same(outcome[0].terminal_stop, expected, 'log terminal_stop');
  };
  const checkRef = pass => {
    const summary = o.facts.verification.find(row => row.n === pass);
    ok(summary && !summary.green && summary.failing[0] === 'tidy', `retained red tidy pass ${pass}`);
    ok(/^[0-9a-f]{40,64}$/.test(summary.tree), `candidate tree for pass ${pass}`);
    return {kind: 'verification_failure', run_id: o.run, pass, tree: summary.tree, check: 'tidy', status: 1};
  };
  const automatic = (rows, passes) => {
    same(rows.map(({repair, evidence, next_owner}) => ({repair, evidence, next_owner})), passes.map(pass => ({
      repair: {disposition: 'automatic', reason: 'failed_verification'}, evidence: checkRef(pass), next_owner: 'review',
    })), 'automatic repair identifies each exact red pass');
  };
  const landed = () => {
    same([o.exit, o.commits, o.result.outcome, outcome[0].outcome], [0, '1', 'landed', 'landed'], 'landed');
    same(stop, undefined, 'landed result has no terminal stop');
    same(outcome[0].terminal_stop, undefined, 'landed event has no terminal stop');
  };
  switch (mode) {
    case 'blocking':
      same([o.result.repairs, o.requests, o.review_requests], [0, 2, 1], 'no repairs or additional requests');
      same(reviews.map(row => row.verdict), ['changes'], 'valid changes was recorded');
      same(rejected.length, 0, 'no submission was rejected');
      same(repair.length, 0, 'no automatic repair was taken');
      same(o.receipt && o.receipt.verdict, 'changes', 'retained Review receipt');
      ok(/^[0-9a-f]{64}$/.test(o.receipt.sha256), 'actual receipt digest');
      terminal('review_blocked', stopExpected('review', 'review_blocked', 'valid_blocking_verdict', 'review_verify', {
        kind: 'review_receipt', run_id: o.run, review: 1, sha256: o.receipt.sha256,
      }));
      break;
    case 'repair':
      landed();
      same([o.result.repairs, o.requests, o.review_requests, o.app], [1, 3, 2, 'reviewer repaired\n'], 'the single review repair landed');
      same(event('pass').map(row => [row.pass, row.green]), [[1, true], [2, false], [3, true]], 'green, red, green verification');
      automatic(repair, [2]);
      ok(o.events.indexOf(repair[0]) < o.events.indexOf(outcome[0]), 'automatic repair precedes landing');
      break;
    case 'limit':
      same([o.result.repairs, o.requests, o.review_requests], [3, 4, 3], 'existing repair limit and request count');
      same(reviews.map(row => row.verdict), ['approve', 'approve', 'approve'], 'synthetic block is not a submitted changes verdict');
      automatic(repair, [2, 3]);
      terminal('review_blocked', stopExpected('verification', 'review_blocked', 'repair_limit_reached', 'review_verify', checkRef(4)));
      break;
    case 'rejected':
      landed();
      same([o.result.repairs, o.requests, o.review_requests], [0, 3, 2], 'one rejected submission without repair');
      same(rejected.map(row => [row.review, row.rejected_verdicts]), [[1, 1]], 'the separate rejection event');
      same(reviews.map(row => row.verdict), ['approve'], 'only the later submission became a verdict');
      same(repair.length, 0, 'rejection is not an automatic repair');
      ok(o.events.indexOf(rejected[0]) < o.events.indexOf(reviews[0]), 'rejection precedes approval');
      break;
    case 'invalid':
      same([o.result.repairs, o.requests, o.review_requests, o.receipt], [0, 5, 4, null], 'no valid receipt or repair');
      same(rejected.map(row => row.review), [1, 2], 'rejections retained separately');
      terminal('review_invalid', stopExpected('review', 'review_invalid', 'no_valid_verdict', 'review_only', null));
      break;
    default: throw new Error(`unknown case ${mode}`);
  }
}

if (require.main === module) {
  if (process.argv[2] === 'observe') {
    const rows = JSON.parse(fs.readFileSync(`.kogen/intents/${slug}/observations.json`, 'utf8'));
    for (const [mode, input] of Object.entries(rows)) observe(mode, input);
    console.log('observer accepted all cases');
  } else if (process.argv[2] === 'reject') {
    const rows = JSON.parse(fs.readFileSync(`.kogen/intents/${slug}/observations.json`, 'utf8'));
    const wrong = [
      ['blocking', row => { row.result.terminal_stop.evidence.sha256 = '0'.repeat(64); }],
      ['repair', row => { row.events.find(e => e.event === 'review_repair').evidence.pass = 1; }],
      ['limit', row => { row.result.terminal_stop.repair.reason = 'valid_blocking_verdict'; }],
      ['rejected', row => { row.events = row.events.filter(e => e.event !== 'review_allowance'); }],
      ['invalid', row => { row.result.terminal_stop.evidence = {}; }],
      ['blocking', row => { row.events = row.events.filter(e => e.event !== 'phase_duration'); }],
    ];
    for (const [mode, mutate] of wrong) {
      const input = structuredClone(rows[mode]);
      mutate(input);
      assert.throws(() => observe(mode, input), {code: 'ERR_ASSERTION'});
    }
    console.log('observer rejected all counterexamples');
    process.exitCode = 1;
  } else if (process.argv[2] === 'capture') {
    process.stdout.write(JSON.stringify(Object.fromEntries(Object.keys(cases).map(mode => [mode, run(mode)]))) + '\n');
  } else {
    throw new Error('expected observe, reject or capture');
  }
} else {
  const {When, Then} = require('@cucumber/cucumber');
  for (const [mode, [when, then]] of Object.entries(cases)) {
    When(`${slug}: ${when}`, {timeout: 110000}, function () { this.disposition = run(mode); });
    Then(`${slug}: ${then}`, function () { observe(mode, this.disposition); });
  }
}
