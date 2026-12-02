'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {spawnSync} = require('node:child_process');

const test = 'TestAcceptanceCandidateCheckOpenings';
const marker = 'CANDIDATE_CHECK_OPENINGS ';
const roles = ['native', 'external'];

function run(command, args, options) {
  const result = spawnSync(command, args, {encoding: 'utf8', ...options});
  const detail = `${test}: ${command} ${args.join(' ')} (in ${options.cwd || process.cwd()}) ` +
    `exited ${result.status}${result.error ? `: ${result.error.message}` : ''}\n${result.stdout || ''}${result.stderr || ''}`;
  if (result.status !== 0 || result.error) throw new Error(detail);
  return {lines: result.stdout.split('\n'), detail};
}

function capture(controlFiles = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'candidate-check-openings-'));
  try {
    const overlay = path.join(dir, 'overlay.json');
    const binary = path.join(dir, 'build.test');
    const Replace = {
      [path.resolve('build/candidate_check_openings_acceptance_test.go')]: path.join(__dirname, 'openings_test.go.txt'),
    };
    for (const [file, contents] of Object.entries(controlFiles)) {
      const target = path.join(dir, path.basename(file));
      fs.writeFileSync(target, contents);
      Replace[path.resolve(file)] = target;
    }
    fs.writeFileSync(overlay, JSON.stringify({Replace}));
    run('go', ['test', '-c', '-overlay', overlay, '-o', binary, './build'], {timeout: 85000});
    const {lines, detail} = run(binary, ['-test.v', '-test.count=1', '-test.timeout=20s', `-test.run=^${test}$`], {
      cwd: path.resolve('build'), timeout: 24000,
    });
    const records = lines.filter(line => line.startsWith(marker));
    if (lines.filter(line => line.startsWith(`--- PASS: ${test} (`)).length !== 1 || records.length !== 1) {
      throw new Error(`${test} was absent, skipped, did not pass once, or did not emit exactly one capture:\n${detail}`);
    }
    const prompts = JSON.parse(records[0].slice(marker.length));
    if (!roles.every(role => typeof prompts[role] === 'string' && prompts[role].length > 0)) {
      throw new Error(`${test} passed but did not capture both Build openings:\n${detail}`);
    }
    return prompts;
  } finally {
    fs.rmSync(dir, {recursive: true, force: true});
  }
}

function guidanceIssue(prompts, passage) {
  for (const role of roles) {
    if (!prompts[role].includes(passage)) return `${role} Build opening lacks the focused-check, sequencing and Verify passage`;
  }
  return null;
}

module.exports = {capture, guidanceIssue};

// Qualify the same observer against real assembled output from the two control overlays.
if (require.main === module) {
  const intentDir = '.kogen/intents/builder-wait-before-editing-test-inputs';
  const controls = JSON.parse(fs.readFileSync(path.join(intentDir, 'controls.json'), 'utf8'));
  const expected = fs.readFileSync(path.join(intentDir, 'acceptance.feature'), 'utf8').split('"""')[1].trim();
  const mode = process.argv[2];
  if (mode !== 'good' && mode !== 'bad') throw new Error('expected good or bad');
  const files = mode === 'good' ? controls.correct.files : controls.wrong.find(w => w.name === 'stop request without waiting for the stop').files;
  const issue = guidanceIssue(capture(files), expected);
  console.log(issue || 'observed the focused-check, sequencing and Verify passage in both Build openings');
  process.exitCode = issue ? 1 : 0;
}
