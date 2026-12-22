/**
 * One line per scenario: PASS or FAIL, and for a failure the reason (the
 * first line of the error). Then a count. Vitest's exit code still decides
 * whether the job fails.
 */
import type { Reporter, TestCase, TestModule } from "vitest/node";

export default class ScenarioReporter implements Reporter {
  private passed = 0;
  private failed = 0;
  private skipped = 0;

  onTestCaseResult(test: TestCase): void {
    const result = test.result();
    const seconds = Math.round((test.diagnostic()?.duration ?? 0) / 1000);
    if (result.state === "passed") {
      this.passed++;
      console.log(`PASS  ${test.name}  (${seconds}s)`);
    } else if (result.state === "failed") {
      this.failed++;
      const reason = (result.errors?.[0]?.message ?? "unknown error")
        .split("\n")[0]!
        .slice(0, 500);
      console.log(`FAIL  ${test.name}  (${seconds}s)\n      reason: ${reason}`);
    } else {
      this.skipped++;
      console.log(`SKIP  ${test.name}`);
    }
  }

  onTestModuleEnd(module: TestModule): void {
    // A failure outside any scenario (beforeAll / afterAll, an import) has
    // no test case of its own: say so, or the job would fail with nothing
    // but "skipped" printed.
    const errors = [
      ...module.errors(),
      ...[...module.children.allSuites()].flatMap((suite) => suite.errors()),
    ];
    for (const error of errors)
      console.log(
        `FAIL  setup / teardown of ${module.moduleId}\n      reason: ${(error.message ?? String(error)).split("\n")[0]}`,
      );
  }

  onTestRunEnd(
    _modules: ReadonlyArray<TestModule>,
    errors: ReadonlyArray<{ message?: string }>,
  ): void {
    for (const e of errors)
      console.log(`FAIL  run error\n      reason: ${e.message ?? String(e)}`);
    console.log(
      `\nE2E payments: ${this.passed} passed, ${this.failed} failed${this.skipped ? `, ${this.skipped} skipped` : ""}`,
    );
  }
}
