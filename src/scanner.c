#include "tree_sitter/alloc.h"
#include "tree_sitter/parser.h"

#include <stdbool.h>
#include <stdint.h>

// external token kinds, in the order declared in grammar.js `externals`
enum TokenType {
    ASM_HEAD,
    ASM_BODY,
    ERROR_SENTINEL,
};

// the source dialect an asm body is read in, chosen by its head. mach asks
// masc which instruction set reads the head; the scanner has no catalog, so it
// reads the head's leading word the way masc's selections are spelled
enum Dialect {
    // x86 and risc-v: `#` comments
    DIALECT_HASH,
    // aarch64: `//` comments, `#` begins an immediate
    DIALECT_SLASH,
    // webassembly: `;;` comments, nesting `(; ;)` blocks, no char constants
    DIALECT_WASM,
};

typedef struct {
    uint8_t dialect;
} Scanner;

void *tree_sitter_mach_external_scanner_create(void) {
    Scanner *s = ts_calloc(1, sizeof(Scanner));
    return s;
}

void tree_sitter_mach_external_scanner_destroy(void *payload) { ts_free(payload); }

unsigned tree_sitter_mach_external_scanner_serialize(void *payload, char *buffer) {
    Scanner *s = payload;
    buffer[0] = (char)s->dialect;
    return 1;
}

void tree_sitter_mach_external_scanner_deserialize(void *payload, const char *buffer, unsigned length) {
    Scanner *s = payload;
    s->dialect = length > 0 ? (uint8_t)buffer[0] : DIALECT_HASH;
}

static bool is_ident_char(int32_t c) {
    return (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || c == '_';
}

static bool starts_with(const char *text, unsigned len, const char *prefix) {
    unsigned i = 0;
    for (; prefix[i] != 0; i++) {
        if (i >= len || text[i] != prefix[i]) return false;
    }
    return true;
}

static uint8_t dialect_of(const char *head, unsigned len) {
    // a previous major's architecture names are read as the selection standing for them
    if (starts_with(head, len, "arm") || starts_with(head, len, "aarch64")) return DIALECT_SLASH;
    if (starts_with(head, len, "mvp") || starts_with(head, len, "wasm")) return DIALECT_WASM;
    return DIALECT_HASH;
}

static void advance(TSLexer *lexer) { lexer->advance(lexer, false); }

// the head: raw text after `asm` to the `{`, `;` or end of its line, blanks
// before and after it excluded. it starts with a word, or it is no head
static bool scan_head(Scanner *s, TSLexer *lexer) {
    while (lexer->lookahead == ' ' || lexer->lookahead == '\t') lexer->advance(lexer, true);
    if (!is_ident_char(lexer->lookahead)) return false;

    char text[16];
    unsigned len = 0;
    while (lexer->lookahead != 0 && lexer->lookahead != '{' && lexer->lookahead != ';' &&
           lexer->lookahead != '\n' && lexer->lookahead != '\r' && !lexer->eof(lexer)) {
        bool blank = lexer->lookahead == ' ' || lexer->lookahead == '\t';
        if (len < sizeof(text)) text[len++] = (char)lexer->lookahead;
        advance(lexer);
        if (!blank) lexer->mark_end(lexer);
    }
    s->dialect = dialect_of(text, len);
    lexer->result_symbol = ASM_HEAD;
    return true;
}

// a `'c` or `'c'` character constant, an escape taking the byte after it
static void skip_char_constant(TSLexer *lexer) {
    advance(lexer);
    if (lexer->lookahead == '\\') advance(lexer);
    if (lexer->lookahead != '\n' && !lexer->eof(lexer)) advance(lexer);
    if (lexer->lookahead == '\'') advance(lexer);
}

// a `"` string to its closing quote or its line's end, `\` escaping the byte after it
static void skip_string(TSLexer *lexer) {
    advance(lexer);
    while (lexer->lookahead != '"' && lexer->lookahead != '\n' && !lexer->eof(lexer)) {
        if (lexer->lookahead == '\\') advance(lexer);
        if (!lexer->eof(lexer)) advance(lexer);
    }
    if (lexer->lookahead == '"') advance(lexer);
}

static void skip_line(TSLexer *lexer) {
    while (lexer->lookahead != '\n' && !lexer->eof(lexer)) advance(lexer);
}

// the body: raw text from after the `{` to the `}` that closes it, which is
// left for the grammar. a brace inside one of the dialect's comments, strings
// or character constants is text, and every other brace balances
static bool scan_body(Scanner *s, TSLexer *lexer) {
    unsigned depth = 0;
    bool consumed = false;

    while (!lexer->eof(lexer)) {
        int32_t c = lexer->lookahead;
        if (c == '}' && depth == 0) break;
        consumed = true;

        if (s->dialect == DIALECT_WASM) {
            if (c == ';') {
                advance(lexer);
                if (lexer->lookahead == ';') skip_line(lexer);
                continue;
            }
            if (c == '(') {
                advance(lexer);
                if (lexer->lookahead != ';') continue;
                advance(lexer);
                unsigned nest = 1;
                while (nest > 0 && !lexer->eof(lexer)) {
                    if (lexer->lookahead == '(') {
                        advance(lexer);
                        if (lexer->lookahead == ';') { advance(lexer); nest++; }
                    } else if (lexer->lookahead == ';') {
                        advance(lexer);
                        if (lexer->lookahead == ')') { advance(lexer); nest--; }
                    } else {
                        advance(lexer);
                    }
                }
                continue;
            }
            if (c == '"') { skip_string(lexer); continue; }
        } else {
            if (c == '/') {
                advance(lexer);
                if (lexer->lookahead == '*') {
                    advance(lexer);
                    for (;;) {
                        if (lexer->eof(lexer)) break;
                        if (lexer->lookahead == '*') {
                            advance(lexer);
                            if (lexer->lookahead == '/') { advance(lexer); break; }
                            continue;
                        }
                        advance(lexer);
                    }
                } else if (lexer->lookahead == '/' && s->dialect == DIALECT_SLASH) {
                    skip_line(lexer);
                }
                continue;
            }
            if (c == '#' && s->dialect == DIALECT_HASH) { skip_line(lexer); continue; }
            if (c == '"') { skip_string(lexer); continue; }
            if (c == '\'') { skip_char_constant(lexer); continue; }
        }

        if (c == '{') depth++;
        else if (c == '}') depth--;
        advance(lexer);
    }

    if (!consumed) return false;
    lexer->result_symbol = ASM_BODY;
    return true;
}

bool tree_sitter_mach_external_scanner_scan(void *payload, TSLexer *lexer, const bool *valid_symbols) {
    Scanner *s = payload;
    // every symbol is valid only during error recovery, where raw text must not be guessed at
    if (valid_symbols[ERROR_SENTINEL]) return false;
    if (valid_symbols[ASM_HEAD]) return scan_head(s, lexer);
    if (valid_symbols[ASM_BODY]) return scan_body(s, lexer);
    return false;
}
