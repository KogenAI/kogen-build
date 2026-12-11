'use strict';
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { Given, When, Then, After } = require('@cucumber/cucumber');

const P = 'goal-loop-replay-20261211: ';
const ROOT = process.cwd();
const SLUG = 'goal-loop-replay-20261211';
const PROJECT_YAML = 'version: 1\ncommands:\n  checks: []\n';

const INTENTS = {
  'studio-tests-sandbox-3a': ['test/studio/a_test.exs', 'test/studio/b_test.exs', 'test/studio_web/c_test.exs'],
  'studio-tests-sandbox-3b': ['test/studio/d_test.exs', 'test/studio/e_test.exs'],
  'studio-tests-sandbox-4a': ['test/studio/f_test.exs', 'test/studio/g_test.exs', 'test/studio/h_test.exs', 'test/studio/i_test.exs'],
};

const FAKE_BUILD = `#!/bin/sh
state="$FAKE_STATE"
proj="$3"
slug="$5"
n=$(($(cat "$state/count.$slug" 2>/dev/null || echo 0) + 1))
echo "$n" > "$state/count.$slug"
echo "$@" >> "$state/argv.log"
{
  echo "== $slug $n"
  grep '^  build:' "$proj/.kogen/local/models.yaml"
  sha256sum "$proj/.kogen/project.yaml"
} >> "$state/context.log"
convert() {
  for f in "$@"; do echo converted >> "$proj/$f"; done
}
green='{"exit_code":0,"branch":"main","tree":"t","checks":[{"name":"format","command":"f","status":"passed","output":""},{"name":"test","command":"t","status":"passed","output":""}],"error":null}'
stuck() {
  printf '{"exit_code":1,"branch":"main","tree":"t","checks":[],"error":{"category":"candidate","kind":"stuck","message":"%s"}}\\n' "$1"
  exit 1
}
if [ "$FAKE_BROKEN" = "$slug" ]; then
  echo "not json"
  exit 0
fi
case "$slug.$n" in
studio-tests-sandbox-3a.1)
  convert test/studio/a_test.exs test/studio/b_test.exs test/studio_web/c_test.exs
  echo "$green" ;;
studio-tests-sandbox-3a.2)
  convert test/studio/a_test.exs
  stuck "no edits in the last turn" ;;
studio-tests-sandbox-3a.3)
  stuck "the model asked a question instead of editing" ;;
studio-tests-sandbox-3b.1)
  convert test/studio/d_test.exs test/studio/e_test.exs
  echo "$green" ;;
studio-tests-sandbox-4a.1)
  convert test/studio/f_test.exs test/studio/g_test.exs
  stuck "acceptance still unmet after the last turn" ;;
*)
  echo "unexpected $slug $n" >&2
  exit 3 ;;
esac
`;

const FAKE_EU = `#!/bin/sh
echo "$@" >> "$FAKE_STATE/eu.log"
exec "$FAKE_BUILD" "$@"
`;

const FAKE_LAB = `#!/bin/sh
state="$FAKE_STATE"
n=$(($(cat "$state/lab.count" 2>/dev/null || echo 0) + 1))
echo "$n" > "$state/lab.count"
echo "$@" > "$state/lab.$n.argv"
case "$*" in
*"run show"*)
  if [ "$FAKE_LAB_SHOW" = not_found ]; then
    echo '{"error":{"code":"not_found"}}'
    exit 1
  fi
  cat "$state/lab.2.stdin"
  ;;
*)
  cat > "$state/lab.$n.stdin"
  echo '{}'
  ;;
esac
`;

function run(command, args, options) {
  const r = spawnSync(command, args, Object.assign({ encoding: 'utf8', timeout: 100000 }, options || {}));
  return {
    command: `${command} ${args.join(' ')}`,
    status: r.status,
    signal: r.signal,
    stdout: r.stdout || '',
    stderr: r.stderr || '',
    error: r.error ? String(r.error) : '',
  };
}

