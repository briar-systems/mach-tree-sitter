/// <reference types="tree-sitter-cli/dsl" />
// @ts-check

import { TYPE_CONSTRUCTORS, TYPE_OPERAND_INTRINSICS } from "./intrinsics.js";

// binding powers of mach's binary operators (token.infix_precedence), lowest first
const PREC = {
    ASSIGNMENT: 1,
    LOGICAL_OR: 2,
    LOGICAL_AND: 3,
    BITWISE_OR: 4,
    BITWISE_XOR: 5,
    BITWISE_AND: 6,
    EQUALITY: 7,
    COMPARISON: 8,
    SHIFT: 9,
    TERM: 10,
    FACTOR: 11,
    UNARY: 12,
    POSTFIX: 13,
    PRIMARY: 14,
};

// a numeric suffix as the lexer scans it: a width letter and digits (42i64,
// 0xFFu32, 3.0f32). the width is checked later, not lexed
const INT_SUFFIX = /[uif][0-9]*/;
const FLOAT_SUFFIX = /f[0-9]*/;

const TYPE_OPERAND_INTRINSIC = choice(...TYPE_OPERAND_INTRINSICS);
const TYPE_CONSTRUCTOR = choice(...TYPE_CONSTRUCTORS);

export default grammar({
    name: "mach",

    extras: ($) => [/\s/, $.comment],

    // asm_head and asm_body are the raw-text tokens of an inline-assembly
    // block. _error_sentinel is never in the grammar: the scanner sees it valid
    // only during error recovery, where it declines
    externals: ($) => [$.asm_head, $.asm_body, $._error_sentinel],

    conflicts: ($) => [
        // a `$` after a comptime-if block: continue the chain or start anew
        [$.comptime_if_declaration],
        [$.comptime_if_statement],
        // an identifier is both a value atom and a type name
        [$._primary_expression, $.type_identifier],
        // identifier `[` forks between index, generic call, and qualified type
        [$._primary_expression, $.generic_type, $.type_identifier],
        // identifier `[` in type position: generic_type or end of type_identifier
        [$.generic_type, $.type_identifier],
        // rec/uni `{` is a field block (type) or an initializer list (literal)
        [$.field_declaration_list, $.initializer_list],
        // function type optional return-type lookahead
        [$.function_type],
        // a dotted head before `{` is one type path or a type plus a tag case;
        // the two are not distinguishable syntactically, so the plain dotted
        // form stays a typed_literal and tag_literal wins only where a
        // generic head or a `.[desc]` makes the case segment unambiguous
        [$.type_identifier],
        // `rec {` / `uni {` before a block: a literal or an identifier so named
        [$.record_literal, $._keyword_identifier],
        [$.union_literal, $._keyword_identifier],
    ],

    word: ($) => $.identifier,

    rules: {
        source_file: ($) => repeat($._declaration),

        // `#` is a line comment except when immediately followed by `[`, which
        // opens a decorator
        comment: ($) => token(/#([^\[\r\n][^\r\n]*)?/),

        // #[name] or #[name(args)]; a dotted name (`gpu.storage`) is one name
        // only where nothing stands between its words, so it is one token
        decorator: ($) =>
            seq(
                "#[",
                field("name", alias(token(/[a-zA-Z_][a-zA-Z0-9_]*(\.[a-zA-Z_][a-zA-Z0-9_]*)*/), $.identifier)),
                optional(
                    seq(
                        "(",
                        optional(seq(sep1($._expression, ","), optional(","))),
                        ")",
                    ),
                ),
                "]",
            ),

        _declaration: ($) =>
            choice(
                $.use_declaration,
                $.forward_declaration,
                $.type_alias_declaration,
                $.record_declaration,
                $.union_declaration,
                $.tag_declaration,
                $.value_declaration,
                $.variable_declaration,
                $.function_declaration,
                $.test_declaration,
                $.comptime_if_declaration,
                $.comptime_directive,
            ),

        // pub / ext flags, any order, any count
        modifiers: ($) => repeat1(choice("pub", "ext")),

        // [decorator...] [flags] use [alias:] module.path;
        use_declaration: ($) =>
            seq(
                repeat($.decorator),
                optional($.modifiers),
                "use",
                optional(seq(field("alias", $.identifier), ":")),
                field("path", $.module_path),
                ";",
            ),

        // [decorator...] fwd [alias:] module.path;  (a re-export, always public)
        forward_declaration: ($) =>
            seq(
                repeat($.decorator),
                "fwd",
                optional(seq(field("alias", $.identifier), ":")),
                field("path", $.module_path),
                ";",
            ),

        module_path: ($) => sep1($.identifier, "."),

        // [decorator...] [flags] def Alias: type;
        // a bodyless `def Name;` declares a handle or abi type
        type_alias_declaration: ($) =>
            seq(
                repeat($.decorator),
                optional($.modifiers),
                "def",
                field("name", $.identifier),
                optional(seq(":", field("type", $._type))),
                ";",
            ),

        // [decorator...] [flags] rec Name[T, U] { field: type; ... }
        record_declaration: ($) =>
            seq(
                repeat($.decorator),
                optional($.modifiers),
                "rec",
                field("name", $.identifier),
                optional($.type_parameters),
                $.field_declaration_list,
            ),

        // [decorator...] [flags] uni Name[T, U] { variant: type; ... }
        union_declaration: ($) =>
            seq(
                repeat($.decorator),
                optional($.modifiers),
                "uni",
                field("name", $.identifier),
                optional($.type_parameters),
                $.field_declaration_list,
            ),

        // [decorator...] [flags] tag Name[T]: discriminator { case; case: payload; }
        tag_declaration: ($) =>
            seq(
                repeat($.decorator),
                optional($.modifiers),
                "tag",
                field("name", $.identifier),
                optional($.type_parameters),
                ":",
                field("discriminator", $._type),
                $.tag_case_list,
            ),

        tag_case_list: ($) => seq("{", repeat($.tag_case), "}"),

        // [decorator...] name [: payload];
        tag_case: ($) =>
            seq(
                repeat($.decorator),
                field("name", $.identifier),
                optional(seq(":", field("payload", $._type))),
                ";",
            ),

        field_declaration_list: ($) =>
            seq("{", repeat($.field_declaration), "}"),

        field_declaration: ($) =>
            seq(
                field("name", $.identifier),
                ":",
                field("type", $._type),
                ";",
            ),

        type_parameters: ($) =>
            seq("[", optional(seq(sep1($.identifier, ","), optional(","))), "]"),

        // [decorator...] [flags] val name: type [= expr];
        value_declaration: ($) =>
            seq(repeat($.decorator), optional($.modifiers), $._value_binding),

        // [decorator...] [flags] var name: type [= expr];
        variable_declaration: ($) =>
            seq(repeat($.decorator), optional($.modifiers), $._variable_binding),

        // a local binding takes neither decorators nor flags
        local_value_declaration: ($) => $._value_binding,

        local_variable_declaration: ($) => $._variable_binding,

        _value_binding: ($) =>
            seq(
                "val",
                field("name", $.identifier),
                ":",
                field("type", $._type),
                optional(seq("=", field("value", $._expression))),
                ";",
            ),

        _variable_binding: ($) =>
            seq(
                "var",
                field("name", $.identifier),
                ":",
                field("type", $._type),
                optional(seq("=", field("value", $._expression))),
                ";",
            ),

        // [decorator...] [flags] fun name[T](params) [return_type] (block | ;)
        function_declaration: ($) =>
            seq(
                repeat($.decorator),
                optional($.modifiers),
                "fun",
                field("name", $.identifier),
                optional($.type_parameters),
                $.parameter_list,
                optional(field("return_type", $._type)),
                choice($.block, ";"),
            ),

        // a pack ends the list and may take a trailing comma; a c-variadic
        // `...` follows at least one fixed parameter
        parameter_list: ($) =>
            seq(
                "(",
                optional(
                    choice(
                        $.pack_parameter,
                        seq(
                            sep1($.parameter, ","),
                            optional(
                                seq(
                                    ",",
                                    optional(choice($.variadic_parameter, seq($.pack_parameter, optional(",")))),
                                ),
                            ),
                        ),
                    ),
                ),
                ")",
            ),

        // a leading `$` marks a comptime value parameter
        parameter: ($) =>
            seq(
                optional(field("comptime", "$")),
                field("name", $.identifier),
                ":",
                field("type", $._type),
            ),

        // the c-variadic marker, a trailing bare `...`
        variadic_parameter: ($) => "...",

        // a comptime variadic pack: name: ...
        pack_parameter: ($) =>
            seq(field("name", $.identifier), ":", "..."),

        // [decorator...] [flags] test name { body }
        test_declaration: ($) =>
            seq(
                repeat($.decorator),
                optional($.modifiers),
                "test",
                field("name", $.identifier),
                $.block,
            ),

        // declaration scope: $if (cond) { decls } $or (cond) { decls } $or { decls }
        comptime_if_declaration: ($) =>
            seq(
                "$",
                "if",
                "(",
                field("condition", $._expression),
                ")",
                $.declaration_block,
                repeat($.comptime_or_declaration_clause),
            ),

        comptime_or_declaration_clause: ($) =>
            choice(
                seq(
                    "$",
                    "or",
                    "(",
                    field("condition", $._expression),
                    ")",
                    $.declaration_block,
                ),
                seq("$", "or", $.declaration_block),
            ),

        declaration_block: ($) => seq("{", repeat($._declaration), "}"),

        // a comptime directive at declaration scope, as `$error("msg");`
        comptime_directive: ($) => seq($._expression, ";"),

        // statement scope: $if (cond) { stmts } $or (cond) { stmts } $or { stmts }
        comptime_if_statement: ($) =>
            seq(
                "$",
                "if",
                "(",
                field("condition", $._expression),
                ")",
                $.block,
                repeat($.comptime_or_clause),
            ),

        comptime_or_clause: ($) =>
            choice(
                seq(
                    "$",
                    "or",
                    "(",
                    field("condition", $._expression),
                    ")",
                    $.block,
                ),
                seq("$", "or", $.block),
            ),

        // $each iterator in iterable { body }: a comptime unroll over a pack,
        // $fields(T), $cases(T) or a constant array
        comptime_each_statement: ($) =>
            seq(
                "$",
                "each",
                field("iterator", $.identifier),
                "in",
                field("iterable", $._expression),
                $.block,
            ),

        block: ($) => seq("{", repeat($._statement), "}"),

        _statement: ($) =>
            choice(
                alias($.local_value_declaration, $.value_declaration),
                alias($.local_variable_declaration, $.variable_declaration),
                $.if_statement,
                $.for_statement,
                $.return_statement,
                $.break_statement,
                $.continue_statement,
                $.fin_statement,
                $.asm_statement,
                $.comptime_if_statement,
                $.comptime_each_statement,
                $.block,
                $.expression_statement,
            ),

        expression_statement: ($) => prec.right(-1, seq($._expression, ";")),

        // if (cond) { body } [or (cond) { body }]* [or { body }]
        if_statement: ($) =>
            seq(
                "if",
                "(",
                field("condition", $._expression),
                ")",
                $.block,
                repeat($.or_clause),
            ),

        or_clause: ($) =>
            choice(
                seq("or", "(", field("condition", $._expression), ")", $.block),
                seq("or", $.block),
            ),

        // for [(cond)] { body }
        for_statement: ($) =>
            seq(
                "for",
                optional(seq("(", field("condition", $._expression), ")")),
                $.block,
            ),

        return_statement: ($) => seq("ret", optional($._expression), ";"),

        // `brk;` and `cnt;` are statements only when followed by `;`; the
        // precedence takes the keyword over an identifier named brk or cnt
        break_statement: ($) => prec(1, seq("brk", ";")),

        continue_statement: ($) => prec(1, seq("cnt", ";")),

        // fin { body }: runs the block when the enclosing block exits
        fin_statement: ($) => seq("fin", $.block),

        // [#[noreturn]] asm <selection> { raw assembly }: the head is masc's
        // selection, raw text to the `{` on its line, and the body is raw text
        // brace-balanced in the head's dialect
        asm_statement: ($) =>
            seq(
                repeat($.decorator),
                "asm",
                field("head", $.asm_head),
                "{",
                optional(field("body", $.asm_body)),
                "}",
            ),

        _expression: ($) =>
            choice(
                $.assignment_expression,
                $.binary_expression,
                $.unary_expression,
                $.sel_expression,
                $.cast_expression,
                $.secret_strip_expression,
                $.typed_literal,
                $.tag_literal,
                $.array_literal,
                $.record_literal,
                $.union_literal,
                $._postfix_expression,
            ),

        // call, index, field access, projection, and pack spread form a single
        // left-recursive chain so the LR parser keeps `[ ( . .[` as valid shifts
        _postfix_expression: ($) =>
            choice(
                $.call_expression,
                $.index_expression,
                $.field_expression,
                $.projection_expression,
                $.pack_spread_expression,
                $.parenthesized_expression,
                $._primary_expression,
            ),

        _primary_expression: ($) =>
            choice(
                $.identifier,
                $._keyword_identifier,
                $.comptime_identifier,
                $.integer_literal,
                $.float_literal,
                $.char_literal,
                $.string_literal,
                $.nil_literal,
            ),

        // $name: an intrinsic's callee or the head of a comptime read
        // ($mach.build.sys, $project.version)
        comptime_identifier: ($) => seq("$", field("name", $.identifier)),

        // a = b  (right-associative)
        assignment_expression: ($) =>
            prec.right(
                PREC.ASSIGNMENT,
                seq(
                    field("left", $._expression),
                    "=",
                    field("right", $._expression),
                ),
            ),

        binary_expression: ($) => {
            const table = [
                [PREC.LOGICAL_OR, "||"],
                [PREC.LOGICAL_AND, "&&"],
                [PREC.BITWISE_OR, "|"],
                [PREC.BITWISE_XOR, "^"],
                [PREC.BITWISE_AND, "&"],
                [PREC.EQUALITY, choice("==", "!=")],
                [PREC.COMPARISON, choice("<", ">", "<=", ">=")],
                [PREC.SHIFT, choice("<<", ">>")],
                [PREC.TERM, choice("+", "-")],
                [PREC.FACTOR, choice("*", "/", "%")],
            ];

            return choice(
                ...table.map(([prec_level, operator]) =>
                    prec.left(
                        prec_level,
                        seq(
                            field("left", $._expression),
                            field("operator", operator),
                            field("right", $._expression),
                        ),
                    ),
                ),
            );
        },

        // -x, !x, ~x, ?x (address-of), @x (dereference)
        unary_expression: ($) =>
            prec(
                PREC.UNARY,
                seq(
                    field("operator", choice("-", "!", "~", "?", "@")),
                    field("operand", $._expression),
                ),
            ),

        // expr::type (value conversion) or expr:~type (bit reinterpret)
        cast_expression: ($) =>
            prec.left(
                PREC.POSTFIX,
                seq(
                    field("value", $._expression),
                    field("operator", choice("::", ":~")),
                    field("type", $._type),
                ),
            ),

        // sel place.case / sel place.[case]: a case test, binding tighter than
        // every binary operator and looser than postfix
        sel_expression: ($) =>
            prec(PREC.UNARY, seq("sel", field("operand", $._expression))),

        // expr:>type declassifies a secret, always naming its public result type
        secret_strip_expression: ($) =>
            prec.left(
                PREC.POSTFIX,
                seq(
                    field("value", $._expression),
                    field("operator", ":>"),
                    field("type", $._type),
                ),
            ),

        // expr(args) or expr[types](args); `x[a, b](args)` also reads as a
        // range index called, and like the compiler the generic call wins. an
        // intrinsic that takes a type reads its first argument as a type
        call_expression: ($) =>
            choice(
                prec.left(
                    PREC.POSTFIX,
                    seq(
                        field("function", $._postfix_expression),
                        optional(prec.dynamic(1, $.type_arguments)),
                        field("arguments", $.argument_list),
                    ),
                ),
                prec.left(
                    PREC.POSTFIX,
                    seq(
                        field("function", alias($._type_operand_intrinsic, $.comptime_identifier)),
                        field("arguments", alias($._type_operand_argument_list, $.argument_list)),
                    ),
                ),
            ),

        _type_operand_intrinsic: ($) =>
            seq("$", field("name", alias(TYPE_OPERAND_INTRINSIC, $.identifier))),

        _type_operand_argument_list: ($) =>
            seq(
                "(",
                field("type", $._type),
                repeat(seq(",", $._expression)),
                optional(","),
                ")",
            ),

        type_arguments: ($) =>
            seq("[", optional(seq(sep1($._type, ","), optional(","))), "]"),

        argument_list: ($) =>
            seq(
                "(",
                optional(seq(sep1($._expression, ","), optional(","))),
                ")",
            ),

        // expr[index] or expr[index, count], a range of count elements
        index_expression: ($) =>
            prec.left(
                PREC.POSTFIX,
                seq(
                    field("object", $._postfix_expression),
                    "[",
                    field("index", $._expression),
                    optional(seq(",", field("count", $._expression))),
                    "]",
                ),
            ),

        // expr.field
        field_expression: ($) =>
            prec.left(
                PREC.POSTFIX,
                seq(
                    field("object", $._postfix_expression),
                    ".",
                    field("field", $.identifier),
                ),
            ),

        // v.[f]: comptime field projection; `.` then `[` tells it from a member
        projection_expression: ($) =>
            prec.left(
                PREC.POSTFIX,
                seq(
                    field("object", $._postfix_expression),
                    ".",
                    "[",
                    field("index", $._expression),
                    "]",
                ),
            ),

        // expr...: a pack spread, the trailing argument of a pack-tailed call
        pack_spread_expression: ($) =>
            prec.left(
                PREC.POSTFIX,
                seq(field("pack", $._postfix_expression), "..."),
            ),

        parenthesized_expression: ($) => seq("(", $._expression, ")"),

        // Name{...}, module.Name{...}, Name[T]{...}, or a vector f32x4{...}
        typed_literal: ($) =>
            prec.dynamic(
                1,
                seq(
                    field("type", choice($.type_identifier, $.generic_type)),
                    $.initializer_list,
                ),
            ),

        // Type.case{...}, Type[T].case{...}, or T.[descriptor]{...}
        tag_literal: ($) =>
            prec.dynamic(
                0,
                seq(
                    field("type", choice($.type_identifier, $.generic_type)),
                    ".",
                    choice(
                        field("case", $.identifier),
                        seq("[", field("case_descriptor", $._expression), "]"),
                    ),
                    $.initializer_list,
                ),
            ),

        // [N]Type{ values } or [_]Type{ values }
        array_literal: ($) =>
            prec.dynamic(2, seq($.array_type, $.initializer_list)),

        // rec { field: value, ... }: an anonymous record literal
        record_literal: ($) =>
            prec.dynamic(
                1,
                seq(
                    "rec",
                    choice(
                        seq($.field_declaration_list, $.initializer_list),
                        $.initializer_list,
                    ),
                ),
            ),

        // uni { field: value, ... }: an anonymous union literal
        union_literal: ($) =>
            prec.dynamic(
                1,
                seq(
                    "uni",
                    choice(
                        seq($.field_declaration_list, $.initializer_list),
                        $.initializer_list,
                    ),
                ),
            ),

        initializer_list: ($) =>
            seq(
                "{",
                optional(sep1($.initializer_field, ",")),
                optional(","),
                "}",
            ),

        initializer_field: ($) =>
            choice(
                seq(
                    field("name", choice($.identifier, $._keyword_identifier)),
                    ":",
                    field("value", $._expression),
                ),
                field("value", $._expression),
            ),

        nil_literal: ($) => "nil",

        // the compiler lexes every keyword as an identifier and recognises it
        // by position; these are the ones also valid at the start of an
        // expression or statement, where the keyword reading would otherwise
        // win. the negative dynamic precedence yields to `rec {`, `cnt;`, ...
        _keyword_identifier: ($) =>
            prec.dynamic(
                -1,
                alias(choice("rec", "uni", "sel", "brk", "cnt"), $.identifier),
            ),

        // primitive names (u8, f32x4, ptr) are not keywords: they are
        // type_identifiers resolved by name, as the compiler reads them
        _type: ($) =>
            choice(
                $.secret_type,
                $.pointer_type,
                $.array_type,
                $.function_type,
                $.generic_type,
                $.record_type,
                $.union_type,
                $.comptime_type,
                $.type_identifier,
            ),

        // $pointee_of(T) / $discriminant_of(T): the comptime type constructors;
        // dynamic precedence favours the type reading over an index expression
        // holding an intrinsic call when both are live after `identifier [`
        comptime_type: ($) =>
            prec.dynamic(
                1,
                seq(
                    "$",
                    field("name", alias(TYPE_CONSTRUCTOR, $.identifier)),
                    "(",
                    field("type", $._type),
                    ")",
                ),
            ),

        // ^type marks the value carried by a type as secret
        secret_type: ($) =>
            prec.right(
                seq(
                    field("marker", "^"),
                    field("type", $._type),
                ),
            ),

        // *type (nesting **type falls out of the recursion)
        pointer_type: ($) => prec.left(seq("*", $._type)),

        // [N]type, or [_]type with the length inferred
        array_type: ($) =>
            prec.left(
                seq(
                    "[",
                    field("size", $._expression),
                    "]",
                    field("element", $._type),
                ),
            ),

        // fun(types) [return_type]; parameters are bare types, a trailing
        // `...` marks a c-variadic signature
        function_type: ($) =>
            seq(
                "fun",
                "(",
                optional(
                    seq(
                        sep1($._type, ","),
                        optional(seq(",", optional($.variadic_parameter))),
                    ),
                ),
                ")",
                optional(field("return_type", $._type)),
            ),

        // Name[T, U]; no prec.left so tree-sitter can GLR-fork between a generic
        // type and an index expression after `identifier [`
        generic_type: ($) =>
            seq(
                field("name", choice($.identifier, $.type_identifier)),
                "[",
                sep1($._type, ","),
                optional(","),
                "]",
            ),

        // anonymous rec { ... } used as a type
        record_type: ($) => seq("rec", $.field_declaration_list),

        // anonymous uni { ... } used as a type
        union_type: ($) => seq("uni", $.field_declaration_list),

        // a type name: simple (Point), qualified (core.Thing) or a field
        // descriptor's type (f.type)
        type_identifier: ($) => sep1($.identifier, "."),

        // 42, 0xFF, 0b1010, 0o77, 1_000_000, 0x_1F, 42i64, 0xFFu32
        integer_literal: ($) =>
            token(
                choice(
                    seq(
                        "0",
                        choice("x", "X"),
                        /_*[0-9a-fA-F][0-9a-fA-F_]*/,
                        optional(INT_SUFFIX),
                    ),
                    seq(
                        "0",
                        choice("b", "B"),
                        /_*[01][01_]*/,
                        optional(INT_SUFFIX),
                    ),
                    seq(
                        "0",
                        choice("o", "O"),
                        /_*[0-7][0-7_]*/,
                        optional(INT_SUFFIX),
                    ),
                    seq(/[0-9][0-9_]*/, optional(INT_SUFFIX)),
                ),
            ),

        // 3.14, 0.5e10, 1.5E-3, 1e0f32, 0.25f16; a fraction or an exponent
        // makes it a float
        float_literal: ($) =>
            token(
                seq(
                    /[0-9][0-9_]*/,
                    choice(
                        seq(
                            ".",
                            /[0-9][0-9_]*/,
                            optional(seq(/[eE]/, optional(/[+-]/), /[0-9][0-9_]*/)),
                        ),
                        seq(/[eE]/, optional(/[+-]/), /[0-9][0-9_]*/),
                    ),
                    optional(FLOAT_SUFFIX),
                ),
            ),

        // 'c' with escapes \n \t \r \\ \' \" \0 \xNN
        char_literal: ($) =>
            token(
                seq(
                    "'",
                    choice(
                        /\\['"\\ntr0]/,
                        /\\x[0-9a-fA-F]{2}/,
                        /[^'\\\r\n]/,
                    ),
                    "'",
                ),
            ),

        // "..." on one line with escapes, or a multiline string: lines that
        // each start with `\\`, read raw
        string_literal: ($) =>
            token(
                choice(
                    seq(
                        '"',
                        repeat(
                            choice(
                                /\\['"\\ntr0]/,
                                /\\x[0-9a-fA-F]{2}/,
                                /[^"\\\r\n]/,
                            ),
                        ),
                        '"',
                    ),
                    seq(
                        "\\\\",
                        /[^\r\n]*/,
                        repeat(seq(/\r?\n[ \t]*/, "\\\\", /[^\r\n]*/)),
                    ),
                ),
            ),

        identifier: ($) => /[a-zA-Z_][a-zA-Z0-9_]*/,
    },
});

// comma-separated list of one or more items
function sep1(rule, separator) {
    return seq(rule, repeat(seq(separator, rule)));
}
