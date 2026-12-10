; =============================================================================
; mirl Tree-sitter Indent Queries
; =============================================================================

; Indent inside blocks (braces) and lists
[
  (body)
  (debug_table)
  (record_declaration)
  (union_declaration)
  (parameter_list)
  (operands)
] @indent

; Dedent on closing brackets
[
  "}"
  ")"
  "]"
] @outdent