function describe(r) {
  return `${r.command}: exit ${r.status === null ? 'signal ' + r.signal + ' ' + r.error : r.status}\nstdout:\n${r.stdout}\nstderr:\n${r.stderr}`;
}

function git(cwd, args) {
  const r = run('git', ['-c', 'user.name=replay', '-c', 'user.email=replay@example.invalid'].concat(args), { cwd });
  assert.equal(r.status, 0, describe(r));
  return r.stdout;
}

function world(w) {
  if (!w.scratch) w.scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'glr-'));
  return w;
}

After(function () {
  if (this.scratch) fs.rmSync(this.scratch, { recursive: true, force: true });
});

Given(P + 'a Studio checkout whose replay Intents each name the test files to convert', function () {
  world(this);
  const checkout = path.join(this.scratch, 'studio');
  this.checkout = checkout;
  fs.mkdirSync(checkout);
  git(checkout, ['init', '-q', '-b', 'main']);
  fs.writeFileSync(path.join(checkout, '.gitignore'), '.kogen/local/\n');
  fs.mkdirSync(path.join(checkout, '.kogen/local'), { recursive: true });
  fs.writeFileSync(path.join(checkout, '.kogen/project.yaml'), PROJECT_YAML);
  fs.writeFileSync(path.join(checkout, '.kogen/local/models.yaml'), 'models:\n  shape: {executor: claude-code, model: claude-sonnet-5-5, effort: high}\n  build: {provider: openai-compatible, model: qwen4-max, effort: high}\n  review: {provider: chatgpt, model: gpt-6.1-terra, effort: high}\n');
  for (const [slug, files] of Object.entries(INTENTS)) {
    const dir = path.join(checkout, '.kogen/intents', slug);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'intent.md'), `# Convert tests\n\nSlug: ${slug}\n\nConvert these files to the sandbox:\n${files.map((f) => `- ${f}\n`).join('')}\nLeave lib/studio/repo.ex and test/test_helper.exs alone.\n`);
    for (const f of files) {
      fs.mkdirSync(path.dirname(path.join(checkout, f)), { recursive: true });
      fs.writeFileSync(path.join(checkout, f), 'original\n');
    }
  }
  git(checkout, ['add', '-A']);
  git(checkout, ['commit', '-q', '-m', 'base']);
  this.checkoutHead = git(checkout, ['rev-parse', 'HEAD']);
});

Given(P + 'a kogen-build stand-in that converts some of the named files and ends green or stuck', function () {
  world(this);
  this.state = path.join(this.scratch, 'state');
  fs.mkdirSync(this.state, { recursive: true });
  this.buildExe = path.join(this.scratch, 'fake-build');
  fs.writeFileSync(this.buildExe, FAKE_BUILD, { mode: 0o755 });
  this.euExe = path.join(this.scratch, 'fake-eu-build');
  fs.writeFileSync(this.euExe, FAKE_EU, { mode: 0o755 });
  this.labExe = path.join(this.scratch, 'fake-studio');
  fs.writeFileSync(this.labExe, FAKE_LAB, { mode: 0o755 });
  this.env = Object.assign({}, process.env, { FAKE_STATE: this.state, FAKE_BUILD: this.buildExe });
});

Given(P + 'the Studio CLI stand-in reports the Lab run as not_found when it is read back', function () {
  this.env.FAKE_LAB_SHOW = 'not_found';
});

Given(P + 'the kogen-build stand-in prints no JSON for the slug {string}', function (slug) {
  this.env.FAKE_BROKEN = slug;
});

When(P + 'the replay command is run with workspace {string} and product {string}', function (workspace, product) {
  const bin = path.join(this.scratch, 'replay');
  const built = run('go', ['build', '-o', bin, './cmd/kogen-build-replay'], { cwd: ROOT });
  this.built = built;
  if (built.status !== 0) {
    this.replay = built;
    return;
  }
  this.replay = run(bin, ['--studio', this.checkout, '--build', this.buildExe, '--eu-build', this.euExe, '--lab', this.labExe, '--workspace', workspace, '--product', product], { env: this.env });
});

