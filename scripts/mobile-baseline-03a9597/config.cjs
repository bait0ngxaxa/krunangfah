const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const { mkdirSync } = require("node:fs");
const path = require("node:path");

const baseline = "03a95971e324ff3aeb055b210647141ec054a9bb";
const appOrigin = "http://127.0.0.1:48317";
const cdpOrigin = "http://127.0.0.1:48318";

function baselineOutput() {
    assert.equal(execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim(), baseline,
        "Run from the detached baseline worktree.");
    // Next dev can append its generated guidance to AGENTS.md.
    execFileSync("git", ["diff", "--exit-code", baseline, "--", ".", ":(exclude)AGENTS.md"], { stdio: "ignore" });
    assert(process.env.MOBILE_BASELINE_OUTPUT, "Set MOBILE_BASELINE_OUTPUT to a separate artifact directory.");
    const output = path.resolve(process.env.MOBILE_BASELINE_OUTPUT);
    mkdirSync(output, { recursive: true });
    return output;
}

module.exports = { appOrigin, baseline, baselineOutput, cdpOrigin };
