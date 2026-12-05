'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {spawnSync} = require('node:child_process');
const prefix = 'preserve-review-repairs-on-verdict-retry: ';
const test = 'TestPreserveReviewRepairAcceptance';
const root = path.resolve(__dirname, '../..');
const modes = ['automatic', 'interrupted', 'blocking', 'unrelated-retry', 'unrelated-resume'];
const observe = (modes) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'review-repair-'));
  const overlay = path.join(dir, 'overlay.json');
  const binary = path.join(dir, 'build-test');
  const fixture = path.join(__dirname, `${prefix.slice(0, -2)}__driver`, 'fixture_test.go.txt');
  try {
    fs.writeFileSync(overlay, JSON.stringify({Replace: {[path.join(root, 'build/zz_preserve_review_repair_test.go')]: fixture}}));
    const build = spawnSync('go', ['test', '-overlay', overlay, '-c', '-o', binary, './build'], {
      cwd: root, encoding: 'utf8', env: {...process.env, GOFLAGS: '-trimpath'}, timeout: 60000,
    });
    assert.strictEqual(build.status, 0, `${test}: go test -overlay … -c ./build: ${build.error || ''}\n${build.stdout}\n${build.stderr}`);
    const filter = `^${test}$/^(${modes.join('|')})$`;
    const run = spawnSync(binary, ['-test.run', filter, '-test.v'], {
      cwd: path.join(root, 'build'), encoding: 'utf8', timeout: 45000,
    });
    const detail = `./build test binary -test.run '${filter}': exit ${run.status}; ${run.error || ''}\n${run.stdout}\n${run.stderr}`;
    assert.strictEqual(run.status, 0, detail);
    const out = {};
    let mode;
    for (const line of run.stdout.split('\n')) {
      if (line.startsWith(`=== RUN   ${test}/`)) mode = line.slice(`=== RUN   ${test}/`.length);
      if (line.startsWith('REVIEW_REPAIR_OBSERVATION ')) {
        assert.ok(modes.includes(mode) && !Object.hasOwn(out, mode), `${detail}\nunexpected or repeated observation: ${mode}`);
        out[mode] = JSON.parse(line.slice('REVIEW_REPAIR_OBSERVATION '.length));
      }
    }
    assert.deepStrictEqual(Object.keys(out), modes, `${detail}\nmissing, skipped or empty fixture run`);
    return out;
  } finally {
    fs.rmSync(dir, {recursive: true, force: true});
  }
};

