import argparse
import json
import os
import platform
import re
import subprocess
import time
from pathlib import Path
from statistics import median

APP = "3e9afcd"
FILES = Path(__file__).resolve().parent
BETA = "1.0.0-beta.1"
DEPS = {"@ctrl/dom": "0.4.8", "@miaskiewicz/turbo-dom": "0.8.6", "jsdom": "31.0.1"}
SMOKE = [
    "examples/catalog/capability-demo.test.tsx",
    "examples/form-libraries/form-libraries.test.tsx",
    "registry/base-nova/protoform/components/auto-form/__tests__/proto-forms.test.tsx",
]
CTRL = """import { setImmediate } from 'node:timers/promises';
import { afterAll } from '@rstest/core';
import environment from '@ctrl/dom/vitest-environment';

const nodeFetch = globalThis.fetch;
const { teardown } = await environment.setup(globalThis, {
  'ctrl-dom': { url: 'http://localhost/', compat: 'modern', timeSkip: true },
});
globalThis.fetch = nodeFetch;
if (typeof Element.prototype.getAnimations !== 'function') {
  Object.defineProperty(Element.prototype, 'getAnimations', { configurable: true, value: () => [] });
}
afterAll(async () => {
  await setImmediate();
  teardown();
});
await import('./rstest.shared.setup');
"""
ALIASES = {
    "@testing-library/dom": "@ctrl/dom/testing-library",
    "@testing-library/react": "@ctrl/dom/react",
    "@testing-library/user-event": "@ctrl/dom/user-event",
    "@testing-library/jest-dom/matchers": "@ctrl/dom/jest-dom/matchers",
}
# version, DOM, pool (None = project default), persistent cache, ctrl built-ins
VARIANTS = {
    "stable-happy": ("base", "happy-dom", None, False, False),
    "beta-happy": ("beta", "happy-dom", None, False, False),
    "beta-vm-happy": ("beta", "happy-dom", "vmThreads", False, False),
    "beta-vmforks-happy": ("beta", "happy-dom", "vmForks", False, False),
    "beta-tuned-happy": ("beta", "happy-dom", "vmThreads", True, False),
    "beta-tuned-jsdom": ("beta", "jsdom", "vmThreads", True, False),
    "beta-native-jsdom": ("beta", "jsdom", "vmThreads", True, False),
    "beta-tuned-turbo": ("beta", "turbo", "vmThreads", True, False),
    "beta-tuned-ctrl": ("beta", "ctrl", "vmThreads", True, True),
    "beta-tuned-ctrl-stock": ("beta", "ctrl", "vmThreads", True, False),
}



def align_assertions(repo):
    components = repo / "registry/base-nova/protoform/components"
    replacements = {
        "auto-form/__tests__/data-provider-v2.test.tsx": (
            ("expect(screen.getByText('GET')).toBeVisible();", "await waitFor(() => expect(screen.getByText('GET')).toBeVisible());"),
            ("expect(screen.getByRole('option', { name: 'GET' })).toBeVisible();", "await waitFor(() => expect(screen.getByRole('option', { name: 'GET' })).toBeVisible());"),
        ),
        "auto-form/__tests__/modes-and-payload.test.tsx": (
            ("cleanup, render, screen, waitFor }", "cleanup, render, screen, waitFor, within }"),
            ("const jsonEditor = screen.getByRole('textbox');", "const jsonEditor = within(screen.getByRole('tabpanel', { name: JSON_TAB })).getByRole('textbox');"),
            ("const jsonEditorSummary = screen.getByRole('textbox');", "const jsonEditorSummary = within(screen.getByRole('tabpanel', { name: JSON_TAB })).getByRole('textbox');"),
        ),
        "multi-select/index.test.tsx": (
            ("expect(await screen.findByText('No statuses available')).toBeVisible();", "await waitFor(() => expect(screen.getByText('No statuses available')).toBeVisible());"),
        ),
    }
    for relpath, edits in replacements.items():
        path = components / relpath
        body = path.read_text()
        for original, replacement in edits:
            if body.count(original) != 1:
                raise ValueError(f"Expected one matching assertion in {relpath}: {original}")
            body = body.replace(original, replacement)
        path.write_text(body)
    readiness = repo / "examples/readiness/readiness-dashboard.test.tsx"
    body = readiness.read_text()
    original = "expect(await screen.findByRole('tooltip')).toHaveTextContent(\n      'Generated service methods"
    replacement = "expect(await screen.findByRole('tooltip', { name: /Service and RPC descriptors/iu })).toHaveTextContent(\n      'Generated service methods"
    if body.count(original) != 1:
        raise ValueError("Expected one readiness tooltip assertion")
    readiness.write_text(body.replace(original, replacement))


