'use strict';
// Steps of finish-reminder-keeps-unrequested-behaviour.
// The scripted native Builds run the real program: `go build ./cmd/kogen-build`, then
// `kogen-build build --project <fixture> --slug fixture` on a temporary Git project whose Intent
// adds --loud behind its entry point greet.js. A scripted local provider (this file's HTTP server,
// KOGEN_PROVIDER_URL) stands in for ChatGPT and keeps what the Build sent back as the output of
// each finish call: the feedback of each red pass. judge() decides on that text only.
// Run with node, this file is the observer control: `control-good` and `control-bad` judge
// known-good and known-bad feedback texts and need no Build.
const {spawn, spawnSync} = require('node:child_process');
const assert = require('node:assert');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');

const P = 'finish-reminder-keeps-unrequested-behaviour: ';
const BUILDER_OPENING = 'You implement an approved Intent in this Git repository';
const GO_TIMEOUT_MS = 100000;
const RUN_TIMEOUT_MS = 100000;
const REMINDER_HEAD = 'Reminder: finish means the whole approved Intent is implemented';

function sha256(data) {
  return crypto.createHash('sha256').update(data).digest('hex');
}

function run(cmd, args, opts, timeoutMs) {
  return new Promise(resolve => {
    const child = spawn(cmd, args, {...opts, stdio: ['ignore', 'pipe', 'pipe']});
    let stdout = '', stderr = '', timedOut = false;
    child.stdout.on('data', d => { stdout += d; });
    child.stderr.on('data', d => { stderr += d; });
    const timer = setTimeout(() => { timedOut = true; child.kill('SIGKILL'); }, timeoutMs);
    child.on('error', err => { clearTimeout(timer); resolve({status: null, stdout, stderr: stderr + String(err), timedOut}); });
    child.on('close', status => { clearTimeout(timer); resolve({status, stdout, stderr, timedOut}); });
  });
}

function git(root, env, ...args) {
  const r = spawnSync('git', args, {cwd: root, env, encoding: 'utf8'});
  if (r.status !== 0) throw new Error(`frk-fixture: git ${args.join(' ')}: ${r.stderr}`);
  return r.stdout;
}

function write(root, rel, content) {
  const p = path.join(root, rel);
  fs.mkdirSync(path.dirname(p), {recursive: true});
  fs.writeFileSync(p, content);
}

