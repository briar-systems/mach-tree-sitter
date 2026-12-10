/// <reference types="tree-sitter-cli/dsl" />
// @ts-check

// masc's assembly source, as masc's doc/source.md and each set's page state
// it. one grammar reads every set: the machine sets' statements (x86, aarch64,
// risc-v), the spir-v text's instructions and the webassembly text's module.
// mnemonics, directives and registers are told apart by position and
// spelling, never by a list of rows, since the rows are generated per set and
// change between versions of masc

const NAME = /[A-Za-z_.$][A-Za-z0-9_.$]*/;

// x86's prefixes, written as words before the mnemonic (masc's doc/x86.md)
const PREFIXES = ["lock", "rep", "repe", "repz", "repne", "repnz", "addr16", "addr32"];

const commaSep1 = (rule) => seq(rule, repeat(seq(",", rule)));

// the binary and unary operators of an expression, and the joints of an operand
const OPERATORS = [
    "+", "-", "*", "/", "%", "<<", ">>", "|", "&", "^", "~",
    "==", "!=", "<>", "<", ">", "<=", ">=", "&&", "||", "=",
];

export default grammar({
    name: "masc",

    // `comment` covers every set's comments: `#` on x86 and risc-v, `//` on
    // aarch64, `/* */` on the machine sets, `;` on spir-v and `;;` and `(; ;)`
    // on webassembly. the scanner tells a `#` comment from aarch64's immediate
    // and a `;` comment from the machine sets' separator by position, and
    // reads a string's text itself, so no comment opens inside a string
    externals: ($) => [$.comment, $._hash, $._separator, $._string_content, $._error_sentinel],

    extras: ($) => [/[ \t\r\f]/, $.comment],

    word: ($) => $.identifier,

    rules: {
        // a line of statements ends at its newline, the last one perhaps at the
        // end of the text
        source_file: ($) => seq(repeat(choice($._newline, seq($._line, $._newline), $.module)), optional($._line)),

        _newline: (_) => /\n/,

        // statements on one line, apart by the set's separator
        _line: ($) => seq($._statement, repeat(seq($._separator, optional($._statement)))),

        _statement: ($) => choice(seq($.label, optional($._statement)), $.directive, $.instruction),

        // `name:`, `"odd name":`, `.Ltmp0:` and the numbered `1:`
        label: ($) =>
            seq(
                field("name", choice($.identifier, alias($._directive_name, $.identifier), $.string, $.integer)),
                token.immediate(":"),
            ),

        directive: ($) => seq(field("name", alias($._directive_name, $.identifier)), optional($.operands)),

        // a name after a dot at a statement's head is a directive's, unless a
        // colon makes it a label
        _directive_name: (_) => token(prec(1, /\.[A-Za-z_][A-Za-z0-9_.$]*/)),

        // `mov rax, 1`, `{vex3} vaddps ...`, `lock add ...` and spir-v's
        // `%r = OpTypeInt 32 0`
        instruction: ($) =>
            seq(
                optional(seq(field("result", $.id), "=")),
                repeat($.form),
                repeat($.prefix),
                field("mnemonic", $.identifier),
                optional($.operands),
            ),

        // an encoding form chosen before the mnemonic, as `{vex3}`, `{disp32}`,
        // `{store}` or `{nf}`
        form: ($) => seq("{", $.identifier, "}"),

        prefix: (_) => choice(...PREFIXES),

        operands: ($) => commaSep1($.operand),

        // an operand is a run of terms: `qword ptr fs:[rax + 8]`, `x1, lsl #12`,
        // `%lo(sym)(a1)`, `zmm0 {k1}{z}`, `[x0, #8]!` or a spir-v operand list
        operand: ($) => seq($._lead, repeat(choice($._lead, ":", "!"))),

        _lead: ($) =>
            choice(
                $._atom,
                $.immediate,
                $.memory,
                $.braces,
                $.group,
                $.relocation,
                $.type_tag,
                $.broadcast,
                ...OPERATORS,
            ),

        _atom: ($) => choice($.identifier, $.id, $.integer, $.float, $.numbered_label, $.string, $.character),

        // aarch64's `#1`, `#-1.25`, `#:lo12:sym`
        immediate: ($) =>
            prec.right(
                seq(
                    alias($._hash, "#"),
                    optional(choice("-", "+", "~")),
                    choice($._atom, $.group, seq($.relocation, $.identifier)),
                ),
            ),

        memory: ($) => seq("[", repeat(choice($._lead, ":", "!", ",")), "]"),

        braces: ($) => seq("{", repeat(choice($._lead, ":", "!", ",")), "}"),

        group: ($) => seq("(", repeat(choice($._lead, ":", "!", ",")), ")"),

        // aarch64's colon specifiers, as `:lo12:` and `:got:`
        relocation: (_) => token(/:[A-Za-z_][A-Za-z0-9_]*:/),

        // `@function`, `@progbits`, and x86's `sym@PLT` specifiers
        type_tag: (_) => token(/@[A-Za-z_][A-Za-z0-9_]*/),

        // avx-512's embedded broadcast, as `{1to8}`
        broadcast: (_) => token(/[0-9]+to[0-9]+/),

        // spir-v's ids, `%1` and `%main`, and risc-v's specifiers, as `%hi`
        id: (_) => token(/%[A-Za-z0-9_.$]+/),

        identifier: (_) => NAME,

        // digits then `b` or `f`, the nearest numbered label back or forward
        numbered_label: (_) => token(/[0-9]+[bf]/),

        integer: (_) => token(choice(/0[xX][0-9A-Fa-f_]+/, /0[bB][01_]+/, /0[oO][0-7_]+/, /[0-9][0-9_]*/)),

        float: (_) =>
            token(
                choice(
                    /[0-9]+\.[0-9]+([eE][+-]?[0-9]+)?/,
                    /[0-9]+[eE][+-]?[0-9]+/,
                    /0[xX][0-9A-Fa-f]+(\.[0-9A-Fa-f]*)?[pP][+-]?[0-9]+/,
                ),
            ),

        string: ($) =>
            seq('"', repeat(choice($._string_content, $.escape_sequence)), token.immediate('"')),

        escape_sequence: (_) => token.immediate(/\\(x[0-9A-Fa-f]+|[0-7]{1,3}|[0-9A-Fa-f]{2}|.)/),

        // `'a'` and `'\n'`, a character's byte
        character: (_) => token(/'(\\([0-7]{1,3}|.)|[^\\'\n])'?/),

        // the webassembly text: `(module ...)` or its fields alone, each a
        // list whose head names what it is
        module: ($) => $.list,

        list: ($) =>
            seq(
                "(",
                field("head", $.identifier),
                repeat(choice($.list, $._atom, $._newline, "-", "+", "=", ":")),
                ")",
            ),
    },
});
