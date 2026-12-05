'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {execFileSync} = require('node:child_process');

const slug = 'build-select-applicable-checks';
const prefix = slug + ': ';
const probeName = 'TestNativeApplicabilityEvidence';
const policyFile = '.kogen/check-applicability.json';
const noMatchedPath = 'no changed path matches its policy prefixes';
const list = text => text === '' ? [] : text.split(',');

function run(policy, changed) {
  const root = fs.realpathSync(process.cwd());
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'check-applicability-'));
  try {
    const overlay = path.join(dir, 'overlay.json');
    const report = path.join(dir, 'result.json');
    fs.writeFileSync(overlay, JSON.stringify({Replace: {
      [path.join(root, 'build', 'zz_native_applicability_evidence_test.go')]:
        path.join(root, 'features', 'steps', slug + '__driver', 'evidence_test.go.txt'),
    }}));
    const args = ['test', '-count=1', '-run', '^' + probeName + '$', '-overlay=' + overlay, './build'];
    const env = {...process.env, APPLICABILITY_POLICY: policy ? 'yes' : 'no', APPLICABILITY_CHANGED: changed, APPLICABILITY_REPORT: report};
    let output;
    try {
      output = execFileSync('go', args, {cwd: root, env, timeout: 110000, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe']});
    } catch (err) {
      throw new Error(`go test ./build ${probeName}: ${err.message}\n${err.stdout || ''}\n${err.stderr || ''}`);
    }
    assert.ok(fs.existsSync(report), `go test ./build ${probeName} did not write its report (named test absent or did not run): ${output}`);
    return JSON.parse(fs.readFileSync(report, 'utf8'));
  } finally {
    fs.rmSync(dir, {recursive: true, force: true});
  }
}

function observe(r, policy, required, skipped, reason, unmapped) {
  const where = `go test ./build ${probeName} completed:`;
  assert.deepEqual(r.executions, required, `${where} actual command executions, in order`);
  assert.deepEqual(r.checks, required, `${where} recorded check results`);
  assert.equal(r.approval_matches, true, `${where} approval must bind the protected files`);
  assert.equal(r.baseline.includes(policyFile), policy, `${where} approval baseline policy membership`);
  const oid = /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/;
  assert.match(r.base, oid, `${where} approved base identity`);
  assert.match(r.tree, oid, `${where} candidate tree identity`);
  assert.equal(r.pass_tree, r.tree, `${where} pass binds the candidate tree`);
  assert.equal(r.green, true, `${where} verification was not green`);
  assert.equal(r.complete, true, `${where} green verification must be complete for native reuse/resume`);
  assert.deepEqual(r.not_run, [], `${where} a policy skip is not a missing execution`);
  const plan = r.plans.find(event => event.pass === r.pass_number);
  assert.ok(plan, `${where} no plan for the completed verification pass`);
  assert.equal(plan.base, r.base, `${where} plan must name the approved base`);
  assert.equal(plan.tree, r.tree, `${where} plan must name the exact candidate tree`);
  assert.deepEqual(plan.required, required, `${where} required check plan`);
  const reasons = plan.skipped.map(({name, reason: code}) => ({
    name, reason: code === 'no_changed_path_matches' ? noMatchedPath : code,
  }));
  assert.deepEqual(reasons, skipped.map(name => ({name, reason})), `${where} named skips and policy reasons`);
  assert.deepEqual(plan.unmapped_paths, unmapped, `${where} paths that required the entire suite`);
}

if (require.main !== module) {
  const {Given, Then} = require('@cucumber/cucumber');
  Given(prefix + 'the approved fixture has a policy and changes {string}', function(changed) {
    this.fixture = {policy: true, changed};
  });
  Given(prefix + 'the approved fixture has no policy and changes {string}', function(changed) {
    this.fixture = {policy: false, changed};
  });
  Then(prefix + 'final verification executes {string} and skips {string} for {string} with unmapped paths {string}', {timeout: 119000}, function(required, skipped, reason, unmapped) {
    const {policy, changed} = this.fixture;
    observe(run(policy, changed), policy, list(required), list(skipped), reason, list(unmapped));
  });
} else if (process.argv[2] === 'record') {
  // Shaping only: acceptance never reads a replay instead of running a pass.
  process.stdout.write(JSON.stringify([run(true, 'cli/entry.go'), run(true, 'cli/entry.go,cli-extra/flag.go'), run(false, 'cli/entry.go')]) + '\n');
} else {
  const live = JSON.parse(fs.readFileSync(path.join(__dirname, slug + '__driver', 'witness.json'), 'utf8'));
  const expected = [
    [true, ['cli', 'always'], ['backend'], noMatchedPath, []],
    [true, ['cli', 'backend', 'always'], [], '', ['cli-extra/flag.go']],
    [false, ['cli', 'backend', 'always'], [], '', []],
  ];
  live.forEach((r, i) => observe(r, ...expected[i]));
  if (process.argv[2] === 'good') {
    console.log('accepted recorded passes');
  } else if (process.argv[2] === 'bad') {
    const red = (i, mutate) => {
      const r = structuredClone(live[i]);
      mutate(r);
      assert.throws(() => observe(r, ...expected[i]), assert.AssertionError);
    };
    red(0, r => { r.executions.splice(1, 0, 'backend'); });
    red(0, r => { r.executions.pop(); });
    red(0, r => { r.baseline = r.baseline.filter(p => p !== policyFile); });
    red(0, r => { r.not_run = ['backend']; });
    red(0, r => { r.complete = false; });
    red(0, r => { r.plans[0].skipped[0].reason = 'failed'; });
    red(0, r => { r.plans[0].base = r.tree; });
    red(0, r => { r.plans[0].tree = r.base; });
    red(1, r => { r.plans[0].unmapped_paths = []; });
    red(2, r => { r.executions.reverse(); });
    console.log('rejected corrupted pass observations');
    process.exitCode = 23;
  } else {
    throw new Error('expected good or bad observer control');
  }
}