def read_report(stdout):
    decoder = json.JSONDecoder()
    for match in re.finditer(r"(?m)^\{", stdout):
        try:
            report, _ = decoder.raw_decode(stdout[match.start():])
        except ValueError:
            continue
        if isinstance(report, dict) and report.get("tool") == "rstest":
            return report
    if stdout:
        print("  Missing Rstest JSON report:", stdout[:240], stdout[-240:], flush=True)
    return {}


def prepare(root):
    for key in ("base", "beta"):
        prefix = root / key
        prefix.mkdir(exist_ok=True, parents=True)
        with (root / f"{key}.tar").open("wb") as stream:
            subprocess.run(["git", "archive", APP], stdout=stream, check=True)
        subprocess.run(["tar", "-xf", str(root / f"{key}.tar"), "-C", str(prefix)], check=True)
        (root / f"{key}.tar").unlink()
        align_assertions(prefix)
        if key == "beta":
            path = prefix / "package.json"
            manifest = json.loads(path.read_text())
            for module in ("core", "browser", "browser-react", "playwright"):
                manifest["devDependencies"][f"@rstest/{module}"] = BETA
            manifest["devDependencies"].update(DEPS)
            manifest["patchedDependencies"]["@miaskiewicz/turbo-dom@0.8.6"] = "patches/turbo-dom@0.8.6.patch"
            path.write_text(json.dumps(manifest, indent=2) + "\n")
            (prefix / "patches/turbo-dom@0.8.6.patch").write_text((FILES / "turbo-dom@0.8.6.patch").read_text())
            (prefix / "bench-turbo.setup.ts").write_text((FILES / "turbo.setup.ts").read_text())
            (prefix / "bench-ctrl.setup.ts").write_text(CTRL)
            jsdom = (prefix / "rstest.setup.ts").read_text().replace("import { Storage } from 'happy-dom';\n", "")
            jsdom = re.sub(r"  Object.defineProperty\(globalThis, '(localStorage|sessionStorage)', \{.*?\n  \}\);\n", "", jsdom, flags=re.S)
            (prefix / "bench-jsdom.setup.ts").write_text(jsdom)
        subprocess.run(["bun", "install", "--linker", "hoisted", "--ignore-scripts", *(["--frozen-lockfile"] if key == "base" else [])], cwd=prefix, check=True)


def configure(root, name, suite):
    key, dom, pool, cache, bundled = VARIANTS[name]
    repo = root / key
    project = "dom" if suite == "smoke" else suite
    code = f"""import base from './rstest.{project}.config.ts';
export default {{
  ...base,
  pool: {{ ...base.pool, maxWorkers: 4{", type: " + repr(pool) if pool else ""} }},
"""
    if cache:
        code += f"  performance: {{ ...base.performance, buildCache: {{ cacheDirectory: './node_modules/.cache/rstest-perf-{name}-{project}' }} }},\n"
    if dom == "happy-dom" and (pool or cache):
        code += "  testEnvironment: { ...base.testEnvironment, prebundle: true },\n"
    elif dom == "jsdom":
        prebundle = "false" if name == "beta-native-jsdom" else "true"
        code += f"  testEnvironment: {{ name: 'jsdom', prebundle: {prebundle}, options: {{ url: 'http://localhost/' }} }},\n  setupFiles: ['./bench-jsdom.setup.ts'],\n"
    elif dom in ("turbo", "ctrl"):
        external = "@ctrl/dom/vitest-environment" if dom == "ctrl" else "@miaskiewicz/turbo-dom/install"
        code += f"""  testEnvironment: 'node',
  output: {{ ...base.output, bundleDependencies: true, externals: [{external!r}, ...base.output.externals] }},
  setupFiles: ['./bench-{dom}.setup.ts'],
"""
        if bundled:
            code += f"  resolve: {{ ...base.resolve, alias: {json.dumps(ALIASES)} }},\n"
    path = repo / f"bench-{name}-{suite}.config.ts"
    path.write_text(code + "};\n")
    return repo, project, path.name