function gitEnv(extra) {
  const env = {};
  for (const [k, v] of Object.entries(process.env)) if (!k.startsWith('GIT_')) env[k] = v;
  return {...env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0', ...extra};
}

const GREET_BASE = "'use strict';\nconsole.log('hello');\n";
const GREET_ALWAYS_LOUD = "'use strict';\nconsole.log('HELLO');\n";
const GREET_WIRED = "'use strict';\nconst shout = require('./lib/shout');\nconsole.log(process.argv.includes('--loud') ? shout('hello') : 'hello');\n";
const SHOUT = "'use strict';\nmodule.exports = text => text.toUpperCase();\n";
const SHOUT_TEST = "'use strict';\nconst assert = require('node:assert');\nconst shout = require('../lib/shout');\nassert.strictEqual(shout('hello'), 'HELLO');\nconsole.log('shout: ok');\n";

const FIXTURE_INTENT = `# Shout the greeting with --loud

Slug: fixture
Model: not applicable — no model for this fixture

Acceptance:
- .kogen/intents/fixture/acceptance.feature
- features/steps/fixture_steps.js

The existing entry point greet.js prints HELLO when run with --loud, through a shout helper; without the flag it still prints hello.

## Tests
- greet.js --loud prints HELLO through the entry point: the acceptance scenario (scenario)
- the shout helper upper-cases its text: test/shout.test.js (unit)

## Source comparison
- addressed: greet.js --loud prints HELLO; source request; contract Tests and acceptance.feature.

## Feasibility
- none
`;
const FIXTURE_FEATURE = [
  'Feature: Greeting',
  '  Scenario: Greeting quietly',
  '    Then greet.js run with "" prints "hello"',
  '',
  '  Scenario: Greeting loudly shouts',
  '    Then greet.js run with "--loud" prints "HELLO"',
  '',
].join('\n');
const FIXTURE_STEPS = [
  "const {Then} = require('@cucumber/cucumber');",
  "const {spawnSync} = require('node:child_process');",
  "Then('greet.js run with {string} prints {string}', function (arg, want) {",
  "  const r = spawnSync(process.execPath, ['greet.js', ...(arg ? [arg] : [])], {encoding: 'utf8'});",
  "  if (r.stdout === want + '\\n') return;",
  "  const e = new Error('greet.js printed ' + JSON.stringify(r.stdout) + ', want ' + JSON.stringify(want + '\\n'));",
  "  e.stack = e.message;",
  "  throw e;",
  '});',
  '',
].join('\n');
const FIXTURE_ACCEPTANCE = `NODE_PATH="$KOGEN_CUCUMBER" "$KOGEN_NODE" "$KOGEN_CUCUMBER/@cucumber/cucumber/bin/cucumber.js" --strict --require 'features/steps/*.js' --format "message:$KOGEN_ACCEPTANCE_REPORT" "$KOGEN_ACCEPTANCE_FEATURES"`;
const FIXTURE_CHECK = 'for f in test/*.test.js; do if [ -f "$f" ]; then "${KOGEN_NODE:-node}" "$f" || exit 1; fi; done';

function fixtureProject(root, env) {
  git(root, env, 'init', '-q', '--initial-branch=main');
  for (const [k, v] of [['user.name', 'Kogen Fixture'], ['user.email', 'kogen-fixture@example.invalid'], ['commit.gpgsign', 'false']]) git(root, env, 'config', k, v);
  write(root, 'README.md', '# Fixture project\n\n`node greet.js` greets.\n');
  write(root, 'greet.js', GREET_BASE);
  write(root, '.gitignore', '.kogen/local/\n');
  write(root, '.kogen/project.yaml', [
    'version: 1', 'commands:', '  setup: []', '  fix: []', '  checks:', '    - name: unit-tests', "      run: '" + FIXTURE_CHECK + "'",
    '  acceptance:', "    run: '" + FIXTURE_ACCEPTANCE.replace(/'/g, "''") + "'", "    steps_dir: 'features/steps'", 'protect: []', '',
  ].join('\n'));
  git(root, env, 'add', 'README.md', 'greet.js', '.gitignore', '.kogen/project.yaml');
  git(root, env, 'commit', '-qm', 'fixture baseline');
  write(root, '.kogen/intents/fixture/intent.md', FIXTURE_INTENT);
  write(root, '.kogen/intents/fixture/acceptance.feature', FIXTURE_FEATURE);
  write(root, 'features/steps/fixture_steps.js', FIXTURE_STEPS);
  const baseline = ['.kogen/intents/fixture/intent.md', '.kogen/intents/fixture/acceptance.feature', 'features/steps/fixture_steps.js', '.kogen/project.yaml'].sort();
  const digest = sha256(baseline.map(p => p + '\0' + sha256(fs.readFileSync(path.join(root, p))) + '\n').join(''));
  const base = git(root, env, 'rev-parse', 'HEAD').trim();
  write(root, '.kogen/local/approvals/fixture.json', JSON.stringify({slug: 'fixture', sha256: digest, base, approver: 'Kogen Fixture <kogen-fixture@example.invalid>', approved_at: '2026-11-04T00:00:00Z', source_provenance: null}) + '\n');
}

function credentials(home) {
  const dir = path.join(home, '.kogen', 'credentials');
  fs.mkdirSync(dir, {recursive: true, mode: 0o700});
  fs.chmodSync(path.join(home, '.kogen'), 0o700);
  fs.writeFileSync(path.join(dir, 'chatgpt.json'), JSON.stringify({client_id: 'oaiapp_fake', access_token: 'fake-access-token', refresh_token: 'fake-refresh-token', expires_at: Math.floor(Date.now() / 1000) + 86400, scope: 'openid', email: 'fixture@example.invalid'}), {mode: 0o600});
}

function instructionsOf(req) {
  if (typeof req.instructions === 'string') return req.instructions;
  const first = (req.input || [])[0];
  const block = first && Array.isArray(first.content) ? first.content[0] : null;
  return block && typeof block.text === 'string' ? block.text : '';
}

function textOf(content) {
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) return content.map(b => (b && typeof b.text === 'string' ? b.text : '')).join('');
  return null;
}

function outputOf(req, callId) {
  for (const it of req.input || []) if (it && it.type === 'function_call_output' && it.call_id === callId) return textOf(it.output);
  return null;
}

// SCRIPTS are the scripted provider's answers, in request order, per mode. Each script stores in
// got.feedback[n] the output of the builder's n-th finish call: the feedback of red pass n.
//   one-red: the builder adds only the unused shout helper with its unit test and finishes (red);
//     it then wires greet.js and finishes; the reviewer approves.
//   two-red: the helper only (red); then a greet.js that shouts always, so the quiet greeting
//     fails instead (red again, a different failing item); then the wired greet.js; approval.
const SCRIPTS = {
  'one-red': call => {
    const f1 = call('finish', {summary: 'Added the shout helper with its unit test.'});
    return [
      () => [call('write_file', {path: 'lib/shout.js', content: SHOUT}), call('write_file', {path: 'test/shout.test.js', content: SHOUT_TEST}), f1],
      (req, got) => {
        got.feedback[1] = outputOf(req, f1.call_id);
        return [call('write_file', {path: 'greet.js', content: GREET_WIRED}), call('finish', {summary: 'Wired --loud.'})];
      },
      () => [call('submit_review', {verdict: 'approve', findings: []})],
    ];
  },
  'two-red': call => {
    const f1 = call('finish', {summary: 'Added the shout helper with its unit test.'});
    const f2 = call('finish', {summary: 'Made greet.js shout.'});
    return [
      () => [call('write_file', {path: 'lib/shout.js', content: SHOUT}), call('write_file', {path: 'test/shout.test.js', content: SHOUT_TEST}), f1],
      (req, got) => {
        got.feedback[1] = outputOf(req, f1.call_id);
        return [call('write_file', {path: 'greet.js', content: GREET_ALWAYS_LOUD}), f2];
      },
      (req, got) => {
        got.feedback[2] = outputOf(req, f2.call_id);
        return [call('write_file', {path: 'greet.js', content: GREET_WIRED}), call('finish', {summary: 'Wired --loud only behind the flag.'})];
      },
      () => [call('submit_review', {verdict: 'approve', findings: []})],
    ];
  },
};

function scriptedProvider(mode) {
  const state = {requests: [], got: {feedback: {}}};
  let ids = 0;
  const call = (name, args) => { ids++; return {type: 'function_call', id: `function-${ids}`, call_id: `call-${ids}`, name, arguments: JSON.stringify(args)}; };
  const turns = SCRIPTS[mode](call);
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', d => { body += d; });
    req.on('end', () => {
      if (req.method !== 'POST' || !/\/v1\/responses$/.test(req.url)) {
        res.writeHead(404).end();
        return;
      }
      let parsed = {};
      try { parsed = JSON.parse(body); } catch { /* recorded as empty */ }
      state.requests.push(parsed);
      const turn = turns[state.requests.length - 1];
      const items = turn ? turn(parsed, state.got) : null;
      if (!items) {
        res.writeHead(400, {'Content-Type': 'application/json'}).end(JSON.stringify({error: {type: 'invalid_request_error', code: 'invalid_request_error', message: 'scripted provider refusal'}}));
        return;
      }
      res.writeHead(200, {'Content-Type': 'text/event-stream', 'X-Request-Id': 'req-fixture'});
      items.forEach((item, i) => res.write('data: ' + JSON.stringify({type: 'response.output_item.done', output_index: i, item}) + '\n\n'));
      res.end('data: ' + JSON.stringify({type: 'response.completed', response: {usage: {input_tokens: 1, input_tokens_details: {cached_tokens: 0}, output_tokens: 1, output_tokens_details: {reasoning_tokens: 0}}}}) + '\n\n');
    });
  });
  return {server, state};
}

