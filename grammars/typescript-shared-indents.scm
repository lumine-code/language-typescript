; Recovery can expose unclosed template payloads as ordinary syntax. Keep
; their actual child ranges, rather than freezing the containing ERROR owner.
([(ERROR "`" _ @preserve)
  (ERROR (ERROR "`") _ @preserve)]
  (#is? test.matchAt "parent `(?:\\\\.|[^`\\\\$]|\\$(?!\\{))*$")
  (#is? indent.reindent true)
  (#is-not? indent.matchesCurrentRow parent.startPosition)
  (#set! indent.force true))

(ERROR _ @preserve
  (#is? test.typeAt "previousSibling template_substitution")
  (#is? test.textAt "previousSibling.lastChild }")
  (#is-not? test.typeAt "self template_substitution ERROR ${")
  (#is? indent.reindent true)
  (#is-not? indent.matchesCurrentRow parent.startPosition)
  (#set! indent.force true))

(ERROR _ @preserve
  (#is? test.typeAt "previousSibling string_fragment")
  (#is? test.typeAt "previousSibling.previousSibling template_substitution")
  (#is? test.textAt "previousSibling.previousSibling.lastChild }")
  (#is-not? test.typeAt "self template_substitution ERROR ${")
  (#is? indent.reindent true)
  (#is-not? indent.matchesCurrentRow parent.startPosition)
  (#set! indent.force true))

; A real closing interpolation brace proves that subsequent direct siblings
; are payload; active interpolation remains eligible for structural indentation.
([(ERROR "`" ["{" "[" "("] @_IGNORE_)
  (ERROR (ERROR "`") ["{" "[" "("] @_IGNORE_)]
  (#is? test.matchAt "parent `(?:\\\\.|[^`\\\\$]|\\$(?!\\{))*$")
  (#set! capture.final true))

(ERROR ["{" "[" "("] @_IGNORE_
  (#is? test.typeAt "previousSibling template_substitution")
  (#is? test.textAt "previousSibling.lastChild }")
  (#set! capture.final true))

(ERROR ["{" "[" "("] @_IGNORE_
  (#is? test.typeAt "previousSibling string_fragment")
  (#is? test.typeAt "previousSibling.previousSibling template_substitution")
  (#is? test.textAt "previousSibling.previousSibling.lastChild }")
  (#set! capture.final true))

; Existing literal and comment contents are user data, including whitespace.
([(template_string) (comment) (template_literal_type)] @preserve
  (#is? indent.reindent true)
  (#is-not? indent.matchesCurrentRow startPosition)
  (#set! indent.force true))

; STATEMENT BLOCKS
; ================

; Start at the brace. A statement_block pattern visits all siblings even
; for an indentation query restricted to a single row inside the block.
("}" @match
  (#is? test.childOfType statement_block)
  (#set! indent.matchIndentOf parent.firstChild.startPosition))


; SWITCH STATEMENTS
; =================

; The closing brace of a switch statement's body should match the indentation
; of the line where the switch statement starts.
(switch_statement
  body: (switch_body "}" @match
    (#is? test.last true))
    (#set! indent.matchIndentOf parent.startPosition))

; By default, `case` and `default` need to be indented one level more than their containing
; `switch`.
([
  (switch_case "case" @match)
  (switch_default "default" @match)
  ; We include this one (and check for a switch_statment ancestor) to handle
  ; a commonly encountered error state when the user is in the middle of typing
  ; a switch statement.
  (ERROR "case" @match)
]
  (#is? test.descendantOfType switch_statement)
  (#set! indent.matchIndentOf parent.parent.startPosition)
  (#set! indent.offsetIndent 1)
  (#is-not? test.config "language-typescript.indentation.alignCaseWithSwitch"))

; When this config setting is enabled, `case` and `default` need to be indented
; to match their containing `switch`.

([
  (switch_case "case" @match)
  (switch_default "default" @match)
  ; We include this one (and check for a switch_statment ancestor) to handle
  ; a commonly encountered error state when the user is in the middle of typing
  ; a switch statement.
  (ERROR "case" @match)
]
  (#is? test.descendantOfType switch_statement)
  (#set! indent.matchIndentOf parent.parent.startPosition)
  (#set! indent.offsetIndent 0)
  (#is? test.config "language-typescript.indentation.alignCaseWithSwitch"))

; ONE-LINE CONDITIONALS
; =====================

; An `if` statement without an opening brace should indent the next line…
(if_statement
  condition: (parenthesized_expression ")" @indent
  (#is? test.lastTextOnRow true)
  (#is? test.config "language-typescript.indentation.indentAfterBracelessIf")))
; (as should a braceless `else`…)
("else" @indent
  (#is? test.lastTextOnRow true)
  (#is? test.config "language-typescript.indentation.indentAfterBracelessIf"))

; …and keep that indent level if the user types a comment before the
; consequence…
(if_statement
  consequence: (empty_statement) @match
  (#is-not? test.startsOnSameRowAs parent.startPosition)
  (#set! indent.matchIndentOf parent.startPosition)
  (#set! indent.offsetIndent 1)
  (#is? test.config "language-typescript.indentation.indentAfterBracelessIf"))

; …and keep that indent level after the user starts typing…
(if_statement
  condition: (_) @indent
  consequence: [
    (expression_statement)
    (return_statement)
    (continue_statement)
    (break_statement)
    (throw_statement)
    (debugger_statement)
  ] @match
  ; When an opening curly brace is unpaired, it might get interpreted as part
  ; of an `expression_statement`, for some reason.
  (#not-match? @match "^\\s*{")
  (#set! indent.matchIndentOf parent.startPosition)
  (#set! indent.offsetIndent 1)
  (#is? test.config "language-typescript.indentation.indentAfterBracelessIf"))

; …but dedent after exactly one statement.
(if_statement
  condition: (_) @indent
  consequence: [
    (expression_statement)
    (return_statement)
    (continue_statement)
    (break_statement)
    (throw_statement)
    (debugger_statement)
  ] @dedent.next
  ; When an opening curly brace is unpaired, it might get interpreted as part
  ; of an `expression_statement`, for some reason.
  (#not-match? @dedent.next "^\\s*{")
  (#is? test.config "language-typescript.indentation.indentAfterBracelessIf"))

(else_clause
  [
    (expression_statement)
    (return_statement)
    (continue_statement)
    (break_statement)
    (throw_statement)
    (debugger_statement)
  ] @dedent.next
  (#is-not? test.startsOnSameRowAs parent.startPosition)
  (#is? test.config "language-typescript.indentation.indentAfterBracelessIf"))

; HANGING INDENT ON SPLIT LINES
; =============================

; TODO: We might want to make this configurable behavior with the
; `config` scope test.

; Any of these at the end of a line indicate the next line should be indented…
(["||" "&&"] @indent
  (#is? test.config "language-typescript.indentation.addHangingIndentAfterLogicalOperators")
  (#is? test.lastTextOnRow true))

("?" @indent
  (#is? test.config "language-typescript.indentation.addHangingIndentAfterTernaryOperators")
  (#is? test.lastTextOnRow true))

; …and the line after that should be dedented…
(binary_expression
  ["||" "&&"]
    right: (_) @dedent.next
    (#is? test.config "language-typescript.indentation.addHangingIndentAfterLogicalOperators")
    (#is-not? test.startsOnSameRowAs parent.startPosition)
    ; …unless the right side of the expression spans multiple lines.
    (#is? test.endsOnSameRowAs startPosition))

; …unless it's a ternary, in which case the dedent should wait until the
; alternative clause.
;
; let foo = this.longTernaryCondition() ?
;   consequenceWhichIsItselfRatherLong :
;   alternativeThatIsNotBrief;
;
(ternary_expression
  alternative: (_) @dedent.next
  (#is? test.config "language-typescript.indentation.addHangingIndentAfterTernaryOperators")
  (#is-not? test.startsOnSameRowAs parent.startPosition)
  ; Only dedent the next line if the alternative doesn't itself span multiple
  ; lines.
  (#is? test.endsOnSameRowAs startPosition))


; GENERAL
; =======

; Weed out `}`s that should not signal dedents.
(template_substitution "}" @_IGNORE_ (#set! capture.final true))


; As strange as it may seem to make all of these basic indentation hints
; configurable, some brace styles are incompatible with some of these choices;
; see https://github.com/orgs/pulsar-edit/discussions/249.
("{" @indent
  (#is? test.config "language-typescript.indentation.indentBraces"))
("}" @dedent
  (#is? test.config "language-typescript.indentation.indentBraces"))

("[" @indent
  (#is? test.config "language-typescript.indentation.indentBrackets"))
("]" @dedent
  (#is? test.config "language-typescript.indentation.indentBrackets"))

("(" @indent
  (#is? test.config "language-typescript.indentation.indentParentheses"))
(")" @dedent
  (#is? test.config "language-typescript.indentation.indentParentheses"))


(type_parameters "<" @indent)
(type_parameters ">" @dedent)
(type_arguments "<" @indent)
(type_arguments ">" @dedent)

(switch_case ":" @indent
  (#is? test.lastTextOnRow true))
(switch_default ":" @indent
  (#is? test.lastTextOnRow true))