const note = (s) => `${test} in ./build ran: ${s}`;
const noDiscard = ({events}) => assert.ok(!events.some(e => e.event === 'review_edits_discarded'), note('no review_edits_discarded event'));
function sees(d, bytes) {
  assert.match(d.repair_tree, /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/, note('observed the review-owned Git tree before ending the review'));
  assert.strictEqual(d.seen_app, bytes + '\n', note('fresh review starts with the repair bytes'));
  assert.strictEqual(d.seen_tree, d.repair_tree, note('fresh review starts on the exact repair tree'));
  noDiscard(d.final);
}
function invalidAndRetried(d) {
  const {events} = d.final;
  const invalid = events.findIndex(e => e.event === 'review' && e.review === 1 && e.verdict === 'invalid' && e.reason === 'rejected_verdict_exhausted');
  const retry = events.findIndex(e => e.event === 'review_retry' && e.kind === 'automatic' && e.from_review === 1 && e.review === 2);
  assert.ok(invalid >= 0 && invalid < retry, note('rejected verdict ends review 1 and triggers automatic review 2'));
}
function verified(d, bytes) {
  const {events, progress} = d.final;
  const check = events.findIndex(e => e.event === 'command_result' && e.name === 'app-bytes' && e.status === 0 && e.output === bytes + '\n');
  const pass = events.findIndex((e, i) => i > check && e.event === 'pass' && e.pass > 1 && e.green === true);
  const verdict = events.findIndex(e => e.event === 'review' && e.review === 2 && ['approve', 'changes'].includes(e.verdict));
  assert.ok(check >= 0 && check < pass && pass < verdict, note('the real configured check reads repaired bytes and a green pass precedes the fresh verdict'));
  assert.strictEqual(events[verdict].pass, events[pass].pass, note('fresh review uses that verification pass'));
  assert.strictEqual(events[verdict].tree, d.repair_tree, note('fresh verdict identifies the exact repaired tree'));
  const done = progress.indexOf(`kogen: pass ${events[pass].pass}: all checks passed`);
  const fresh = progress.indexOf('kogen: reviewing (review 2)');
  assert.ok(done >= 0 && done < fresh, note('Verify finishes before the fresh review starts'));
  return verdict;
}
function interrupted(d, bytes) {
  assert.strictEqual(d.first.exit, 130, note('Build reports SIGINT'));
  assert.match(d.first.shown, /candidate\/interrupted:.*SIGINT/, note('interrupted diagnostic'));
  assert.strictEqual(d.stopped.app, bytes + '\n', note('repair present at the stop'));
  assert.strictEqual(d.stopped.head, d.start, note('HEAD unchanged at the stop'));
  assert.strictEqual(d.stopped.stage, 'review_only', note('native review-only checkpoint'));
  assert.ok(d.first.events.some(e => e.event === 'outcome' && e.outcome === 'interrupted'), note('interrupted run logged'));
  assert.ok(!d.first.events.some(e => e.event === 'commit'), note('no commit when interrupted'));
  noDiscard(d.first);
}
function resumed(d, bytes) {
  sees(d, bytes);
  verified(d, bytes);
  assert.strictEqual(d.original_checkpoint_unchanged, true, note('parent checkpoint preserved'));
  assert.strictEqual(d.runs, 2, note('one native resume run'));
  assert.strictEqual(d.builder_requests, 1, note('only the original builder request'));
  assert.strictEqual(d.resume_requests, 1, note('one fresh reviewer request and no Shape or Build requests'));
  assert.ok(!/kogen: (building|shaping)|^building fixture/m.test(d.final.progress + d.final.shown), note('no Shape or Build phase repeated'));
  approved(d, bytes);
}
function approved(d, bytes) {
  sees(d, bytes);
  const verdict = verified(d, bytes);
  const {events} = d.final;
  const commits = events.map((e, i) => e.event === 'commit' ? i : -1).filter(i => i >= 0);
  assert.strictEqual(d.seen_head, d.start, note('HEAD still at start when the approval request arrives'));
  assert.strictEqual(events[verdict].verdict, 'approve', note('a valid approval is required'));
  assert.ok(commits.length === 1 && verdict < commits[0], note('the sole commit event follows the valid approval'));
  assert.strictEqual(events[commits[0]].tree, d.repair_tree, note('commit event binds the reviewed tree'));
  assert.strictEqual(d.head_tree, d.repair_tree, note('actual HEAD tree is the verified and reviewed tree'));
  assert.strictEqual(d.commits, '1', note('exactly one new commit'));
  assert.strictEqual(d.app, bytes + '\n', note('retained bytes after landing'));
  assert.strictEqual(d.final.exit, 0, note('Build landed'));
}
function blocked(d, bytes, blocker) {
  sees(d, bytes);
  const verdict = verified(d, bytes);
  assert.strictEqual(d.final.events[verdict].verdict, 'changes', note('valid blocking verdict'));
  assert.strictEqual(d.final.events[verdict].findings.find(f => f.severity === 'blocking')?.message, blocker, note('blocking finding recorded'));
  assert.strictEqual(d.final.exit, 1, note('blocking stops the Build'));
  assert.match(d.final.shown, /candidate\/review_blocked/, note('blocking diagnostic'));
  assert.ok(d.final.shown.includes(blocker), note('blocking diagnostic names the blocker'));
  assert.strictEqual(d.app, bytes + '\n', note('blocking leaves the edit'));
  uncommitted(d);
}
function uncommitted(d) {
  assert.strictEqual(d.head, d.start, note('HEAD unchanged'));
  assert.strictEqual(d.commits, '0', note('no new commit'));
  assert.ok(!d.final.events.some(e => e.event === 'commit'), note('no commit event'));
}
function refused(d, file, resume) {
  assert.strictEqual(d.final.exit, 1, note('custody refusal'));
  const diagnostic = d.final.shown + '\n' + JSON.stringify(d.final.events.filter(e => e.event === 'review_only' && e.eligible === false));
  assert.match(diagnostic, /candidate contents\/modes or unrelated paths changed:/, note('existing custody message'));
  assert.ok(diagnostic.includes(file), note('custody message names ' + file));
  assert.strictEqual(d.seen_app, '', note('no fresh review request'));
  assert.ok(!d.final.events.some(e => e.event === 'review_retry' || e.event === 'pass' && e.pass > 1), note('no fresh review or Verify of unrelated work'));
  assert.strictEqual(d.app, 'review repair\n', note('reviewer edit not discarded'));
  assert.strictEqual(d.other, 'operator change\n', note('unrelated operator change not discarded'));
  assert.strictEqual(d.runs, 1, note('no new run on custody refusal'));
  if (resume) {
    assert.strictEqual(d.original_checkpoint_unchanged, true, note('refused resume preserves original checkpoint'));
    assert.strictEqual(d.resume_requests, 0, note('refused resume starts no requests'));
  }
  noDiscard(d.final);
  uncommitted(d);
}