let binary = null;

function kogenBuild() {
  if (!binary) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'frk-bin-'));
    const out = path.join(dir, 'kogen-build');
    binary = run('go', ['build', '-o', out, './cmd/kogen-build'], {env: {...process.env, PWD: process.cwd()}}, GO_TIMEOUT_MS).then(r => {
      if (r.status !== 0) throw new Error(`frk-fixture: go build -o ${out} ./cmd/kogen-build failed (exit ${r.status}${r.timedOut ? ', timed out' : ''}):\n${r.stdout}${r.stderr}`);
      return out;
    });
  }
  return binary;
}

// scriptedBuild runs `kogen-build build` on a fresh fixture project with the mode's script and
// returns the process outcome, the kinds of the requests (builder or reviewer), the feedback of
// each red pass and the commit count on the fixture branch.
async function scriptedBuild(mode) {
  const program = await kogenBuild();
  const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'frk-')));
  const root = path.join(tmp, 'project'), home = path.join(tmp, 'home');
  fs.mkdirSync(root);
  fs.mkdirSync(home);
  const env = gitEnv({HOME: home, KOGEN_NODE: process.env.KOGEN_NODE || process.execPath, KOGEN_CUCUMBER: process.env.KOGEN_CUCUMBER || path.resolve('testdata/tools/cucumber/node_modules')});
  fixtureProject(root, env);
  credentials(home);
  const {server, state} = scriptedProvider(mode);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${server.address().port}`;
  try {
    const r = await run(program, ['build', '--project', root, '--slug', 'fixture'], {cwd: root, env: {...env, KOGEN_PROVIDER_URL: url, KOGEN_AUTH_URL: url}}, RUN_TIMEOUT_MS);
    let result = null;
    try { result = JSON.parse(r.stdout.trim().split('\n').pop()); } catch { /* judged below */ }
    return {
      mode, status: r.status, timedOut: r.timedOut, stdout: r.stdout, stderr: r.stderr.split(root).join('<root>'), result,
      kinds: state.requests.map(q => (instructionsOf(q).startsWith(BUILDER_OPENING) ? 'builder' : 'reviewer')),
      feedback: state.got.feedback,
      commits: Number(spawnSync('git', ['rev-list', '--count', 'HEAD'], {cwd: root, env, encoding: 'utf8'}).stdout.trim()),
    };
  } finally {
    await new Promise(resolve => server.close(resolve));
    fs.rmSync(tmp, {recursive: true, force: true});
  }
}

const KINDS = {'one-red': ['builder', 'builder', 'reviewer'], 'two-red': ['builder', 'builder', 'builder', 'reviewer']};

// judgeBuild returns the problems of the scripted Build itself: it must have landed through the
// scripted sequence, so that a broken fixture is not mistaken for missing behaviour.
function judgeBuild(c) {
  const p = [];
  const r = c.result;
  if (c.status !== 0 || !r || r.exit_code !== 0 || r.error !== null) {
    p.push(`kogen-build build exited ${c.status}${c.timedOut ? ' (timed out)' : ''}, want a landed Build; stdout ${JSON.stringify(c.stdout)}\nstderr:\n${c.stderr}`);
  }
  if (JSON.stringify(c.kinds) !== JSON.stringify(KINDS[c.mode])) p.push(`requests ${JSON.stringify(c.kinds)}, want ${JSON.stringify(KINDS[c.mode])}`);
  if (c.commits !== 2) p.push(`the branch has ${c.commits} commits, want the baseline and one Build commit`);
  return p;
}

// reminderBlock is the last blank-line separated block of a feedback text.
function reminderBlock(feedback) {
  const at = feedback.lastIndexOf('\n\n');
  return at < 0 ? feedback : feedback.slice(at + 2);
}

// judgeFeedback returns the problems of the feedback of red pass n: it starts with the
// ordinary failure text of that pass, ends with one single-line reminder block holding the
// existing reminder sentence, and that sentence occurs exactly once in it.
function judgeFeedback(feedback, n) {
  if (typeof feedback !== 'string') return [`the Build returned no feedback for red pass ${n} (the output of finish call ${n})`];
  const p = [];
  const shown = JSON.stringify(feedback);
  if (!feedback.startsWith(`Verification pass ${n} is not green.`)) p.push(`the feedback of red pass ${n} does not start with "Verification pass ${n} is not green.": ${shown}`);
  if (n > 1 && feedback.includes(`Verification pass ${n - 1} is not green.`)) p.push(`the feedback of red pass ${n} repeats the earlier pass's feedback: ${shown}`);
  const count = feedback.split(REMINDER_HEAD).length - 1;
  if (count !== 1) p.push(`the feedback of red pass ${n} holds the reminder (starting "${REMINDER_HEAD}") ${count} times, want exactly once: ${shown}`);
  const block = reminderBlock(feedback);
  if (!block.startsWith(REMINDER_HEAD) || block.includes('\n')) p.push(`the feedback of red pass ${n} does not end with the reminder as one single-line block after a blank line; its last block is ${JSON.stringify(block)}`);
  return p;
}

