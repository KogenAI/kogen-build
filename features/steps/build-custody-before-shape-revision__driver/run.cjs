'use strict';
// Compiles the build package's tests together with the acceptance fixture (copied in for the
// run and removed afterwards) and runs one fixture case.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {spawnSync} = require('node:child_process');
const root = path.resolve(__dirname, '../../..');
function run(mode) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bcbsr-'));
  const target = path.join(root, 'build/zz_bcbsr_acceptance_test.go');
  const binary = path.join(dir, 'fixture');
  const command = 'go test -c -o <temporary-binary> ./build; <temporary-binary> -test.run ^TestBCBSR$ (BCBSR_CASE=' + mode + ')';
  try {
    if (fs.existsSync(target)) throw new Error('refusing to overwrite ' + target);
    fs.copyFileSync(path.join(__dirname, 'fixture_test.go.txt'), target);
    const built = spawnSync('go', ['test', '-c', '-o', binary, './build'], {cwd: root, encoding: 'utf8', timeout: 60000, env: {...process.env, GOFLAGS: '-trimpath'}});
    if (built.status !== 0) return {ok: false, command, output: (built.stdout || '') + (built.stderr || ''), status: built.status};
    const cwd = path.join(root, 'build');
    const first = spawnSync(binary, ['-test.run', '^TestBCBSR$', '-test.v', '-test.timeout', '40s'], {cwd, encoding: 'utf8', timeout: 45000, env: {...process.env, BCBSR_CASE: mode}});
    const output = (first.stdout || '') + (first.stderr || '');
    const ok = first.status === 0 && /^--- PASS: TestBCBSR \(/m.test(output);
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
