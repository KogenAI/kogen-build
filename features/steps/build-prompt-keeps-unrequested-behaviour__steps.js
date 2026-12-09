const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {spawnSync} = require('node:child_process');
const {Given, When, Then} = require('@cucumber/cucumber');

const slug = 'build-prompt-keeps-unrequested-behaviour';
const helper = `features/steps/${slug}__driver/fixture_test.go.txt`;
const promptPath = 'build/prompts/builder.md';
const goldenPath = 'build/testdata/prompts_golden.json';
// What today's build/prompts/builder.md is recorded as in the golden before this change.
const oldGolden = {bytes: 4750, sha256: '9b88cf9ff2b0f52591cad4c0f6caf8b9e31d606b1ed454540f8212a045126bb1'};

let dir = null;
let binary = null;

// compile builds the build package's test binary once, with the fixture added as a test file.
function compile() {
  if (binary) return;
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'keeps-unrequested-'));
  const overlay = path.join(dir, 'overlay.json');
  binary = path.join(dir, 'build.test');
  fs.writeFileSync(overlay, JSON.stringify({Replace: {
    [path.resolve('build/keeps_unrequested_acceptance_test.go')]: path.resolve(helper),
  }}));
  const args = ['test', '-c', '-overlay', overlay, '-o', binary, './build'];
  const built = spawnSync('go', args, {encoding: 'utf8', timeout: 100000});
  assert.equal(built.status, 0, `go ${args.join(' ')}: status=${built.status} ${built.error || ''}\n${built.stdout}\n${built.stderr}`);
}

// runTest runs one named test of the compiled binary; the files the fixture wrote are read back.
function runTest(world, name) {
  compile();
  const out = path.join(dir, name + '.dir');
  fs.mkdirSync(out, {recursive: true});
  const args = ['-test.run', `^${name}$`, '-test.count=1', '-test.v', '-test.timeout=100s'];
  const p = spawnSync(binary, args, {encoding: 'utf8', timeout: 110000, cwd: path.resolve('build'), env: {...process.env, KEEPS_RESULT_DIR: out}});
  world.diag = `${name}: ${binary} ${args.join(' ')}: status=${p.status} ${p.error || ''}\n${p.stdout}\n${p.stderr}`;
  world.status = p.status;
  world.out = out;
  world.testName = name;
}

function read(world, file) {
  const p = path.join(world.out, file);
  assert.ok(fs.existsSync(p), `${world.testName} did not write ${file}; the test was absent, skipped or failed:\n${world.diag}`);
  return fs.readFileSync(p, 'utf8');
}

// The bullets of a text are its lines that start with "- ".
function bullets(text) {
  return text.split('\n').filter((line) => line.startsWith('- '));
}

// keepsBullets are the bullets about keeping unrequested existing behaviour, diagnostics and error paths.
function keepsBullets(text) {
  return bullets(text).filter((b) => /\bkeep\b|\bkept\b/i.test(b) && /diagnostics/i.test(b) && /error paths?/i.test(b) && /\bIntent\b/.test(b));
}

Given(`${slug}: the builder instructions are dumped`, {timeout: 115000}, function () {
  assert.ok(fs.statSync(helper).isFile());
  runTest(this, 'TestKeepsInstructionDump');
  assert.equal(this.status, 0, this.diag);
  this.instructions = read(this, 'instructions.txt');
  assert.equal(this.instructions, fs.readFileSync(promptPath, 'utf8'), 'the dumped instructions differ from build/prompts/builder.md');
});

Then(`${slug}: exactly one bullet keeps the existing behaviour, diagnostics and error paths the Intent does not name as changing`, function () {
  const found = keepsBullets(this.instructions);
  assert.equal(found.length, 1, `want exactly 1 bullet about keeping unrequested behaviour, diagnostics and error paths (keep/kept, diagnostics, error paths, Intent), found ${found.length}:\n${found.join('\n')}\nbullets of the instructions:\n${bullets(this.instructions).map((b) => '  ' + b.slice(0, 80)).join('\n')}`);
});

Then(`${slug}: that bullet sits immediately before the bullet starting {string}`, function (start) {
  const lines = this.instructions.split('\n');
  const keep = keepsBullets(this.instructions);
  assert.equal(keep.length, 1, `want exactly 1 keeping bullet, found ${keep.length}`);
  const at = lines.indexOf(keep[0]);
  assert.ok(lines[at + 1] !== undefined && lines[at + 1].startsWith(start), `the line after the keeping bullet is ${JSON.stringify((lines[at + 1] || '').slice(0, 80))}, want it to start with ${JSON.stringify(start)}`);
  assert.equal(lines.filter((l) => l.startsWith(start)).length, 1, `want exactly one bullet starting ${JSON.stringify(start)}`);
});

