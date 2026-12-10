; masc Tree-sitter Highlight Queries
;
; later patterns take precedence over earlier ones on the same node, so a
; name's general capture comes first and the captures of where it stands
; after it. mnemonics and directives are told apart by position, registers
; and the sets' operand words by spelling, so no row of a set is listed here

; any name is a symbol unless more is known of it
(identifier) @variable

; Registers, by their spelling in each set: x86, aarch64, then risc-v
((identifier) @variable.builtin
  (#match? @variable.builtin "^(?i)([re]?(ax|bx|cx|dx|si|di|sp|bp|ip)|[abcd][lh]|(si|di|sp|bp)l|r([0-9]|[12][0-9]|3[01])[dwb]?|[xyz]mm([0-9]|[12][0-9]|3[01])|k[0-7]|mm[0-7]|st|[cdefgs]s|cr[0-9]+|dr[0-7]|tmm[0-7])$"))

((identifier) @variable.builtin
  (#match? @variable.builtin "^(?i)([xwbhsdqvz]([0-9]|[12][0-9]|3[01])(\\.[0-9]*[bhsdq])?|p([0-9]|1[0-5])|[xw]zr|w?sp|lr|fp|za|nzcv|fpcr|fpsr)$"))

((identifier) @variable.builtin
  (#match? @variable.builtin "^(?i)([xfv]([0-9]|[12][0-9]|3[01])|zero|ra|gp|tp|t[0-6]|s([0-9]|1[01])|a[0-7]|ft([0-9]|1[01])|fs([0-9]|1[01])|fa[0-7])$"))

; x86's size words and aarch64's shifts and extends
((identifier) @keyword.modifier
  (#match? @keyword.modifier "^(?i)(byte|word|dword|fword|qword|tbyte|oword|xmmword|ymmword|zmmword|ptr|lsl|lsr|asr|ror|msl|[us]xt[bhwx])$"))

; The webassembly text: a list's head is its keyword, or an instruction's
; when it has a dot in it. the other words are instructions, but for the
; value types and the module's own `$` names
(list
  (identifier) @function.builtin)

((list
  (identifier) @type.builtin)
  (#match? @type.builtin "^(i32|i64|f32|f64|v128|funcref|externref|anyref|exnref|func|extern)$"))

((list
  (identifier) @variable)
  (#match? @variable "^\\$"))

(list
  head: (identifier) @keyword)

((list
  head: (identifier) @function.builtin)
  (#match? @function.builtin "\\."))

; Literals
(integer) @number
(float) @number.float
(string) @string
(character) @character
(escape_sequence) @string.escape

; Statements
(instruction
  mnemonic: (identifier) @function.builtin)

; x86's prefixes, as `lock` and `rep`
(prefix) @function.builtin

(directive
  name: (identifier) @keyword.directive)

(label
  name: (_) @label)

(numbered_label) @label

(form
  (identifier) @attribute)

; spir-v's ids, and the specifiers: `@function`, `sym@PLT`, `:lo12:`, `%hi(sym)`
(id) @variable

(operand
  (id) @attribute
  .
  (group))

(type_tag) @attribute

(relocation) @attribute

(broadcast) @attribute

(immediate
  "#" @punctuation.special)

; Operators
[
  "+"
  "-"
  "*"
  "/"
  "%"
  "<<"
  ">>"
  "|"
  "&"
  "^"
  "~"
  "!"
  "=="
  "!="
  "<>"
  "<"
  ">"
  "<="
  ">="
  "&&"
  "||"
  "="
] @operator

; Punctuation
"(" @punctuation.bracket
")" @punctuation.bracket
"[" @punctuation.bracket
"]" @punctuation.bracket
"{" @punctuation.bracket
"}" @punctuation.bracket

"," @punctuation.delimiter
":" @punctuation.delimiter

; an encoding form's braces, after the brackets' own capture
(form
  "{" @punctuation.special)

(form
  "}" @punctuation.special)

(comment) @comment