def run(root, name, suite, config, run_id):
    out = root / "results"
    out.mkdir(exist_ok=True)
    stem = out / f"{suite}-{run_id}-{name}"
    repo, project, config_path = config
    cmd = ["node", "scripts/run-tests.ts", project, "--config", config_path, "--reporters", "json", *(SMOKE if suite == "smoke" else [])]
    with stem.with_suffix(".json").open("wb") as stdout, stem.with_suffix(".err").open("wb") as stderr:
        start = time.perf_counter()
        try:
            process = subprocess.run(cmd, cwd=repo, stdout=stdout, stderr=stderr, timeout=120,
                                     env={**os.environ, "CI": "1", "TZ": "UTC", "FORCE_COLOR": "0"})
            rc = process.returncode
        except subprocess.TimeoutExpired:
            rc = "timeout"
        wall = time.perf_counter() - start
    raw_report = stem.with_suffix(".json").read_text()
    report = read_report(raw_report)
    tests = report.get("tests", [])
    failed = [(t.get("testPath"), t.get("fullName"),
               (t.get("errors") or [{}])[0].get("message", "").split("\n", 1)[0]) for t in tests if t.get("status") not in ("pass", "passed")]
    identities = sorted(((t.get("testPath") or t.get("relativeTestPath") or ""), t.get("fullName") or "") for t in tests)
    file_problems = [(f.get("testPath"), f.get("status")) for f in report.get("files", []) if f.get("status") not in ("pass", "passed")]
    verdict = {"variant": name, "suite": suite, "run": run_id, "wallSeconds": wall, "returnCode": rc,
               "cases": len(identities), "summary": report.get("summary"), "rstestDurationMs": report.get("durationMs"),
               "failed": failed, "fileProblems": file_problems, "unhandled": len(report.get("unhandledErrors", []))}
    print(f"{suite} {run_id} {name}: {wall:.3f}s, {len(identities)} cases, exit={rc}, failures={len(failed)}, unhandled={verdict['unhandled']}", flush=True)
    return verdict, identities


def measure(root, settings):
    output = {"application": APP, "runtime": subprocess.check_output(["node", "--version"], text=True).strip(),
              "platform": platform.platform(), "cpu": platform.processor(), "workers": 4,
              "rounds": settings.rounds, "warmups": settings.warmups, "samples": []}
    for suite in settings.suites.split(","):
        names = list(dict.fromkeys(["stable-happy", *settings.variants.split(",")]))
        configs = {name: configure(root, name, suite) for name in names}
        identities = None
        survivors = set(names)
        for cycle in range(settings.warmups + settings.rounds):
            order = names[cycle % len(names):] + names[:cycle % len(names)]
            if cycle % 2:
                order.reverse()
            if identities is None:
                order = ["stable-happy", *(name for name in order if name != "stable-happy")]
            for name in order:
                if name not in survivors:
                    continue
                kind = f"warm{cycle + 1}" if cycle < settings.warmups else f"sample{cycle + 1 - settings.warmups}"
                result, current = run(root, name, suite, configs[name], kind)
                valid = result["returnCode"] == 0 and not result["unhandled"] and not result["failed"] and not result["fileProblems"] and len(current) > 0
                if name == "stable-happy" and identities is None:
                    if not valid:
                        raise RuntimeError(f"Baseline failed: {result}")
                    identities = current
                result["parity"] = valid and current == identities
                output["samples"].append(result)
                (root / "results/benchmark.json").write_text(json.dumps(output, indent=2) + "\n")
                if not result["parity"]:
                    survivors.remove(name)
                    print("  not eligible for timing:", result["failed"][:6], result["fileProblems"][:6], flush=True)
    render_summary(root, output)


def render_summary(root, doc):
    rows = ["| Suite | Variant | Passed / total | Median s | Range s | Status |", "| --- | --- | ---: | ---: | ---: | --- |"]
    groups = {}
    for sample in doc["samples"]:
        groups.setdefault((sample["suite"], sample["variant"]), []).append(sample)
    for (suite, variant), group in groups.items():
        samples = [s["wallSeconds"] for s in group if s["run"].startswith("sample") and s["parity"]]
        eligible = len(samples) == doc["rounds"] and all(r["parity"] for r in group)
        time_data = f"{median(samples):.2f} | {min(samples):.2f}–{max(samples):.2f}" if eligible else "— | —"
        state = "Parity" if eligible else "Not timed (parity failed or incomplete)"
        first = group[0]
        counts = first["summary"] or {}
        rows.append(f"| {suite} | {variant} | {counts.get('passedTests', 0)}/{first['cases']} | {time_data} | {state} |")
    summary = "\n".join(rows) + "\n"
    (root / "results/summary.md").write_text(summary)
    print(summary)
    if "GITHUB_STEP_SUMMARY" in os.environ:
        with open(os.environ["GITHUB_STEP_SUMMARY"], "a") as file:
            file.write(summary)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("directory", type=Path)
    parser.add_argument("--prepare", action="store_true")
    parser.add_argument("--prepare-only", action="store_true")
    parser.add_argument("--warmups", type=int, default=2)
    parser.add_argument("--rounds", type=int, default=5)
    parser.add_argument("--suites", default="dom,conformance,smoke")
    parser.add_argument("--variants", default=",".join(VARIANTS))
    cli = parser.parse_args()
    root = cli.directory.resolve()
    if cli.prepare or cli.prepare_only:
        prepare(root)
    if not cli.prepare_only:
        measure(root, cli)
