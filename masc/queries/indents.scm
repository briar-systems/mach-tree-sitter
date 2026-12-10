; masc Tree-sitter Indent Queries

; a webassembly list indents its body
(list) @indent

; Dedent on its closing parenthesis
")" @outdent