function replayOutput(w) {
  assert.equal(w.replay.status, 0, describe(w.replay));
  return JSON.parse(w.replay.stdout);
}

function lines(file) {
  return fs.existsSync(file) ? fs.readFileSync(file, 'utf8').split('\n').filter(Boolean) : [];
}

Then(P + 'the replay command exits {int}', function (code) {
  assert.equal(this.replay.status, code, describe(this.replay));
});

Then(P + 'the replay command exits with a failure', function () {
  assert.ok(this.replay.status !== 0, `expected a nonzero exit\n${describe(this.replay)}`);
});

Then(P + 'the replay reports these runs in order', function (table) {
  const out = replayOutput(this);
  const expected = table.hashes().map((r) => ({
    case: r.case,
    slug: r.slug,
    files_asked: Number(r.files_asked),
    files_converted: Number(r.files_converted),
    outcome: r.outcome,
    reason: r.reason,
  }));
  assert.deepEqual(out.runs, expected, describe(this.replay));
});

Then(P + 'the replay payload is identified as {string} for model {string} on kogen-loop {string} and kogen-build {string}', function (id, model, loop, build) {
  const out = replayOutput(this);
  assert.equal(out.id, id);
  assert.equal(out.model, model);
  assert.deepEqual(out.implementation, { 'kogen-loop': loop, 'kogen-build': build });
  assert.deepEqual(Object.keys(out).sort(), ['id', 'implementation', 'model', 'runs']);
  for (const r of out.runs) {
    assert.deepEqual(Object.keys(r).sort(), ['case', 'files_asked', 'files_converted', 'outcome', 'reason', 'slug']);
  }
});

Then(P + 'the Studio CLI was called three times, to add the report document, to add the Lab run and to read the Lab run back', function () {
  assert.equal(this.replay.status, 0, describe(this.replay));
  const count = Number(fs.readFileSync(path.join(this.state, 'lab.count'), 'utf8'));
  assert.equal(count, 3, describe(this.replay));
  const first = fs.readFileSync(path.join(this.state, 'lab.1.argv'), 'utf8').trim();
  const second = fs.readFileSync(path.join(this.state, 'lab.2.argv'), 'utf8').trim();
  assert.equal(first, '--workspace studio document add --file -');
  assert.equal(second, '--workspace studio lab run add kogen-build --file -');
  const third = fs.readFileSync(path.join(this.state, 'lab.3.argv'), 'utf8').trim();
  assert.equal(third, '--workspace studio lab run show kogen-build goal-loop-replay-20261211');
});

Then(P + 'the report document holds exactly the replay output as its body', function () {
  const doc = JSON.parse(fs.readFileSync(path.join(this.state, 'lab.1.stdin'), 'utf8'));
  const out = replayOutput(this);
  assert.equal(doc.schema_version, 1);
  assert.equal(doc.id, `${SLUG}-report`);
  assert.equal(doc.visibility, 'project');
  assert.equal(doc.product_id, 'kogen-build');
  assert.equal(doc.kind, 'note');
  assert.equal(doc.status, 'recorded');
  assert.deepEqual(doc.sources, []);
  assert.equal(typeof doc.title, 'string');
  assert.equal(typeof doc.summary, 'string');
  assert.ok(doc.title.length > 0 && doc.summary.length > 0);
  assert.deepEqual(JSON.parse(doc.body), out);
});

