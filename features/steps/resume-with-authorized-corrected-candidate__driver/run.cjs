'use strict';
// Compiles the build package's tests together with the acceptance fixture (copied in for the
// run and removed afterwards) and runs one fixture case, or the named existing tests.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {spawnSync} = require('node:child_process');
const root = path.resolve(__dirname, '../../..');
const EXISTING = [
  'TestAnInterruptedBuildResumesAndLandsOnceInTheSameConversation',
  'TestResumeRefusals',
  'TestAStoppedNoProgressBuildResumesFromItsCheckpoint',
  'TestADefinitelyFailedCommitIsCheckpointedAsResumableAndResumeCommitsOnly',
  'TestResumeOfAFailedCommitIsRefusedAfterAnEditOrAMovedHeadOrAChangedApproval',
];
function run(mode) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rwacc-'));
  const target = path.join(root, 'build/zz_rwacc_acceptance_test.go');
  const binary = path.join(dir, 'fixture');
  const command = 'go test -c -o <temporary-binary> ./build; <temporary-binary> -test.run ^TestRWACC$ (RWACC_CASE=' + mode + ')';
  try {
    if (fs.existsSync(target)) throw new Error('refusing to overwrite ' + target);
    fs.copyFileSync(path.join(__dirname, 'fixture_test.go.txt'), target);
    const built = spawnSync('go', ['test', '-c', '-o', binary, './build'], {cwd: root, encoding: 'utf8', timeout: 60000, env: {...process.env, GOFLAGS: '-trimpath'}});
    if (built.status !== 0) return {ok: false, command, output: (built.stdout || '') + (built.stderr || ''), status: built.status};
    const cwd = path.join(root, 'build');
    const first = spawnSync(binary, ['-test.run', '^TestRWACC$', '-test.v', '-test.timeout', '40s'], {cwd, encoding: 'utf8', timeout: 45000, env: {...process.env, RWACC_CASE: mode === 'existing' ? 'stop-reason' : mode}});
    let output = (first.stdout || '') + (first.stderr || '');
    let ok = first.status === 0 && output.split(/\r?\n/).includes('RWACC_PASS');
    if (ok && mode === 'existing') {
      const names = EXISTING.join('|');
      const second = spawnSync(binary, ['-test.run', '^(' + names + ')$', '-test.v', '-test.timeout', '60s'], {cwd, encoding: 'utf8', timeout: 65000});
      const out2 = (second.stdout || '') + (second.stderr || '');
      output += out2;
      for (const n of EXISTING) {
        if (!out2.split(/\r?\n/).some(l => l.startsWith('--- PASS: ' + n + ' '))) { ok = false; output += '\nexisting test did not pass: ' + n + ' (ran ' + command + ' with -test.run for the existing tests)\n'; }
      }
    }
    return {ok, command, output, status: first.status};
  } finally {
    fs.rmSync(target, {force: true}); fs.rmSync(dir, {recursive: true, force: true});
  }
}
module.exports = {run};
if (require.main === module) {
  const result = run(process.argv[2]);
  process.stdout.write(result.output); process.exit(result.ok ? 0 : 1);
}
