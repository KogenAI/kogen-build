'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {spawnSync} = require('node:child_process');

const slug = 'build-ignore-empty-leftover-model-directories';
const fixture = path.join(__dirname, slug + '__driver/fixture_test.go.txt');
const root = path.resolve(__dirname, '../..');

function invoke(command, args, cwd, timeout, input) {
  const result = spawnSync(command, args, {cwd, timeout, input, encoding: 'utf8'});
  return {
    code: result.status,
    error: result.error,
    text: (result.stdout || '') + (result.stderr || ''),
    command: [command, ...args].join(' '),
  };
}

function buildAndRun(names, overlays = []) {
  const nameList = names.split(',');
  assert.ok(nameList.every(n => /^Test[A-Za-z0-9]+$/.test(n)), `invalid test selection: ${names}`);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'leftover-model-'));
  try {
    const base = path.join(tmp, 'source');
    const mapping = {[path.join(root, 'build/zz_leftover_acceptance_test.go')]: fixture};
    // Only the standalone Feasibility controls pass overlays. Cucumber always tests the candidate.
    for (const files of overlays) {
      for (const [file, {patch}] of Object.entries(files)) {
        const target = path.join(base, file);
        if (!fs.existsSync(target)) {
          fs.mkdirSync(path.dirname(target), {recursive: true});
          fs.copyFileSync(path.join(root, file), target);
        }
        const applied = invoke('git', ['apply', '-'], base, 5000, patch);
        assert.equal(applied.code, 0, `${names}: applying control ${file} failed: ${applied.text} ${applied.error || ''}`);
        mapping[path.join(root, file)] = target;
      }
    }
    const overlay = path.join(tmp, 'overlay.json');
    const binary = path.join(tmp, 'build.test');
    fs.writeFileSync(overlay, JSON.stringify({Replace: mapping}));
    const compiled = invoke('go', ['test', '-c', '-overlay', overlay, '-o', binary, './build'], root, 75000);
    assert.equal(compiled.code, 0, `${names}: ${compiled.command} could not compile (exit ${compiled.code}): ${compiled.error || ''}\n${compiled.text}`);
    const ran = invoke(binary, ['-test.run', `^(${nameList.join('|')})$`, '-test.v', '-test.count=1', '-test.timeout=30s'], path.join(root, 'build'), 35000);
    return {...ran, nameList};
  } finally {
    fs.rmSync(tmp, {recursive: true, force: true});
  }
}

function assertPassed(run) {
  const evidence = `./build: ${run.command} (exit ${run.code}) ${run.error || ''}\n${run.text}`;
  for (const name of run.nameList) {
    assert.match(run.text, new RegExp(`^=== RUN +${name}$`, 'm'), `${name} did not run\n${evidence}`);
    assert.match(run.text, new RegExp(`^--- PASS: ${name} \\(`, 'm'), `${name} did not pass\n${evidence}`);
  }
  assert.equal(run.code, 0, `${run.nameList.join(',')}: ${evidence}`);
}

if (require.main === module) {
  const mode = process.argv[2];
  assert.ok(mode === 'good' || mode === 'bad', 'expected good or bad observer control');
  const controls = JSON.parse(fs.readFileSync(path.join(root, `.kogen/intents/${slug}/controls.json`), 'utf8'));
  if (mode === 'good') {
    assertPassed(buildAndRun('TestPromoteEmptyDirectoryUsesApprovedModel'));
    assertPassed(buildAndRun('TestLeftoverSequentialBuild,TestLeftoverNonemptyModels,TestLeftoverResumeBuilderVerify', [controls.correct.files]));
    console.log('observer accepted');
  } else {
    const bad = controls.wrong.find(c => c.name === 'Refuse malformed JSON without naming its manifest');
    const run = buildAndRun('TestLeftoverNonemptyModels', [controls.correct.files, bad.files]);
    assert.equal(run.code, 1, `${run.nameList}: ${run.command}\n${run.text}`);
    assert.match(run.text, /^    --- FAIL: TestLeftoverNonemptyModels\/malformed_manifest /m, `${run.nameList}: ${run.command}\n${run.text}`);
    assert.match(run.text, /path-specific refusal/, `${run.nameList}: ${run.command}\n${run.text}`);
    assert.throws(() => assertPassed(run), {name: 'AssertionError', message: /TestLeftoverNonemptyModels did not pass/});
    console.log('observer rejected');
    process.exitCode = 1;
  }
} else {
  const {Then} = require('@cucumber/cucumber');
  Then(slug + ': the native test selection {string} passes', {timeout: 118000}, function (names) {
    assertPassed(buildAndRun(names));
  });
}
