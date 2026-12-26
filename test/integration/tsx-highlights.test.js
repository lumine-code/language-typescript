const { describe, beforeEach, afterEach, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { Point } = require("lumine");

const HIGHLIGHTS_PATH = path.join(__dirname, "../..", "grammars", "tsx-highlights.scm");

describe("TSX Tree-sitter highlights", () => {
  let editor;

  beforeEach(async () => {
    await lumine.packages.activatePackage("language-typescript");
  });

  afterEach(() => editor?.destroy());

  async function setUp(text) {
    editor = await lumine.workspace.open("component.tsx");
    editor.setText(text);
    await editor.getBuffer().languageMode.ready;
  }

  async function rawCaptures(startRow, endRow) {
    const query = await editor.getGrammar().getQuery("highlightsQuery");
    const root = editor.getSyntaxNodeAtBufferPosition([0, 0], (node) => !node.parent);
    return query.captures(root, {
      startPosition: new Point(startRow, 0),
      endPosition: new Point(endRow, 0),
    });
  }

  function expectLocalAttributeTile(captures) {
    const localCaptures = captures.filter((capture) => capture.node.startPosition.row >= 3000);
    assert.ok(captures.length <= 60);
    assert.ok(localCaptures.length > 0);
    assert.equal(
      localCaptures.every((capture) => capture.node.startPosition.row < 3006),
      true,
    );
  }

  it("preserves tag scopes around JSX callbacks and quoted attributes", async () => {
    await setUp('const node = <Namespace.Widget onClick={() => value} label="=>" />;');

    const line = editor.lineTextForBufferRow(0);
    const positions = ["Namespace.Widget", "<", "/>", "=> value", '=>"'].map((text) => [
      0,
      line.indexOf(text),
    ]);
    const descriptors = await editor.getScopeDescriptorsForBufferPositions(positions);
    const [tagName, tagStart, tagEnd, callbackArrow, quotedArrow] = descriptors.map((descriptor) =>
      descriptor.getScopesArray(),
    );

    assert.ok(tagName.includes("entity.name.tag.ts.tsx"));
    assert.ok(!tagName.includes("support.other.object.ts.tsx"));
    assert.ok(tagStart.includes("punctuation.definition.tag.begin.ts.tsx"));
    assert.ok(tagEnd.includes("punctuation.definition.tag.end.ts.tsx"));
    assert.ok(callbackArrow.includes("punctuation.function.arrow.ts.tsx"));
    assert.ok(!callbackArrow.includes("storage.type.arrow.ts.tsx"));
    assert.ok(quotedArrow.includes("string.quoted.double.ts.tsx"));
    assert.ok(!quotedArrow.includes("punctuation.function.arrow.ts.tsx"));
    assert.ok(!quotedArrow.includes("storage.type.arrow.ts.tsx"));
  });

  it("keeps large opening and self-closing tags leaf-rooted", async () => {
    const opening = ["const node = (<Namespace.Widget"];
    for (let index = 0; index < 6000; index++) {
      opening.push(`  property${index}="value"`);
    }
    opening.push(">content</Namespace.Widget>);");
    await setUp(opening.join("\r\n"));
    expectLocalAttributeTile(await rawCaptures(3000, 3006));

    const selfClosing = ["const node = (<Namespace.Widget"];
    for (let index = 0; index < 6000; index++) {
      selfClosing.push(`  property${index}="value"`);
    }
    selfClosing.push("/>);");
    editor.setText(selfClosing.join("\r\n"));
    await editor.getBuffer().languageMode.atTransactionEnd();
    expectLocalAttributeTile(await rawCaptures(3000, 3006));

    const query = fs.readFileSync(HIGHLIGHTS_PATH, "utf8");
    assert.ok(query.includes("(#is? test.childOfType jsx_opening_element)"));
    assert.ok(query.includes("(#is? test.childOfType jsx_self_closing_element)"));
    assert.doesNotMatch(query, /\(jsx_(?:opening|self_closing)_element\s+"[</]"/);
  });
});
