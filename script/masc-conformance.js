// parses masc listings with the masc grammar: the real listings of mach's
// `--emit asm` kept under masc/test/listings, or every .masc under MASC_SRC
import { execFileSync } from "node:child_process";
import { mkdtempSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";

const root = new URL("..", import.meta.url).pathname;
const dir = process.env.MASC_SRC || join(root, "masc", "test", "listings");

function mascFiles(dir) {
    return readdirSync(dir, { recursive: true, withFileTypes: true })
        .filter((e) => e.isFile() && e.name.endsWith(".masc"))
        .map((e) => join(e.parentPath, e.name));
}

function parseFailures(files) {
    const list = join(mkdtempSync(join(tmpdir(), "masc-paths-")), "paths.txt");
    writeFileSync(list, files.join("\n") + "\n");
    let out;
    try {
        // run in the grammar's directory, so the masc grammar reads every file
        out = execFileSync("tree-sitter", ["parse", "--quiet", "--paths", list], {
            cwd: join(root, "masc"),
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

console.log(`masc listings at ${dir}`);
const files = mascFiles(dir);
if (files.length === 0) {
    console.log(`no .masc files under ${dir}`);
    process.exit(1);
}
const failures = parseFailures(files);
console.log(`parse: ${files.length - failures.length}/${files.length} files clean`);
for (const f of failures) console.log(`  ${f}`);

process.exit(failures.length > 0 ? 1 : 0);