// judgeWords returns the problems of the words the reminder block of red pass n must hold. A
// word matches case-insensitively.
function judgeWords(feedback, n, words) {
  if (typeof feedback !== 'string') return [`the Build returned no feedback for red pass ${n}`];
  const block = reminderBlock(feedback).toLowerCase();
  return words.filter(w => !block.includes(w.toLowerCase())).map(w => `the reminder block of red pass ${n} lacks the words ${JSON.stringify(w)}: ${JSON.stringify(reminderBlock(feedback))}`);
}

// judgeCompare returns the problems of the compare sentence: one sentence of the reminder block
// holds all of the words.
function judgeCompare(feedback, n, words) {
  if (typeof feedback !== 'string') return [`the Build returned no feedback for red pass ${n}`];
  const sentences = reminderBlock(feedback).toLowerCase().split(/(?<=[.;:!?])\s+/);
  if (sentences.some(s => words.every(w => s.includes(w.toLowerCase())))) return [];
  return [`no single sentence of the reminder block of red pass ${n} holds all of ${JSON.stringify(words)}: ${JSON.stringify(reminderBlock(feedback))}`];
}

// ---- observer controls ----
const OLD = 'Reminder: finish means the whole approved Intent is implemented and every behavior it requires works through the real entry points that a user or an acceptance scenario reaches; helper-only or partially wired work will be red again.';
const NEW = OLD + ' Behaviour, output, diagnostics and error paths that the base commit already produces and the Intent does not name as changing must still be produced: compare each rewritten path with the base version before you call finish again.';
const FB1 = 'Verification pass 1 is not green. Fix the implementation (the approved acceptance files cannot change), then call finish again.\nacceptance (cmd): failed, exit status 1\n  failed: Greeting loudly shouts (line 5)';
const FB2 = 'Verification pass 2 is not green. Fix the implementation (the approved acceptance files cannot change), then call finish again.\nacceptance (cmd): failed, exit status 1\n  failed: Greeting quietly (line 2)';
const W3 = ['diagnostics', 'error paths', 'base version'];
const W5 = ['compare', 'rewritten', 'base version'];

