const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {spawnSync} = require('node:child_process');
const {Given, Then} = require('@cucumber/cucumber');

const P = 'build-replay-portable-rejection-fixture: ';
const selected = 'TestExecuteMissingBuildAndTemporaryDirectory';
const approvedReplaySha256 = 'adbdaa4a4c708ae751d35c090668671808bb9c9375e57a7599337c32f0209cc7';

const reject = 'return fmt.Errorf("lab: %w: %s", err, out)';
const documentCall = 'o.Lab, document(o.Product, string(b)), "--workspace", o.Workspace, "document", "add", "--file", "-"';
const runCall = 'o.Lab, labRun(time.Now()), "--workspace", o.Workspace, "lab", "run", "add", o.Product, "--file", "-"';
const failed = '; err != nil {';

function replaceOnce(source, from, to) {
  assert.ok(source.includes(from), `replay/replay.go no longer contains the text to change: ${from}`);
  return source.replace(from, () => to);
}

const mutations = {
  'every Lab rejection is ignored': s => replaceOnce(s, reject, '_ = out\n\t\treturn nil'),
  'the first Lab rejection is ignored': s => replaceOnce(s, `if err = lab(${documentCall})${failed}`, `if err = lab(${documentCall}); false {`),
  'the second Lab rejection is ignored': s => replaceOnce(s, `if err = lab(${runCall})${failed}`, `if err = lab(${runCall}); false {`),
  'the first rejected call is retried': s => replaceOnce(s, `if err = lab(${documentCall})${failed}`, `if err = lab(${documentCall})${failed}\n\t\tlab(${documentCall})`),
  'the second rejected call is retried': s => replaceOnce(s, `if err = lab(${runCall})${failed}`, `if err = lab(${runCall})${failed}\n\t\tlab(${runCall})`),
  'the rejection message is dropped': s => replaceOnce(s, reject, '_ = out\n\t\treturn fmt.Errorf("lab: %w", err)'),
  'a stray file is left in the checkout': s => replaceOnce(s, 'defer os.RemoveAll(root)', 'os.WriteFile(filepath.Join(studio, "stray"), nil, 0644)\n\tdefer os.RemoveAll(root)'),
};

const paddedWc = '#!/bin/sh\nn=0\nwhile read -r _; do n=$((n+1)); done\nprintf \'%8d\\n\' "$n"\n';

function scratch(mutation) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'portable-rejection-'));
  fs.mkdirSync(path.join(dir, 'replay'));
  fs.writeFileSync(path.join(dir, 'go.mod'), 'module scratch\n\ngo 1.27.2\n');
  for (const f of fs.readdirSync('replay')) {
    if (f.endsWith('.go')) fs.copyFileSync(path.join('replay', f), path.join(dir, 'replay', f));
  }
  if (mutation) {
    const file = path.join(dir, 'replay', 'replay.go');
    fs.writeFileSync(file, mutations[mutation](fs.readFileSync(file, 'utf8')));
  }
  return dir;
}

function goTest(dir, padded, args) {
  const env = {...process.env, GOFLAGS: '-trimpath'};
  if (padded) {
    const shim = path.join(dir, 'shim');
    fs.mkdirSync(shim, {recursive: true});
    fs.writeFileSync(path.join(shim, 'wc'), paddedWc, {mode: 0o755});
    env.PATH = `${shim}${path.delimiter}${process.env.PATH}`;
  }
  try {
    const p = spawnSync('go', ['test', './replay', ...args, '-count=1'], {cwd: dir, env, encoding: 'utf8', timeout: 100000});
    return {status: p.status, output: `${p.stdout}${p.stderr}`, error: p.error};
  } finally {
    fs.rmSync(dir, {recursive: true, force: true});
  }
}

const counts = [[false, 'plain'], [true, 'padded']];

Given(P + 'the replay package and its test file exist', function () {
  assert.ok(fs.existsSync('replay/replay.go'), 'replay/replay.go is missing');
  assert.ok(fs.existsSync('replay/replay_test.go'), 'replay/replay_test.go is missing');
});

Then(P + 'the selected fixture test passes with a plain count and with a padded count', function () {
  for (const [padded, label] of counts) {
    const r = goTest(scratch(), padded, ['-run', `^${selected}$`, '-v']);
    assert.ok(!r.error, `go test with a ${label} count did not run: ${r.error}`);
    assert.equal(r.status, 0, `go test ./replay -run ${selected} with a ${label} wc count exited ${r.status}:\n${r.output}`);
    assert.match(r.output, new RegExp(`--- PASS: ${selected} `), `${selected} did not pass with a ${label} count:\n${r.output}`);
  }
});

Then(P + 'the whole replay suite passes with a plain count and with a padded count', function () {
  for (const [padded, label] of counts) {
    const r = goTest(scratch(), padded, []);
    assert.ok(!r.error, `go test with a ${label} count did not run: ${r.error}`);
    assert.equal(r.status, 0, `go test ./replay with a ${label} wc count exited ${r.status}:\n${r.output}`);
    assert.match(r.output, /^ok\s+scratch\/replay\b/m, `the replay suite did not report ok with a ${label} count:\n${r.output}`);
  }
});

Then(P + 'the selected fixture test fails with a plain count and with a padded count when {string}', function (mutation) {
  assert.ok(mutations[mutation], `unknown change: ${mutation}`);
  for (const [padded, label] of counts) {
    const r = goTest(scratch(mutation), padded, ['-run', `^${selected}$`, '-v']);
    assert.ok(!r.error, `go test with a ${label} count did not run: ${r.error}`);
    assert.doesNotMatch(r.output, /build failed|setup failed/, `the changed replay.go did not compile:\n${r.output}`);
    assert.notEqual(r.status, 0, `${selected} still passed with a ${label} wc count when ${mutation}:\n${r.output}`);
    assert.match(r.output, new RegExp(`--- FAIL: ${selected} `), `${selected} did not fail with a ${label} count when ${mutation}:\n${r.output}`);
  }
});

Then(P + 'replay.go is byte-identical to the approved version', function () {
  const sum = crypto.createHash('sha256').update(fs.readFileSync('replay/replay.go')).digest('hex');
  assert.equal(sum, approvedReplaySha256, 'replay/replay.go differs from the approved version');
});

Then(P + 'the replay test file has no skip and no comment', function () {
  const lines = fs.readFileSync('replay/replay_test.go', 'utf8').split('\n');
  const skips = lines.filter(l => /\.Skip(Now|f)?\(/.test(l));
  const comments = lines.filter(l => /\/\/|\/\*/.test(l));
  assert.deepEqual(skips, [], 'replay/replay_test.go skips a test');
  assert.deepEqual(comments, [], 'replay/replay_test.go has a comment');
});