Then(`${slug}: that bullet tells the builder to compare each rewritten path with the base version before finishing`, function () {
  const keep = keepsBullets(this.instructions);
  assert.equal(keep.length, 1, `want exactly 1 keeping bullet, found ${keep.length}`);
  const tests = [['compare or diff', /compar|\bdiff/i], ['rewritten', /rewr(ote|itten|ite)/i], ['base', /\bbase\b/i], ['before finishing', /before\b[^.;]*\bfinish/i]];
  const missing = tests.filter(([, re]) => !re.test(keep[0])).map(([n]) => n);
  assert.deepEqual(missing, [], `the keeping bullet lacks: ${missing.join(', ')}\n${keep[0]}`);
});

Given(`${slug}: the scripted Go fixture is available`, function () {
  assert.ok(fs.statSync(helper).isFile());
});

When(`${slug}: I run a scripted Build against a fixture project whose base code prints a diagnostic on a missing input`, {timeout: 115000}, function () {
  runTest(this, 'TestKeepsFirstRequestOfAScriptedBuild');
  assert.equal(this.status, 0, this.diag);
  this.firstRequest = read(this, 'first-request.txt');
});

Then(`${slug}: the first builder request contains the bullet that keeps the diagnostics and error paths the Intent does not name as changing`, function () {
  const found = keepsBullets(this.firstRequest);
  assert.equal(found.length, 1, `want the first builder request to carry exactly 1 bullet about keeping unrequested behaviour, diagnostics and error paths, found ${found.length}:\n${found.join('\n')}`);
});

When(`${slug}: I run a scripted Build whose Intent retires the named legacy-export behaviour`, {timeout: 115000}, function () {
  runTest(this, 'TestKeepsRetiredBehaviourRemovedOtherLinesStay');
  assert.equal(this.status, 0, this.diag);
  this.firstRequest = read(this, 'first-request.txt');
  assert.ok(this.firstRequest.includes('legacy-export'), 'the first request does not carry the Intent that names the retired behaviour');
});

Then(`${slug}: the instructions keep unnamed behaviour and still tell the builder to delete the obsolete code, tests and docs the Intent names in the same change`, function () {
  const keep = keepsBullets(this.firstRequest);
  assert.equal(keep.length, 1, `want the builder request to carry exactly 1 bullet about keeping unrequested behaviour, diagnostics and error paths, found ${keep.length}`);
  const delRule = /delete obsolete code, tests and docs in the same change/;
  assert.ok(delRule.test(this.firstRequest), 'the builder request lacks the instruction to delete obsolete code, tests and docs in the same change');
  assert.ok(!/never delete anything|do not delete anything|never delete/i.test(this.firstRequest), 'the builder request tells the builder never to delete');
});

Then(`${slug}: the final commit removes the legacy-export behaviour and keeps the diagnostic line`, function () {
  assert.equal(read(this, 'head-moved.txt').trim(), 'yes', 'the scripted Build made no commit');
  const tool = read(this, 'final-tool.txt');
  assert.ok(!tool.includes('legacy-export'), `the final tool.sh still has the retired behaviour:\n${tool}`);
  assert.ok(tool.includes('echo "error: input file missing" >&2'), `the final tool.sh lost the diagnostic line the Intent did not name:\n${tool}`);
});

When(`${slug}: I run the existing test {string}`, {timeout: 115000}, function (name) {
  runTest(this, name);
});

Then(`${slug}: the test passed with its builder case run`, function () {
  assert.equal(this.status, 0, this.diag);
  assert.ok(this.diag.includes(`--- PASS: ${this.testName}/builder`), `the builder case of ${this.testName} was absent, skipped or did not pass:\n${this.diag}`);
});

Then(`${slug}: the golden records the byte count and sha256 of the new builder prompt and not those of the old one`, function () {
  const text = fs.readFileSync(promptPath);
  const golden = JSON.parse(fs.readFileSync(goldenPath, 'utf8')).builder;
  assert.deepEqual(golden, {bytes: text.length, sha256: crypto.createHash('sha256').update(text).digest('hex')}, `${goldenPath} does not match ${promptPath}`);
  assert.notEqual(golden.sha256, oldGolden.sha256, `${goldenPath} still records today's prompt (sha256 ${oldGolden.sha256}); the prompt is unchanged`);
  assert.notEqual(golden.bytes, oldGolden.bytes, `${goldenPath} still records today's byte count ${oldGolden.bytes}`);
});