Then(P + 'the Lab run is recorded as {string} with the report document as its result', function (id) {
  const input = JSON.parse(fs.readFileSync(path.join(this.state, 'lab.2.stdin'), 'utf8'));
  assert.equal(input.id, id);
  assert.equal(input.kind, 'experiment');
  assert.deepEqual(input.result, { kind: 'document', scope: 'project', id: `${SLUG}-report`, revision: 1 });
  assert.equal(typeof input.actor, 'string');
  assert.ok(input.actor.length > 0);
  assert.deepEqual(input.sources, []);
  assert.match(input.executed_at, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/);
  for (const needle of ['gpt-6.1-terra/medium', '578c35cf', 'bfba2e3a']) {
    assert.ok(input.tested.includes(needle), `tested ${JSON.stringify(input.tested)} lacks ${needle}`);
  }
  assert.deepEqual(Object.keys(input).sort(), ['actor', 'executed_at', 'id', 'kind', 'result', 'sources', 'tested']);
});

Then(P + 'kogen-build was started five times with only build, the project and the slug', function () {
  assert.equal(this.replay.status, 0, describe(this.replay));
  const argv = lines(path.join(this.state, 'argv.log'));
  assert.equal(argv.length, 5, argv.join('\n'));
  const slugs = ['studio-tests-sandbox-3a', 'studio-tests-sandbox-3a', 'studio-tests-sandbox-3a', 'studio-tests-sandbox-3b', 'studio-tests-sandbox-4a'];
  const projects = new Set();
  argv.forEach((line, i) => {
    const m = /^build --project (\S+) --slug (\S+)$/.exec(line);
    assert.ok(m, `argv line ${i + 1} is ${JSON.stringify(line)}`);
    assert.equal(m[2], slugs[i]);
    assert.notEqual(path.resolve(m[1]), path.resolve(this.checkout));
    projects.add(m[1]);
  });
  assert.equal(projects.size, 5, 'each case runs in its own copy of the checkout');
});

Then(P + 'each build saw the model {string} for the build role and the unchanged project configuration', function (model) {
  const log = fs.readFileSync(path.join(this.state, 'context.log'), 'utf8');
  const want = crypto.createHash('sha256').update(PROJECT_YAML).digest('hex');
  const blocks = log.split('== ').filter(Boolean);
  assert.equal(blocks.length, 5, log);
  const [provider, name, effort] = ['chatgpt', 'gpt-6.1-terra', 'medium'];
  assert.equal(model, `${name}/${effort}`);
  for (const b of blocks) {
    assert.ok(b.includes(`  build: {provider: ${provider}, model: ${name}, effort: ${effort}}`), b);
    assert.ok(b.includes(want), `project.yaml changed in a copy\n${b}`);
  }
});

Then(P + 'the original Studio checkout is unchanged', function () {
  assert.equal(git(this.checkout, ['rev-parse', 'HEAD']), this.checkoutHead);
  assert.equal(git(this.checkout, ['status', '--porcelain']), '');
  assert.equal(fs.readFileSync(path.join(this.checkout, '.kogen/project.yaml'), 'utf8'), PROJECT_YAML);
  assert.equal(fs.readFileSync(path.join(this.checkout, '.kogen/local/models.yaml'), 'utf8').includes('qwen4-max'), true);
});

Then(P + 'the replay failure names not_found', function () {
  assert.ok((this.replay.stdout + this.replay.stderr).includes('not_found'), describe(this.replay));
});

Then(P + 'the EU case alone was started through the EU executable', function () {
  assert.equal(this.replay.status, 0, describe(this.replay));
  const eu = lines(path.join(this.state, 'eu.log'));
  assert.equal(eu.length, 1, eu.join('\n'));
  assert.match(eu[0], /^build --project \S+ --slug studio-tests-sandbox-3a$/);
  const all = lines(path.join(this.state, 'argv.log'));
  assert.equal(all.length, 5);
  assert.equal(all[2], eu[0]);
});

Then(P + 'the Studio CLI was never called', function () {
  assert.equal(fs.existsSync(path.join(this.state, 'lab.count')), false, describe(this.replay));
});
