import itertools
import json
import os
from pathlib import Path
import re
import shutil
import statistics
import subprocess
import time

log = Path(os.environ['BENCH_OUTPUT']).resolve()
bench = Path((log / 'worktrees').read_text().strip())
arms = ('happy-stable', 'happy-v1beta')
cache = os.environ['BENCH_CACHE']
if cache not in ('cold', 'warm'):
    raise SystemExit('BENCH_CACHE must be cold or warm')
expected_cases = {'dom': 346, 'conformance': 193}
suite = os.environ['BENCH_SUITE']
suites = {suite: expected_cases[suite]}
orders = [arms, arms[::-1]] * 3
results = []
reference = {}
for arm in arms:
    checkout = bench / arm
    if subprocess.check_output(['git', 'status', '--porcelain'], cwd=checkout, text=True).strip():
        raise SystemExit(f'Dirty checkout: {checkout}')
node = shutil.which('node')
if subprocess.check_output([node, '--version'], text=True).strip() != 'v26.13.1':
    raise SystemExit('Wrong Node version')
if subprocess.check_output(['bun', '--version'], text=True).strip() != '1.4.4':
    raise SystemExit('Wrong Bun version')
if os.environ.get('CI') != '1' or os.environ.get('TZ') != 'UTC':
    raise SystemExit('Wrong environment')

def sample(suite, arm, phase, run):
    path = log / f'{suite}-{phase}{run}-{arm}'
    checkout = bench / arm
    if cache == 'cold':
        # Reset only generated Rstest data in the dedicated benchmark checkout.
        shutil.rmtree(checkout / 'node_modules' / '.cache', ignore_errors=True)
        shutil.rmtree(checkout / '.rstest', ignore_errors=True)
    cmd = [node, 'scripts/run-tests.ts', suite, '--reporters', 'json']
    with path.with_suffix('.json').open('wb') as stdout, path.with_suffix('.err').open('wb') as stderr:
        start = time.perf_counter_ns()
        done = subprocess.run(cmd, cwd=checkout, stdout=stdout, stderr=stderr)
        wall = (time.perf_counter_ns() - start) / 1e9
    out = path.with_suffix('.json').read_text()
    match = re.search(r'(?m)^\{\s*"tool":', out)
    report, _ = json.JSONDecoder().raw_decode(out[match.start():] if match else out.lstrip())
    summary = report['summary']
    record = {'suite': suite, 'cache': cache, 'arm': arm, 'phase': phase, 'round': run, 'wallSeconds': wall,
              'runnerTime': report['durationMs'], 'returncode': done.returncode, 'summary': summary}
    with (log / 'samples.jsonl').open('a') as f:
        print(json.dumps(record), file=f)
    print(f'{suite:12} {phase}{run} {arm:13} {wall:6.3f} s ({summary["passedTests"]}/{summary["tests"]} pass)', flush=True)
    identities = sorted((test['testPath'], test['fullName']) for test in report['tests'])
    if done.returncode or summary['failedTests'] or summary['skippedTests'] or summary['todoTests'] or summary['passedTests'] != suites[suite] or report.get('unhandledErrors') or any(test['status'] not in ('pass', 'passed') for test in report['tests']):
        raise SystemExit(f'Invalid sample: {path}')
    if suite not in reference:
        reference[suite] = identities
    elif identities != reference[suite]:
        raise SystemExit(f'Different test names or files: {path}')
    results.append(record)

for suite in suites:
    if cache == 'warm':
        for idx, order in enumerate(orders[:3], start=1):
            for arm in order:
                sample(suite, arm, 'warm', idx)
    for idx, order in enumerate(orders, start=1):
        for arm in order:
            sample(suite, arm, 'run', idx)

def take(suite, arm):
    return [r['wallSeconds'] for r in results if (r['suite'], r['arm'], r['phase']) == (suite, arm, 'run')]

report = {}
for suite, count in suites.items():
    suite_report = {'cases': count, 'arms': {}, 'comparisons': {}}
    for arm in arms:
        values = take(suite, arm)
        suite_report['arms'][arm] = {'median': statistics.median(values), 'min': min(values), 'max': max(values)}
    for base, head in itertools.combinations(arms, 2):
        b, h = take(suite, base), take(suite, head)
        base_median, head_median = statistics.median(b), statistics.median(h)
        deltas = [x - y for x, y in zip(h, b, strict=True)]
        pct = (head_median / base_median - 1) * 100
        delta = head_median - base_median
        wins = sum(d < 0 for d in deltas)
        losses = sum(d > 0 for d in deltas)
        verdict = 'inconclusive'
        if min(abs(pct) / 5, abs(delta) / .10) >= 1:
            if delta < 0 and wins == len(deltas):
                verdict = 'faster'
            elif delta > 0 and losses == len(deltas):
                verdict = 'slower'
        suite_report['comparisons'][f'{base} → {head}'] = {
            'deltaSeconds': delta, 'deltaPercent': pct, 'pairedWins': wins, 'pairedLosses': losses,
            'pairedMedianDelta': statistics.median(deltas), 'pairedDeltas': deltas, 'verdict': verdict}
    report[suite] = suite_report
(log / 'summary.json').write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n')
print(json.dumps(report, ensure_ascii=False, indent=2), flush=True)
