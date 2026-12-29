
; JSX
; ===

(jsx_opening_element [">"] @indent)

; Support things like…
; <div
;   className={'foo'}
;   onClick={onClick}
; >
(jsx_opening_element ["<"] @indent
  (#is-not? test.startsOnSameRowAs parent.lastChild.startPosition))
(jsx_opening_element ">" @match
  (#is-not? test.startsOnSameRowAs parent.startPosition)
  (#set! indent.match parent.startPosition))
(jsx_opening_element ">" @match.next
  (#is-not? test.startsOnSameRowAs parent.startPosition)
  (#is? test.lastTextOnRow true)
  (#set! indent.match parent.startPosition)
  (#set! indent.offset 1))

; Keep a complete inline pair balanced for the next Enter. A closing tag
; on its own row follows the opening tag even after deeply indented text.
; A missing recovery token must not dedent a partially typed tag.
((jsx_closing_element ">") @dedent
  (#is? test.textAt "lastChild >"))

((jsx_closing_element ">") @match
  (#is? test.typeAt "parent jsx_element")
  (#is? test.textAt "lastChild >")
  (#set! indent.match parent.startPosition))

; Support things like…
; <img
;   height={40}
;   width={40}
;   alt={'foo'}
; />
(jsx_self_closing_element "<" @indent
  (#is-not? test.startsOnSameRowAs parent.lastChild.startPosition))

; Align a delimiter-only row and resume the owner's margin after the tag.
; Inline attributes keep their own continuation indentation while typing.
(jsx_self_closing_element "/>" @match @match.next
  (#is-not? test.startsOnSameRowAs parent.startPosition)
  (#is? test.lastTextOnRow true)
  (#set! indent.match parent.startPosition))
