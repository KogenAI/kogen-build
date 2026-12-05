const assert = require('node:assert/strict');
const {spawnSync} = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const slug = 'build-check-native-chatgpt-role-before-work';
const driver = `features/steps/${slug}__driver/fixture_test.go.txt`;
const test = 'TestNativeCredentialGateFixture';
const modes = ['refused', 'accepted', 'fresh', 'near-expiry-build', 'missing-review'];
const outcomes = [
  'the refused refresh stops Build before the baseline and model traffic:',
  'the accepted refresh saves the sign-in and Build reaches the baseline:',
  'the fresh sign-in reaches the baseline without token or model requests:',
  'unlike the fresh sign-in, the near-expiry Build sign-in refreshes before the baseline:',
  'the missing Review sign-in stops Build offline before any refresh:',
];

function observe(actual, expected, diagnostic) {
  assert.deepEqual(actual.traffic, expected.traffic, `${diagnostic}\nHTTP traffic relative to the baseline`);
  assert.equal(actual.baseline, expected.baseline, `${diagnostic}\nexecuted baseline check witness`);
  assert.equal(actual.rotated, expected.rotated, `${diagnostic}\nsaved credential rotation`);
  if (expected.refusal) {
    const {exit, category, kind, role, detail} = expected.refusal;
    assert.equal(actual.exit, exit, `${diagnostic}\nBuild exit`);
    assert.equal(actual.error?.category, category, `${diagnostic}\nBuild error category`);
    assert.equal(actual.error?.kind, kind, `${diagnostic}\nBuild error kind`);
    assert.ok(typeof actual.error.message === 'string' && actual.error.message.includes(detail),
      `${diagnostic}\nprovider login diagnostic`);
    if (role) {
      assert.match(actual.error.message, new RegExp(`\\b${role}\\b`, 'i'), `${diagnostic}\nrole in Build error`);
    }
  }
}

function invoke(program, args, options = {}) {
  const p = spawnSync(program, args, {encoding: 'utf8', ...options});
  const diagnostic = `${test}: ${program} ${args.join(' ')} -> status=${p.status}, signal=${p.signal}\n${p.stdout || ''}${p.stderr || ''}${p.error || ''}`;
  assert.equal(p.status, 0, diagnostic);
  return diagnostic;
}

function run(mode) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'build-credential-'));
  try {
    const binary = path.join(dir, 'build.test');
    const overlay = path.join(dir, 'overlay.json');
    const report = path.join(dir, 'observed.json');
    fs.writeFileSync(overlay, JSON.stringify({Replace: {
      [path.resolve('build/native_credential_gate_fixture_test.go')]: path.resolve(driver),
    }}));
    invoke('go', ['test', '-c', '-overlay', overlay, '-o', binary, './build'], {timeout: 90000});
    const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^(KOGEN_|GIT_)/i.test(name)));
    const diagnostic = invoke(binary, ['-test.run', `^${test}$`, '-test.count=1', '-test.timeout=15s', '-test.v'], {
      timeout: 20000,
      env: {...env, NATIVE_CREDENTIAL_FIXTURE: mode, NATIVE_CREDENTIAL_OBSERVATION: report},
    });
    assert.ok(fs.existsSync(report), `${diagnostic}\n${test} was absent, skipped or ran without producing the observation`);
    return {observation: JSON.parse(fs.readFileSync(report, 'utf8')), diagnostic};
  } finally {
    fs.rmSync(dir, {recursive: true, force: true});
  }
}

if (require.main === module) {
  const lane = process.argv[2];
  const fixtures = JSON.parse(fs.readFileSync(`.kogen/intents/${slug}/observer.json`, 'utf8'))[lane];
  const expected = fs.readFileSync(`.kogen/intents/${slug}/acceptance.feature`, 'utf8').split('"""').filter((_, i) => i % 2 === 1).map(JSON.parse);
  for (const [i, mode] of modes.entries()) {
    try {
      observe(fixtures[mode], expected[i], `${test} (known ${lane} observation: ${mode})`);
      console.log(`${mode}: accepted`);
    } catch (err) {
      if (err.code !== 'ERR_ASSERTION') throw err;
      console.log(`${mode}: rejected`);
      process.exitCode = 1;
    }
  }
} else {
  const {When, Then} = require('@cucumber/cucumber');
  When(`${slug}: I run native Build with the {string} credential fixture`, {timeout: 120000}, function(mode) {
    this.nativeCredential = run(mode);
  });
  for (const outcome of outcomes) {
    Then(`${slug}: ${outcome}`, function(text) {
      observe(this.nativeCredential.observation, JSON.parse(text), this.nativeCredential.diagnostic);
    });
  }
}