if (require.main === module) {
  const which = process.argv[2];
  const samples = JSON.parse(fs.readFileSync(path.join(root, '.kogen/intents/preserve-review-repairs-on-verdict-retry/observer.json'), 'utf8'));
  if (which === 'capture') {
    console.log(JSON.stringify(observe(modes)));
  } else {
    const checks = {
      automatic: d => { sees(d, 'review repair'); invalidAndRetried(d); verified(d, 'review repair'); approved(d, 'review repair'); },
      interrupted: d => { interrupted(d, 'review repair'); resumed(d, 'review repair'); },
      blocking: d => blocked(d, 'review repair', 'fixture still has a substantive blocker'),
      'unrelated-retry': d => refused(d, 'unrelated.txt', false),
      'unrelated-resume': d => refused(d, 'unrelated.txt', true),
    };
    if (which === 'good') {
      for (const mode of modes) checks[mode](samples.good[mode]);
      console.log('repair observer accepted all good observations');
    } else {
      for (const {mode, sample, message} of samples.bad) {
        assert.throws(() => checks[mode](sample), e => e.code === 'ERR_ASSERTION' && e.message.includes(message), note('wrong observation: ' + message));
      }
      console.log('repair observer rejected all bad observations');
      process.exitCode = 1;
    }
  }
} else {
  const {When, Then} = require('@cucumber/cucumber');
  When(prefix + 'the reviewer edits and submits invalid verdicts', {timeout: 110000}, function () { this.observed = observe(['automatic']); });
  Then(prefix + 'the automatic fresh review sees {string} without a discard event', function (bytes) {
    sees(this.observed.automatic, bytes);
    invalidAndRetried(this.observed.automatic);
  });
  Then(prefix + 'Verify passes on {string} before the fresh review starts', function (bytes) { verified(this.observed.automatic, bytes); });
  When(prefix + 'the reviewer edits and is interrupted and Build is explicitly resumed', {timeout: 110000}, function () { this.observed = observe(['interrupted']); });
  Then(prefix + 'the interruption leaves {string} uncommitted at the review-only checkpoint', function (bytes) { interrupted(this.observed.interrupted, bytes); });
  Then(prefix + 'the resume verifies and reviews {string} without repeating Shape or Build', function (bytes) { resumed(this.observed.interrupted, bytes); });
  When(prefix + 'fresh reviews of a preserved repair approve and block in separate Builds', {timeout: 110000}, function () { this.observed = observe(['automatic', 'blocking']); });
  Then(prefix + 'only a valid approval of the exact verified tree allows a commit', function () { approved(this.observed.automatic, 'review repair'); });
  Then(prefix + 'the blocking verdict leaves {string} uncommitted and names {string}', function (bytes, blocker) { blocked(this.observed.blocking, bytes, blocker); });
  When(prefix + 'an operator adds an unrelated change before automatic retry and before explicit resume in separate Builds', {timeout: 110000}, function () { this.observed = observe(['unrelated-retry', 'unrelated-resume']); });
  Then(prefix + 'automatic retry refuses {string} without reviewing or committing it', function (file) { refused(this.observed['unrelated-retry'], file, false); });
  Then(prefix + 'explicit resume refuses {string} without reviewing or committing it', function (file) { refused(this.observed['unrelated-resume'], file, true); });
}
