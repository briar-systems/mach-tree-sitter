/// <reference types="tree-sitter-cli/dsl" />
// @ts-check

// the text form of mirl's ir, as mirl's doc/ir/text.md states it. opcodes are
// told apart by position, never by a list, since the rows change between
// versions of mirl

// the words that are keywords only where a name may also stand
const CONTEXTUAL = ["at", "in", "holds", "spec", "op"];

const commaSep = (rule) => optional(commaSep1(rule));
const commaSep1 = (rule) => seq(rule, repeat(seq(",", rule)));

export default grammar({
    name: "mirl",

    extras: ($) => [/\s/, $.comment],

    word: ($) => $.identifier,

    conflicts: ($) => [
        // `[3]` is a list of one number or the count of an array type
        [$._decorator_value, $.array_type],
        // a block's label and an operation both open with a name and `(`
        [$.label, $.path],
        // `spec` is a value's name or opens a specialization constant
        [$._word, $.spec_literal],
        // a binding's step `trunc[i64](t)` and a vector literal `vec[2, i8]{1, 2}`
        [$.path, $.type_identifier],
    ],

    rules: {
        source_file: ($) =>
            repeat(
                choice(
                    $.version_statement,
                    $.target_statement,
                    $.language_statement,
                    $.record_declaration,
                    $.union_declaration,
                    $.debug_table,
                    $.global_declaration,
                    $.function_declaration,
                ),
            ),

        // `#` is a line comment except when immediately followed by `[`, which
        // opens a decorator
        comment: ($) => token(/#([^\[\r\n][^\r\n]*)?/),

        identifier: ($) => /[A-Za-z_][A-Za-z0-9_]*/,

        // a value, a block or a type may be named by a word the text form
        // also spells, as front ends take names from their source
        _word: ($) => choice($.identifier, alias(choice(...CONTEXTUAL), $.identifier)),

        // a `.` joins idents only with nothing around it
        path: ($) => seq($._word, repeat(seq(token.immediate("."), $.identifier))),

        integer: ($) => token(choice(/0x[0-9A-Fa-f][0-9A-Fa-f_]*/, /[0-9][0-9_]*/)),

        string: ($) => seq('"', repeat(choice($.string_content, $.escape_sequence)), token.immediate('"')),
        string_content: ($) => token.immediate(prec(1, /[^"\\\r\n]+/)),
        escape_sequence: ($) => token.immediate(/\\(\\|"|x[0-9A-Fa-f]{2})/),

        _name: ($) => choice($.path, $.string),

        version_statement: ($) => seq("mirl", field("version", $.string), ";"),

        target_statement: ($) => seq("target", $.field_list, ";"),

        language_statement: ($) => seq("language", $.field_list, ";"),

        field_list: ($) => seq("{", commaSep($.field), "}"),

        field: ($) =>
            seq(field("key", $.identifier), ":", field("value", choice($.string, $.integer))),

        record_declaration: ($) => seq("rec", $._typedef_body),

        union_declaration: ($) => seq("uni", $._typedef_body),

        _typedef_body: ($) =>
            seq(
                field("name", $.identifier),
                optional("packed"),
                optional(seq("align", field("align", $.integer))),
                "{",
                repeat($.field_declaration),
                "}",
            ),

        field_declaration: ($) =>
            seq(
                field("name", $.identifier),
                ":",
                field("type", $._type),
                optional(seq("at", field("offset", $.integer))),
                ";",
            ),

        decorator: ($) =>
            seq(
                "#[",
                field("name", $.path),
                optional(field("arguments", $.decorator_arguments)),
                "]",
            ),

        decorator_arguments: ($) => seq("(", commaSep($._decorator_argument), ")"),

        _decorator_argument: ($) =>
            choice(
                $._decorator_value,
                $.keyed_argument,
            ),

        keyed_argument: ($) =>
            seq(field("key", $.identifier), ":", field("value", $._decorator_value)),

        // a decorator's arguments are numbers, strings, names, types, lists and
        // a place's braced parts, which read as calls: `reg(1, 2)`
        _decorator_value: ($) =>
            choice(
                $.integer,
                $.negative_literal,
                $.string,
                $.path,
                $.call_argument,
                $.list,
                $.braced_list,
                $.generic_type,
                $.array_type,
                $.function_type,
                $.secret_type,
                $.word_argument,
                $.ranged_argument,
            ),

        // a place's `scaled 4`
        word_argument: ($) => seq($.identifier, $.integer),

        // a parameter secret in part: its position, then its byte ranges
        ranged_argument: ($) => seq($.integer, repeat1($.list)),

        call_argument: ($) =>
            seq(field("name", $.path), token.immediate("("), commaSep($._decorator_argument), ")"),

        list: ($) => seq("[", commaSep($._decorator_argument), "]"),

        braced_list: ($) => seq("{", commaSep($._decorator_argument), "}"),

        global_declaration: ($) =>
            seq(
                repeat($.decorator),
                optional(choice("pub", "ext")),
                choice("val", "var"),
                field("name", $._name),
                ":",
                field("type", $._type),
                optional(seq("=", field("value", $._typed_literal))),
                ";",
            ),

        function_declaration: ($) =>
            seq(
                repeat($.decorator),
                optional(choice("pub", "ext")),
                "fun",
                field("name", $._name),
                field("parameters", $.parameter_list),
                optional(field("results", $._results)),
                choice(field("body", $.body), ";"),
            ),

        parameter_list: ($) =>
            seq("(", commaSep(choice($.parameter, $.parameter_type, $.variadic_parameter)), ")"),

        parameter: ($) =>
            seq(field("name", $._word), ":", field("type", $._type), optional($.extension)),

        parameter_type: ($) => prec.right(seq(field("type", $._type), optional($.extension))),

        variadic_parameter: ($) => "...",

        extension: ($) => choice("sext", "zext"),

        _results: ($) => choice($.parameter_type, $.result_types),

        result_types: ($) => seq("(", commaSep1($.parameter_type), ")"),

        _type: ($) =>
            choice(
                $.type_identifier,
                $.generic_type,
                $.array_type,
                $.function_type,
                $.secret_type,
            ),

        // the integer, float and pointer types, a vector's and a handle's
        // head and a named structure or union are all spelled as an ident
        type_identifier: ($) => $._word,

        // ptr[4], vec[4, f32], handle[spirv.image, f32, 1, 0]
        generic_type: ($) =>
            seq(
                field("name", $.type_identifier),
                token.immediate("["),
                commaSep1($._type_argument),
                "]",
            ),

        _type_argument: ($) =>
            choice($.integer, $._type, alias($._dotted_path, $.path), $.signed_type),

        _dotted_path: ($) => seq($.identifier, repeat1(seq(token.immediate("."), $.identifier))),

        signed_type: ($) => seq("signed", $._type),

        // [3]i32, [3, stride 4]i16, []i32, [stride 8]i32
        array_type: ($) =>
            seq(
                "[",
                optional(field("count", $.integer)),
                optional(seq(optional(","), "stride", field("stride", $.integer))),
                "]",
                field("element", $._type),
            ),

        function_type: ($) =>
            prec.right(
                seq(
                    "fun",
                    optional(seq("[", field("convention", $._name), "]")),
                    field("parameters", $.parameter_list),
                    optional(field("results", $._results)),
                ),
            ),

        secret_type: ($) => seq(field("marker", "^"), $._type),

        negative_literal: ($) => seq("-", $.integer),

        zero_literal: ($) => "zero",

        address_literal: ($) =>
            prec.right(
                seq("?", field("symbol", $._name), optional(seq(choice("+", "-"), field("offset", $.integer)))),
            ),

        spec_literal: ($) =>
            seq("spec", "(", field("id", $.integer), ",", field("default", choice($.integer, $.negative_literal)), ")"),

        aggregate_literal: ($) =>
            seq(
                optional(field("type", choice($.type_identifier, $.generic_type, $.array_type))),
                "{",
                commaSep($._typed_literal),
                "}",
            ),

        bytes_literal: ($) => seq(field("type", choice($.type_identifier, $.array_type)), $.string),

        _literal: ($) =>
            choice(
                $.integer,
                $.negative_literal,
                $.zero_literal,
                $.aggregate_literal,
                $.string,
                $.bytes_literal,
                $.address_literal,
                $.spec_literal,
            ),

        _typed_literal: ($) => choice($._literal, $.typed_literal),

        typed_literal: ($) => seq(field("value", $._literal), "::", field("type", $._type)),

        debug_table: ($) =>
            seq(
                "debug",
                "{",
                repeat(
                    choice(
                        $.debug_directory,
                        $.debug_file,
                        $.debug_location,
                        $.debug_site,
                        $.debug_type,
                        $.debug_variable,
                    ),
                ),
                "}",
            ),

        debug_directory: ($) => seq("directory", "=", field("path", $.string), ";"),

        debug_file: ($) => seq("file", field("name", $.identifier), "=", field("path", $.string), ";"),

        debug_location: ($) =>
            seq(
                "loc",
                field("name", $.identifier),
                "=",
                field("file", $.identifier),
                ":",
                field("line", $.integer),
                ":",
                field("column", $.integer),
                ";",
            ),

        debug_site: ($) =>
            seq(
                "site",
                field("name", $.identifier),
                "=",
                field("function", $.string),
                "at",
                field("location", $.identifier),
                optional(seq("in", field("site", $.identifier))),
                ";",
            ),

        debug_type: ($) =>
            seq(
                "type",
                field("name", $.identifier),
                "=",
                field("key", $.string),
                field("source_name", $.string),
                choice(
                    seq(optional("own"), field("shape", $._debug_shape)),
                    seq("outside", choice("structure", "union", "tagged"), "(", field("layout", $._type), ")"),
                ),
                ";",
            ),

        _debug_shape: ($) =>
            choice(
                $.debug_base,
                $.debug_aggregate,
                $.debug_tagged,
                $.debug_enumeration,
                $.debug_array,
                $.debug_pointer,
                $.debug_function,
            ),

        debug_base: ($) =>
            seq(
                "base",
                "(",
                field("encoding", choice("signed", "unsigned", "float", "boolean", "character", "address")),
                ",",
                field("bits", $.integer),
                ")",
            ),

        debug_aggregate: ($) =>
            seq(
                choice("structure", "union"),
                "(",
                field("layout", $._type),
                ")",
                choice("open", seq("{", commaSep($.debug_member), "}")),
            ),

        debug_tagged: ($) =>
            seq(
                "tagged",
                "(",
                field("layout", $._type),
                ")",
                choice(
                    "open",
                    seq("discriminant", field("discriminant", $.debug_member), "{", commaSep($.debug_case), "}"),
                ),
            ),

        debug_enumeration: ($) =>
            seq(
                "enumeration",
                choice(
                    "open",
                    seq("(", field("base", $.identifier), ")", "{", commaSep($.debug_enumerator), "}"),
                ),
            ),

        debug_array: ($) =>
            seq(
                "array",
                choice("open", seq("(", field("element", $.identifier), ",", field("count", $.integer), ")")),
            ),

        debug_pointer: ($) => seq("pointer", "(", field("pointee", $.string), ")"),

        debug_function: ($) =>
            seq(
                "function",
                choice(
                    "open",
                    seq(
                        "(",
                        commaSep(field("parameter", $.identifier)),
                        ")",
                        "(",
                        commaSep(field("result", $.identifier)),
                        ")",
                    ),
                ),
            ),

        debug_member: ($) =>
            seq(
                field("name", $.string),
                ":",
                field("type", $.identifier),
                "field",
                field("field", $.integer),
            ),

        debug_case: ($) =>
            seq(
                field("name", $.string),
                ":",
                field("value", $.integer),
                optional(seq("payload", field("field", $.integer), field("member", $.debug_member))),
            ),

        debug_enumerator: ($) => seq(field("name", $.string), ":", field("value", $.integer)),

        debug_variable: ($) =>
            seq(
                "var",
                field("name", $.identifier),
                "=",
                field("source_name", $.string),
                ":",
                field("type", $.identifier),
                "at",
                field("location", $.identifier),
                optional(seq("parameter", field("parameter", $.integer))),
                ";",
            ),

        body: ($) => seq("{", repeat(choice($.label, $.binding, $.instruction)), "}"),

        label: ($) =>
            seq(field("name", $._word), optional(field("parameters", $.label_parameters)), ":"),

        label_parameters: ($) => seq("(", commaSep1($.parameter), ")"),

        // a value binding record: from here on the variable is the step
        binding: ($) =>
            seq(
                "bind",
                field("variable", $.identifier),
                optional($.piece),
                "=",
                field("value", choice($.unavailable, $._step)),
                ";",
            ),

        unavailable: ($) => "unavailable",

        piece: ($) => seq("[", field("offset", $.integer), ",", field("size", $.integer), "]"),

        _step: ($) => choice($.step, $._operand),

        step: ($) =>
            seq(
                field("opcode", $.path),
                optional(seq(token.immediate("["), field("type", $._type), "]")),
                "(",
                field("operand", $._step),
                optional(seq(",", field("constant", $._operand))),
                ")",
            ),

        instruction: ($) =>
            seq(
                repeat($.decorator),
                optional(seq("val", field("results", choice($.result, $.result_list)), "=")),
                field("operation", choice($.operation, $.call_operation)),
                ";",
            ),

        result_list: ($) => seq("(", commaSep1($.result), ")"),

        result: ($) => seq(field("name", $._word), ":", field("type", $._type)),

        // the rows whose first operand is a callee, written before the
        // parentheses: bare when a function of the module, its value otherwise
        call_operation: ($) =>
            seq(
                field("opcode", alias($._call_opcode, $.path)),
                optional($.immediates),
                field("callee", choice($.path, $.string, $.address_literal, $.typed_literal)),
                field("arguments", $.operands),
                optional($._operation_tail),
            ),

        _call_opcode: ($) => seq(alias("call", $.identifier), repeat(seq(token.immediate("."), $.identifier))),

        operation: ($) =>
            seq(
                field("opcode", $.path),
                optional($.immediates),
                choice(
                    seq(field("arguments", $.operands), optional($._targets)),
                    $._targets,
                ),
                optional($._operation_tail),
            ),

        _targets: ($) => commaSep1(field("target", $.target)),

        target: ($) =>
            seq(
                optional(seq(field("case", choice($.integer, $.negative_literal)), ":")),
                field("block", $._word),
                optional(field("arguments", $.operands)),
            ),

        _operation_tail: ($) =>
            choice(
                seq($.location, optional($.site), optional($.holds)),
                seq($.site, optional($.holds)),
                $.holds,
            ),

        location: ($) => seq("at", $.identifier),

        site: ($) => seq("in", $.identifier),

        holds: ($) => seq("holds", "[", commaSep($.identifier), "]", optional($.piece)),

        operands: ($) => seq("(", commaSep($._operand), ")"),

        _operand: ($) => choice($._word, $._typed_literal),

        immediates: ($) => seq(token.immediate("["), commaSep($._immediate), "]"),

        _immediate: ($) => choice($._immediate_value, $.keyed_immediate),

        keyed_immediate: ($) =>
            seq(field("key", $.identifier), ":", field("value", $._keyed_value)),

        // the first immediate, bare, is a type, a function, an assembly block
        // or a target op
        _immediate_value: ($) =>
            choice($._type, alias($._dotted_path, $.path), $.string, $.asm_block, $.op_spec, $.integer),

        _keyed_value: ($) =>
            choice(
                $.identifier,
                alias($._dotted_path, $.path),
                $.integer,
                $.negative_literal,
                $.integer_list,
                $.places,
                $.generic_type,
                $.array_type,
                $.function_type,
                $.string,
            ),

        integer_list: ($) => seq("[", commaSep($.integer), "]"),

        places: ($) => seq("[", commaSep1($.braced_list), "]"),

        asm_block: ($) =>
            prec.right(
                seq(
                    field("text", $.string),
                    "{",
                    commaSep($.asm_operand),
                    "}",
                    repeat(choice("reads", "writes")),
                    optional(seq("under", field("selection", $.string))),
                ),
            ),

        asm_operand: ($) =>
            seq(
                field("name", $.identifier),
                ":",
                field("role", choice("in", "out", "inout", "none")),
                field("constraint", $.constraint),
                field("type", $._type),
                optional(seq("points", "(", choice("public", "secret"), ")")),
            ),

        constraint: ($) =>
            seq($.identifier, optional(seq(token.immediate("("), commaSep(choice($.integer, $.identifier)), ")"))),

        op_spec: ($) =>
            seq(
                "op",
                "(",
                field("set", $.string),
                ",",
                field("op", $.string),
                ",",
                "[",
                commaSep($._type),
                "]",
                repeat(seq(",", choice("reads", "writes"))),
                ")",
            ),
    },
});
