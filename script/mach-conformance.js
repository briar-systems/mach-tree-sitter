// parses the pinned mach release with this grammar and checks the intrinsic
// lists, and the highlight query's, against the compiler's registry. MACH_SRC
// points at a local source tree instead of fetching the release
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative, sep } from "node:path";
import { INTRINSICS, TYPE_OPERAND_INTRINSICS } from "../intrinsics.js";

const root = new URL("..", import.meta.url).pathname;
const version = readFileSync(join(root, ".mach-version"), "utf8").trim();
// the refuse cases are deliberately invalid source
const excluded = [join("test", "refuse") + sep];

function fetchRelease(ver) {
    const dir = mkdtempSync(join(tmpdir(), "mach-src-"));
    const url = `https://codeload.github.com/briar-systems/mach/tar.gz/refs/tags/v${ver}`;
    const res = execFileSync("curl", ["-fsSL", "--retry", "3", url], { maxBuffer: 1 << 30 });
    execFileSync("tar", ["-xz", "-C", dir, "--strip-components=1"], { input: res });
    return dir;
}

function machFiles(dir) {
    return readdirSync(dir, { recursive: true, withFileTypes: true })
        .filter((e) => e.isFile() && e.name.endsWith(".mach"))
        .map((e) => join(e.parentPath, e.name))
        .filter((p) => !excluded.some((x) => relative(dir, p).startsWith(x)));
}

function parseFailures(dir, files) {
    const list = join(mkdtempSync(join(tmpdir(), "mach-paths-")), "paths.txt");
    writeFileSync(list, files.join("\n") + "\n");
    let out;
    try {
        out = execFileSync("tree-sitter", ["parse", "--quiet", "--paths", list], { encoding: "utf8", maxBuffer: 1 << 28 });
    } catch (e) {
        // the cli exits non-zero when any file has an error node
        out = e.stdout ?? "";
        if (!out) throw e;
    }
    return out
        .split("\n")
        .filter((l) => /\((ERROR|MISSING)\b/.test(l))
        .map((l) => relative(dir, l.split(/\s+/)[0]) + "  " + l.slice(l.lastIndexOf("(")));
}

// the rows of the compiler's intrinsic registry, in order
function compilerIntrinsics(dir) {
    const path = join(dir, "src", "front", "comptime", "intrinsic.mach");
    const rows = [...readFileSync(path, "utf8").matchAll(/Row\{[^}]*\bname:\s*"([^"]+)"[^}]*\btype_operand:\s*(true|false)[^}]*\}/g)]
        .map((m) => ({ name: m[1], typeOperand: m[2] === "true" }));
    if (rows.length === 0) throw new Error(`no intrinsic rows in ${relative(dir, path)}`);
    return rows;
}

// the names the highlight query captures as intrinsics
function highlightIntrinsics() {
    const text = readFileSync(join(root, "queries", "highlights.scm"), "utf8");
    const lists = [...text.matchAll(/#(?:not-)?any-of\? @(?:function|variable)\.builtin((?:\s+"[^"]+")+)\)/g)]
        .map((m) => [...m[1].matchAll(/"([^"]+)"/g)].map((n) => n[1]));
    if (lists.length === 0) throw new Error("highlights.scm captures no intrinsic list");
    return lists;
}

// whether two lists hold the same names in the same order, reporting the difference
function compare(label, compiler, grammar) {
    console.log(`${label}: ${compiler.length} in compiler, ${grammar.length} here`);
    const missing = compiler.filter((n) => !grammar.includes(n));
    const extra = grammar.filter((n) => !compiler.includes(n));
    if (missing.length) console.log(`  missing: ${missing.join(", ")}`);
    if (extra.length) console.log(`  not in the compiler: ${extra.join(", ")}`);
    const ordered = missing.length === 0 && extra.length === 0 && compiler.every((n, i) => grammar[i] === n);
    if (!ordered && missing.length === 0 && extra.length === 0) console.log("  order differs from the compiler's");
    return ordered;
}

const dir = process.env.MACH_SRC || fetchRelease(version);
console.log(`mach ${process.env.MACH_SRC ? `source at ${dir}` : `v${version}`}`);
let failed = false;

const files = machFiles(dir);
const failures = parseFailures(dir, files);
console.log(`parse: ${files.length - failures.length}/${files.length} files clean`);
for (const f of failures) console.log(`  ${f}`);
failed ||= failures.length > 0;

const rows = compilerIntrinsics(dir);
const all = rows.map((r) => r.name);
failed ||= !compare("intrinsics", all, INTRINSICS);
failed ||= !compare("type-operand intrinsics", rows.filter((r) => r.typeOperand).map((r) => r.name), TYPE_OPERAND_INTRINSICS);
for (const list of highlightIntrinsics()) failed ||= !compare("highlights.scm intrinsics", all, list);

process.exit(failed ? 1 : 0);
