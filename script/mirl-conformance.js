// parses the corpus of the pinned mirl release with the mirl grammar. MIRL_SRC
// points at a local source tree instead of fetching the release
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";

const root = new URL("..", import.meta.url).pathname;
const version = readFileSync(join(root, ".mirl-version"), "utf8").trim();
// the constant-time driver is a template whose $NAME holes the harness fills
// before mirl reads it, so it is no text mirl reads
const excluded = [join("test", "ct", "driver.mirl")];

function fetchRelease(ver) {
    const dir = mkdtempSync(join(tmpdir(), "mirl-src-"));
    const url = `https://codeload.github.com/briar-systems/mirl/tar.gz/refs/tags/v${ver}`;
    const res = execFileSync("curl", ["-fsSL", "--retry", "3", url], { maxBuffer: 1 << 30 });
    execFileSync("tar", ["-xz", "-C", dir, "--strip-components=1"], { input: res });
    return dir;
}

function mirlFiles(dir) {
    return readdirSync(join(dir, "test"), { recursive: true, withFileTypes: true })
        .filter((e) => e.isFile() && e.name.endsWith(".mirl"))
        .map((e) => join(e.parentPath, e.name));
}

function parseFailures(dir, files) {
    const list = join(mkdtempSync(join(tmpdir(), "mirl-paths-")), "paths.txt");
    writeFileSync(list, files.join("\n") + "\n");
    let out;
    try {
        // run in the grammar's directory, so the mirl grammar reads every file
        out = execFileSync("tree-sitter", ["parse", "--quiet", "--paths", list], {
            cwd: join(root, "mirl"),
            encoding: "utf8",
            maxBuffer: 1 << 28,
        });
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

const dir = process.env.MIRL_SRC || fetchRelease(version);
console.log(`mirl ${process.env.MIRL_SRC ? `source at ${dir}` : `v${version}`}`);

const found = mirlFiles(dir);
const files = found.filter((p) => !excluded.includes(relative(dir, p)));
if (files.length === 0) {
    console.log(`no .mirl files under ${join(dir, "test")}`);
    process.exit(1);
}
const failures = parseFailures(dir, files);
console.log(`parse: ${files.length - failures.length}/${files.length} files clean, ${found.length - files.length} excluded`);
for (const f of failures) console.log(`  ${f}`);

process.exit(failures.length > 0 ? 1 : 0);
