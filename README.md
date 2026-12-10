# tree-sitter-mach

[Tree-sitter](https://tree-sitter.github.io/tree-sitter/) grammar for the [Mach](https://github.com/briar-systems/mach) programming language.

## Overview

This grammar provides parsing support for Mach source files (`.mach`), enabling:

- **Syntax highlighting** in editors that support Tree-sitter (Zed, Neovim, Helix, Emacs, etc.)
- **Code folding** and **indentation** based on language structure
- **Structural queries** over Mach source code

## Usage

### In Zed

This grammar is consumed by the [mach-zed](https://github.com/briar-systems/mach-zed) extension. You don't need to install it separately — the Zed extension references this repository directly.

### In Neovim

Add the parser to your `nvim-treesitter` configuration:

```lua
local parser_config = require("nvim-treesitter.parsers").get_parser_configs()
parser_config.mach = {
  install_info = {
    url = "https://github.com/briar-systems/mach-tree-sitter",
    files = { "src/parser.c", "src/scanner.c" },
    branch = "main",
  },
  filetype = "mach",
}
```

Then copy the `queries/` directory into your Neovim runtime path under `queries/mach/`.

### In Helix

Add an entry to your `languages.toml`:

```toml
[[language]]
name = "mach"
scope = "source.mach"
file-types = ["mach"]
comment-token = "#"

[[grammar]]
name = "mach"
source = { git = "https://github.com/briar-systems/mach-tree-sitter", rev = "main" }
```

## Development

### Prerequisites

- [Node.js](https://nodejs.org/) (v18+)
- [tree-sitter-cli](https://github.com/tree-sitter/tree-sitter/tree/master/cli)

Install the CLI globally or use the project-local version:

```bash
npm install
```

### Generate the parser

```bash
npm run generate
```

This reads `grammar.js` and produces the C parser source under `src/`.

### Run tests

```bash
npm test
```

Tests are defined in `test/corpus/` as Tree-sitter test files. Each file contains input/output pairs showing the expected parse tree for a given snippet of Mach code.

### Check against the Mach compiler

```bash
npm run conformance
```

This fetches the Mach release pinned in `.mach-version`, parses every `.mach` file outside `test/refuse` (the compiler's deliberately invalid sources), and checks that `intrinsics.js` and the intrinsic lists in `queries/highlights.scm` match the compiler's intrinsic registry. Set `MACH_SRC` to a local Mach checkout to check that tree instead. Bump `.mach-version` with each Mach release. CI runs this on every pull request.

### Parse a file

```bash
npx tree-sitter parse path/to/file.mach
```

### Preview highlighting

```bash
npx tree-sitter highlight path/to/file.mach
```

### The mirl grammar

`mirl/` holds a second grammar, for the text form of [mirl](https://github.com/briar-systems/mirl)'s IR (`.mirl`), as mirl's `doc/ir/text.md` states it. `npm run generate` generates every parser and `npm test` runs every corpus. The mirl corpus is `mirl/test/corpus/`, and its highlight assertions sit beside Mach's in `test/highlight/`, where the CLI picks each file's grammar by its extension. Opcodes are told apart by where they stand, never by a list of rows.

```bash
npm run conformance:mirl
```

This fetches the mirl release pinned in `.mirl-version` and parses every `.mirl` file under its `test/` but `test/ct/driver.mirl`, a template whose `$NAME` holes the harness fills before mirl reads it. Set `MIRL_SRC` to a local mirl checkout to check that tree instead. Bump `.mirl-version` with each mirl release. CI runs this on every pull request.

In Helix, the grammar is the same repository with `subpath = "mirl"`, and its queries are `mirl/queries/`.

### The masc grammar

`masc/` holds a third grammar, for [masc](https://github.com/briar-systems/masc)'s assembly source (`.masc`), as masc's `doc/source.md` and each instruction set's page state it. mach's `--emit asm` writes its listings in it. One grammar reads every set masc reads: the statements of x86, AArch64 and RISC-V, the SPIR-V text and the WebAssembly text. The masc corpus is `masc/test/corpus/`, and its highlight assertions sit in `test/highlight/`. Mnemonics and directives are told apart by where they stand, and registers and operand words such as `qword ptr` and `lsl` by their spelling, never by a list of rows. The scanner reads a `#` as AArch64's immediate where an operand may stand and the value follows it directly, and as a comment anywhere else. It reads a lone `;` as the separator after a statement and as SPIR-V's comment anywhere else.

```bash
npm run conformance:masc
```

This parses the listings under `masc/test/listings/` and fails on any ERROR or MISSING node and on finding no files. Set `MASC_SRC` to a directory of listings, such as a build's `out/`, to check those instead. CI runs this on every pull request. The machine sets' listings are mach's `--emit asm` output. mach writes no listing for wasm32 or SPIR-V, so the SPIR-V files are `masc disassemble` of modules mach built, and the wasm32 files are a module written by hand in masc's text (`source.masc`) and `masc disassemble` of it.

In Helix, the grammar is the same repository with `subpath = "masc"`, and its queries are `masc/queries/`.

## Language Coverage

The grammar covers the full Mach language surface:

| Feature                                                                     | Status |
| --------------------------------------------------------------------------- | ------ |
| Comments (`#`)                                                              | ✅     |
| Imports and re-exports (`use`, `fwd`)                                       | ✅     |
| Flags (`pub`, `ext`), `ext fun` and `ext var`                               | ✅     |
| Bindings (`val`, `var`) and aliases (`def`)                                 | ✅     |
| Handle and ABI types (bodyless `def Name;`)                                 | ✅     |
| Records, unions and tags (`rec`, `uni`, `tag Name: u8 { ... }`)             | ✅     |
| Tag construction (`T.case{...}`, `T[U].case{}`, `T.[c]{...}`)               | ✅     |
| Case tests (`sel place.case`, `sel place.[case]`)                           | ✅     |
| Functions (`fun`), comptime params (`$name`), packs (`va: ...`, `va...`)    | ✅     |
| Control flow (`if`, `or`, `for`, `ret`, `brk`, `cnt`, `fin { }`)            | ✅     |
| Generics (`Type[T]`, `fun name[T]()`, `f[T](x)`)                            | ✅     |
| Pointers (`*T`, `**T`), address-of (`?`), deref (`@`)                       | ✅     |
| Arrays (`[N]T`, `[_]T`), indexing and ranges (`x[i]`, `x[start, n]`)        | ✅     |
| Primitive, wide and vector types (`u1`, `u512`, `f16`, `f32x4`, `ptr`)      | ✅     |
| Type casts (`::` value, `:~` bit reinterpret)                               | ✅     |
| Secret types (`^T`) and declassification (`expr:>T`)                        | ✅     |
| Decorators (`#[name]`, `#[name("arg")]`, `#[gpu.stage("compute")]`)         | ✅     |
| Composite literals (`Type{ ... }`, `[N]T{ ... }`, `f32x4{ ... }`)           | ✅     |
| Strings, including multiline (`\\` lines)                                   | ✅     |
| Inline assembly (`asm x86-64 { ... }`, `#[noreturn] asm`), per dialect      | ✅     |
| Compile-time (`$if`, `$or`, `$each`, `$error`, `$mach.*`, intrinsics)       | ✅     |
| Comptime types (`$pointee_of(T)`, `$discriminant_of(T)`)                    | ✅     |
| Tests (`test name { ... }`)                                                 | ✅     |
| All operators and precedence levels                                         | ✅     |

The grammar tracks Mach 7.4 (compiler v7.4.0, std 10.3.0).

## Project Structure

```
tree-sitter-mach/
├── binding.gyp            # Node binding build configuration
├── bindings/node/         # Node binding and type declarations
├── grammar.js              # Grammar definition
├── queries/
│   ├── highlights.scm      # Syntax highlighting queries
│   └── indents.scm         # Auto-indentation queries
├── test/
│   ├── corpus/             # Parser test cases
│   └── highlight/          # Highlight query assertions
├── package.json
└── README.md
```

## License

[MIT](./LICENSE)
