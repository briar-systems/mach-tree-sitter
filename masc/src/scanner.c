#include "tree_sitter/parser.h"

#include <stdbool.h>
#include <stdint.h>

// external token kinds, in the order declared in grammar.js `externals`
enum TokenType {
    COMMENT,
    HASH,
    SEPARATOR,
    STRING_CONTENT,
    ERROR_SENTINEL,
};

void *tree_sitter_masc_external_scanner_create(void) { return NULL; }

void tree_sitter_masc_external_scanner_destroy(void *payload) { (void)payload; }

unsigned tree_sitter_masc_external_scanner_serialize(void *payload, char *buffer) {
    (void)payload;
    (void)buffer;
    return 0;
}

void tree_sitter_masc_external_scanner_deserialize(void *payload, const char *buffer, unsigned length) {
    (void)payload;
    (void)buffer;
    (void)length;
}

static bool is_blank(int32_t c) { return c == ' ' || c == '\t' || c == '\r' || c == '\f'; }

static bool is_line_end(TSLexer *lexer) { return lexer->lookahead == '\n' || lexer->eof(lexer); }

// the comment runs to the end of its line, which it leaves for the grammar
static bool to_line_end(TSLexer *lexer) {
    while (!is_line_end(lexer)) lexer->advance(lexer, false);
    lexer->mark_end(lexer);
    lexer->result_symbol = COMMENT;
    return true;
}

// a `/* */` block, refused when it is not closed
static bool block(TSLexer *lexer) {
    for (;;) {
        if (lexer->eof(lexer)) return false;
        if (lexer->lookahead == '*') {
            lexer->advance(lexer, false);
            if (lexer->lookahead == '/') {
                lexer->advance(lexer, false);
                lexer->mark_end(lexer);
                lexer->result_symbol = COMMENT;
                return true;
            }
            continue;
        }
        lexer->advance(lexer, false);
    }
}

// webassembly's `(; ;)` block, which nests
static bool wasm_block(TSLexer *lexer) {
    unsigned depth = 1;
    while (depth > 0) {
        if (lexer->eof(lexer)) return false;
        int32_t c = lexer->lookahead;
        lexer->advance(lexer, false);
        if (c == '(' && lexer->lookahead == ';') {
            lexer->advance(lexer, false);
            depth++;
        } else if (c == ';' && lexer->lookahead == ')') {
            lexer->advance(lexer, false);
            depth--;
        }
    }
    lexer->mark_end(lexer);
    lexer->result_symbol = COMMENT;
    return true;
}

bool tree_sitter_masc_external_scanner_scan(void *payload, TSLexer *lexer, const bool *valid_symbols) {
    (void)payload;
    bool recovering = valid_symbols[ERROR_SENTINEL];
    // a string's text runs to its quote, an escape or the line's end, and
    // holds no comment
    if (valid_symbols[STRING_CONTENT] && !recovering) {
        bool any = false;
        while (lexer->lookahead != '"' && lexer->lookahead != '\\' && !is_line_end(lexer)) {
            lexer->advance(lexer, false);
            any = true;
        }
        if (!any) return false;
        lexer->mark_end(lexer);
        lexer->result_symbol = STRING_CONTENT;
        return true;
    }
    while (is_blank(lexer->lookahead)) lexer->advance(lexer, true);

    switch (lexer->lookahead) {
    case '#':
        lexer->advance(lexer, false);
        // a `#` right before its value is aarch64's immediate, where an
        // operand may stand. any other `#` opens a comment, as on x86 and
        // risc-v, and as masc writes one after a tab and a space
        if (valid_symbols[HASH] && !recovering && !is_blank(lexer->lookahead) && !is_line_end(lexer)) {
            lexer->mark_end(lexer);
            lexer->result_symbol = HASH;
            return true;
        }
        if (!valid_symbols[COMMENT]) return false;
        return to_line_end(lexer);
    case ';':
        lexer->advance(lexer, false);
        // `;;` is webassembly's comment. one `;` after a statement ends it on
        // the machine sets, and anywhere else it is spir-v's comment
        if (lexer->lookahead == ';') return valid_symbols[COMMENT] && to_line_end(lexer);
        if (lexer->lookahead == ')') return false;
        if (valid_symbols[SEPARATOR]) {
            lexer->mark_end(lexer);
            lexer->result_symbol = SEPARATOR;
            return true;
        }
        return valid_symbols[COMMENT] && to_line_end(lexer);
    case '/':
        if (!valid_symbols[COMMENT]) return false;
        lexer->advance(lexer, false);
        if (lexer->lookahead == '/') return to_line_end(lexer);
        if (lexer->lookahead == '*') {
            lexer->advance(lexer, false);
            return block(lexer);
        }
        return false;
    case '(':
        if (!valid_symbols[COMMENT]) return false;
        lexer->advance(lexer, false);
        if (lexer->lookahead != ';') return false;
        lexer->advance(lexer, false);
        return wasm_block(lexer);
    default:
        return false;
    }
}
