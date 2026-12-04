const assert = require('node:assert/strict');
const {spawnSync} = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const slug = 'build-name-lineup-in-summary';
const landing = /^landed fixture [a-f0-9]{8} \(Build [a-f0-9]{8}\)$/;

function fixture(variant) {
  assert.ok(['Native', 'External'].includes(variant), `unknown Build fixture: ${variant}`);
  const name = `TestLineupSummaryAcceptance${variant}`;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lineup-summary-'));
  try {
    const overlay = path.join(dir, 'overlay.json');
    const report = path.join(dir, 'report.json');
    fs.writeFileSync(overlay, JSON.stringify({Replace: {
      [path.resolve('build/lineup_summary_acceptance_test.go')]:
        path.resolve(`features/steps/${slug}__driver/fixture_test.go.txt`)
    }}));
    const args = ['test', '-v', '-count=1', '-timeout=55s', '-overlay', overlay, './build', '-run', `^${name}$`];
    const result = spawnSync('go', args, {encoding: 'utf8', timeout: 95000,
      env: {...process.env, GOFLAGS: '-trimpath', LINEUP_SUMMARY_REPORT: report}});
    const run = `${name}: go ${args.join(' ')} exited ${result.status}\n${result.stdout.trimEnd()}`;
    assert.equal(result.status, 0, `${run}\n${result.error || ''}\n${result.stderr}`);
    assert.ok(fs.existsSync(report), `${run}; fixture absent, skipped or produced no report`);
    return {...JSON.parse(fs.readFileSync(report, 'utf8')), run};
  } finally {
    fs.rmSync(dir, {recursive: true, force: true});
  }
}

function afterLanding(report) {
  const lines = report.terminal.split('\n');
  const start = lines.findIndex(line => landing.test(line));
  assert.notEqual(start, -1, `${report.run}; no landing header`);
  return lines.slice(start + 1);
}

function lineup(report, text) {
  const lines = afterLanding(report);
  const expected = text.split('\n');
  for (let i = 0; i < expected.length; i++) {
    assert.ok(lines[i] === expected[i], `${report.run}; lineup missing or out of order: ${expected[i]}`);
  }
}

function completion(report, text) {
  const lines = afterLanding(report);
  let offset = 0;
  while (/^  (build|review) model: /.test(lines[offset] ?? '')) offset++;
  const rest = lines.slice(offset);
  for (const [i, pattern] of text.split('\n').entries()) {
    assert.ok(new RegExp(pattern).test(rest[i] ?? ''), `${report.run}; completion line missing or out of order: ${pattern}`);
  }
}

function privacy(report) {
  assert.ok(Array.isArray(report.private) && report.private.length === 3 && report.private.every(Boolean),
    `${report.run}; missing fixture credential or endpoint markers`);
  for (const [i, value] of report.private.entries()) {
    assert.ok(!report.terminal.includes(value), `${report.run}; private marker ${i + 1} appeared in terminal output`);
  }
}

if (require.main === module) {
  // Qualify the same observers on an actual fixture transcript. Supply the new public
  // presentation only, so the later assertions are reached before the feature exists.
  const captured = fixture('External');
  const names = '  build model: openai-compatible/local-builder (medium)\n  review model: external claude-code/claude-opus-5-5 (xhigh)';
  const details = [
    '^  checks: acceptance 2/2, model not applicable$', '^  review: approved$', '^  review repaired: app[.]txt$',
    '^  repairs: 1 · tokens: 2 · time: [0-9hms]+$', '^  review executor: claude-code [(]harness-reported'
  ].join('\n');
  const lines = captured.terminal.split('\n');
  const start = lines.findIndex(line => landing.test(line));
  assert.notEqual(start, -1, `${captured.run}; no landing header for observer control`);
  const rest = lines.slice(start + 1).filter(line => !/^  (build|review) model: /.test(line));
  const good = {...captured, terminal: [...lines.slice(0, start + 1), names, ...rest].join('\n')};
  lineup(good, names);
  completion(good, details);
  privacy(good);
  if (process.argv[2] === 'good') {
    console.log('accepted');
  } else {
    assert.equal(process.argv[2], 'bad');
    const change = terminal => ({...good, terminal});
    assert.throws(() => lineup(change(good.terminal.replace(/  review model: [^\n]+\n/, '')), names), /lineup missing or out of order/);
    assert.throws(() => completion(change(good.terminal.replace('  review repaired: app.txt\n', '')), details), /completion line missing or out of order/);
    for (const value of good.private) {
      assert.throws(() => privacy(change(good.terminal + value)), /appeared in terminal output/);
    }
    console.log('rejected');
    process.exitCode = 1;
  }
} else {
  const {When, Then} = require('@cucumber/cucumber');
  When(`${slug}: I land the {string} Build fixture`, {timeout: 100000}, function(variant) {
    this.lineupSummary = fixture(variant);
  });
  Then(`${slug}: the landing header is immediately followed by these lineup lines:`, function(text) {
    lineup(this.lineupSummary, text);
  });
  Then(`${slug}: the landing summary retains these completion lines:`, function(text) {
    completion(this.lineupSummary, text);
  });
  Then(`${slug}: the terminal output omits the fixture credential and private endpoint values`, function() {
    privacy(this.lineupSummary);
  });
}
