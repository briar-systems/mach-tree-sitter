; Mach Tree-sitter Highlight Queries

; Comments
(comment) @comment.line

; Declaration keywords
"use" @keyword.import
"fwd" @keyword.import
"pub" @keyword.modifier
"ext" @keyword.modifier
"def" @keyword.type
"rec" @keyword.type
"uni" @keyword.type
"tag" @keyword.type
"val" @keyword.storage
"var" @keyword.storage
"fun" @keyword.function
"test" @keyword.function

; Control flow keywords
"if" @keyword.conditional
"or" @keyword.conditional
"for" @keyword.repeat
"ret" @keyword.return
"brk" @keyword.control
"cnt" @keyword.control
"fin" @keyword.control
"sel" @keyword.operator

; Assembly
"asm" @keyword
"each" @keyword.repeat
"in" @keyword.repeat

; Literals
(integer_literal) @number
(float_literal) @number.float
(char_literal) @character
(string_literal) @string
(nil_literal) @constant.builtin

; Types: the primitive names are not keywords, so they are told apart by
; spelling: u1, the integer and float widths, ptr, and the vector form
; <u|i|f><width>x<lanes>
((type_identifier) @type.builtin
  (#match? @type.builtin "^(u1|[ui](8|16|32|64|128|256|512)|f(16|32|64)|ptr|[uif](8|16|32|64)x[0-9]+)$"))

((type_identifier) @type
  (#not-match? @type "^(u1|[ui](8|16|32|64|128|256|512)|f(16|32|64)|ptr|[uif](8|16|32|64)x[0-9]+)$"))

(record_declaration
  name: (identifier) @type.definition)

(union_declaration
  name: (identifier) @type.definition)

(type_alias_declaration
  name: (identifier) @type.definition)

(tag_declaration
  name: (identifier) @type.definition)

(tag_case
  name: (identifier) @constant)

(tag_literal
  case: (identifier) @constant)

(comptime_type
  "$" @keyword.directive
  name: (identifier) @function.builtin)

(type_parameters
  (identifier) @type.parameter)

(type_arguments
  (_) @type)

(generic_type
  name: (identifier) @type)

(generic_type
  name: (type_identifier) @type)

; Functions
(function_declaration
  name: (identifier) @function.definition)

(parameter
  name: (identifier) @variable.parameter)

(parameter
  comptime: "$" @keyword.directive)

(pack_parameter
  name: (identifier) @variable.parameter)

(pack_parameter
  "..." @punctuation.special)

(variadic_parameter) @punctuation.special

(call_expression
  function: (identifier) @function.call)

(call_expression
  function: (field_expression
    field: (identifier) @function.method.call))

; Pack spread (va...)
(pack_spread_expression
  "..." @punctuation.special)

; Comptime field projection (v.[f])
(projection_expression
  "." @punctuation.delimiter
  "[" @punctuation.bracket
  "]" @punctuation.bracket)

; Fields and variables
(field_declaration
  name: (identifier) @property)

(field_expression
  field: (identifier) @property)

(initializer_field
  name: (identifier) @property)

(value_declaration
  name: (identifier) @variable)

(variable_declaration
  name: (identifier) @variable)

; Modules
(use_declaration
  alias: (identifier) @variable.module)

(forward_declaration
  alias: (identifier) @variable.module)

(module_path
  (identifier) @module)

; Test declarations
(test_declaration
  name: (identifier) @function.definition)

; Compile-time
(comptime_if_declaration
  "$" @keyword.directive
  "if" @keyword.directive)

(comptime_or_declaration_clause
  "$" @keyword.directive
  "or" @keyword.directive)

(comptime_if_statement
  "$" @keyword.directive
  "if" @keyword.directive)

(comptime_or_clause
  "$" @keyword.directive
  "or" @keyword.directive)

(comptime_each_statement
  "$" @keyword.directive
  "each" @keyword.directive
  "in" @keyword.directive)

(comptime_identifier
  "$" @keyword.directive)

; the intrinsics, kept to the compiler's set by script/mach-conformance.js
((comptime_identifier
  name: (identifier) @function.builtin)
  (#any-of? @function.builtin
    "size_of" "align_of" "offset_of" "length_of" "type_id" "type_name"
    "is_record" "is_union" "is_tag" "is_pointer" "is_secret" "holds_secret"
    "is_integer" "is_float" "type_of" "pointee_of" "discriminant_of"
    "fields" "cases" "error" "zeroize"))

; a comptime read, as $mach.build.sys or $project.version
((comptime_identifier
  name: (identifier) @variable.builtin)
  (#not-any-of? @variable.builtin
    "size_of" "align_of" "offset_of" "length_of" "type_id" "type_name"
    "is_record" "is_union" "is_tag" "is_pointer" "is_secret" "holds_secret"
    "is_integer" "is_float" "type_of" "pointee_of" "discriminant_of"
    "fields" "cases" "error" "zeroize"))

; Assembly: the head is masc's selection, the body raw instructions
(asm_head) @attribute

(asm_body) @string.special

; Operators
(binary_expression
  operator: _ @operator)

(unary_expression
  operator: _ @operator)

(cast_expression
  operator: _ @operator)

(secret_strip_expression
  operator: _ @operator)

(sel_expression
  "sel" @keyword.operator)

(secret_type
  marker: "^" @type.qualifier)

(assignment_expression
  "=" @operator)

; Punctuation
"(" @punctuation.bracket
")" @punctuation.bracket
"{" @punctuation.bracket
"}" @punctuation.bracket
"[" @punctuation.bracket
"]" @punctuation.bracket

";" @punctuation.delimiter
":" @punctuation.delimiter
"," @punctuation.delimiter
"." @punctuation.delimiter

"*" @operator
"&" @operator

; keep decorator punctuation after the broad bracket captures so both ends match
(decorator
  "#[" @punctuation.special
  name: (identifier) @attribute
  "]" @punctuation.special)