function checks(fb, n, which) {
  return [...judgeFeedback(fb, n), ...(which === 'words' ? judgeWords(fb, n, W3) : []), ...(which === 'compare' ? judgeCompare(fb, n, W5) : [])];
}

async function control(kind) {
  const good = [
    [FB1 + '\n\n' + NEW, 1, 'words'],
    [FB2 + '\n\n' + NEW, 2, 'words'],
    [FB1 + '\n\n' + NEW, 1, 'compare'],
  ];
  const bad = [
    [FB1 + '\n\n' + OLD, 1, 'words'],
    [NEW + '\n\n' + FB1, 1, 'words'],
    [FB2 + '\n\n' + NEW + '\n\n' + NEW, 2, 'words'],
    [FB1 + '\n\n' + NEW + '\n\n' + FB2 + '\n\n' + NEW, 2, 'words'],
    [FB1 + '\n\n' + OLD + ' Check diagnostics, error paths and the base version.', 1, 'compare'],
    [FB1 + '\n\n' + NEW.replace('\n', ' ') + '\nextra', 1, 'words'],
    [undefined, 1, 'words'],
  ];
  if (kind === 'good') {
    const problems = good.flatMap(([fb, n, w]) => checks(fb, n, w));
    if (problems.length === 0) return console.log('observer accepted');
    console.error(problems.join('\n'));
    console.log('observer broken');
    process.exitCode = 2;
    return;
  }
  const accepted = bad.map(([fb, n, w], i) => [i + 1, checks(fb, n, w)]).filter(([, p]) => p.length === 0).map(([i]) => i);
  if (accepted.length === 0) {
    console.log('observer rejected');
    process.exitCode = 1;
    return;
  }
  console.error(`known-bad variants accepted: ${accepted.join(', ')}`);
  console.log('observer accepted');
}

if (require.main === module) {
  const kind = {'control-good': 'good', 'control-bad': 'bad'}[process.argv[2]];
  if (!kind) {
    console.log('usage: node ' + path.basename(__filename) + ' control-good|control-bad');
    process.exitCode = 2;
  } else {
    control(kind).catch(err => {
      console.error(err.stack || String(err));
      console.log('observer broken');
      process.exitCode = 2;
    });
  }
} else {
  const {Given, Then} = require('@cucumber/cucumber');
  const captures = {};

  Given(P + 'a scripted native Build {string} has landed after returning its red passes', {timeout: 115000}, async function (mode) {
    if (!SCRIPTS[mode]) throw new Error(`no scripted Build ${JSON.stringify(mode)}`);
    if (!captures[mode]) captures[mode] = scriptedBuild(mode);
    const c = await captures[mode];
    const p = judgeBuild(c);
    if (p.length) throw new Error(`kogen-build build of the fixture project, scripted Build "${mode}":\n${p.join('\n')}`);
    this.frkMode = mode;
  });

  Then(P + 'the feedback of red pass {int} ends with one reminder block that holds the words {string}, {string} and {string}', async function (n, a, b, c) {
    const cap = await captures[this.frkMode];
    const fb = cap.feedback[n];
    const p = [...judgeFeedback(fb, n), ...judgeWords(fb, n, [a, b, c])];
    assert.strictEqual(p.length, 0, p.join('\n'));
  });

  Then(P + 'the reminder block of red pass {int} has one sentence with the words {string}, {string} and {string}', async function (n, a, b, c) {
    const cap = await captures[this.frkMode];
    const fb = cap.feedback[n];
    const p = [...judgeFeedback(fb, n), ...judgeCompare(fb, n, [a, b, c])];
    assert.strictEqual(p.length, 0, p.join('\n'));
  });
}
