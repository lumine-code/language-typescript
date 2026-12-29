const { describe, afterEach, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

describe("Stable injection content edits", () => {
  let editor;
  const fixtures = [
    ["source.ts", "const sheet = css`\n.box {\n    color: sampleword;\n}\n`;\n", "language-css"],
    ["source.tsx", "const sheet = css`\n.box {\n    color: sampleword;\n}\n`;\n", "language-css"],
  ];
  const packagePath = (name) => {
    const sibling = path.resolve(__dirname, "../../..", name);
    return fs.existsSync(sibling) ? sibling : name;
  };
  afterEach(() => editor?.destroy());
  for (const scope of ["source.ts", "source.tsx"]) {
    it(`keeps typed words distinct from closing delimiters in ${scope}`, async () => {
      await lumine.packages.activatePackage(packagePath("language-typescript"));
      editor = await lumine.workspace.open();
      editor.update({ tabLength: 2, softTabs: true, autoIndent: true });
      lumine.grammars.assignLanguageMode(editor.getBuffer(), scope);
      const check = async (before, character, lastLine) => {
        editor.setText(before);
        await editor.whenGrammarSettled();
        editor.setCursorBufferPosition([Infinity, Infinity]);
        editor.getBuffer().clearUndoStack();
        await editor.insertText(character, { autoDecreaseIndent: true });
        await editor.whenGrammarSettled();
        assert.equal(editor.lineTextForBufferRow(editor.getLastBufferRow()), lastLine, before);
        const result = editor.getText();
        editor.undo();
        assert.equal(editor.getText(), before);
        editor.redo();
        assert.equal(editor.getText(), result);
        await editor.whenGrammarSettled();
      };
      await check("type Options<\n  T,\n    ", ">", ">");
      await check("type Options<\n    Ł", ">", "    Ł>");
      await check("type Options<\n  Ł,\n    ", ">", ">");
      await check("type Key = `key`;\nfunction f() {\n    łód", "ź", "    łódź");
      await check("type Options<\n    T", ">", "    T>");
      await check("let v: Holder<\n  T,\n    ", ">", ">");
      await check(
        "type Route<T> = `head ${T}`;\nfunction f() {\n    let loca",
        "l",
        "    let local",
      );
      if (scope === "source.tsx") {
        await check("const v = <Box\n    tytuł={1}\n    /", ">", "/>");
        await check("const v = <Box\n    name={1}\n    /", ">", "/>");
        await check("const v = <Box\n    name={1}\n    ", ">", ">");
        await check('const v = <Box\n    prop="val" /', ">", '    prop="val" />');
        await check("const v = <div>\n    </div", ">", "</div>");
        const nested = "const view = <Box>\n  <Row>\n        {łódź}\n        </Ro";
        await check(nested, "w", "        </Row");
        await check(nested + "w", ">", "  </Row>");
      }
      const key = "language-typescript.indentation.indentAfterBracelessIf";
      await check("if (ready)\n    run", "s", "    runs");
      try {
        lumine.config.set(key, true);
        await check("if (ready)\n    run", "s", "  runs");
      } finally {
        lumine.config.unset(key);
      }
    });
  }

  for (const [index, [scope, source, ...dependencies]] of fixtures.entries())
    it(`preserves real parser ownership while editing ${scope} (fixture ${index + 1})`, async () => {
      for (const name of new Set(["language-typescript", ...dependencies]))
        await lumine.packages.activatePackage(packagePath(name));
      const policy = require("../../lib/content-edit-policy");
      editor = await lumine.workspace.open();
      editor.setText(source);
      lumine.grammars.assignLanguageMode(editor.getBuffer(), scope);
      await editor.whenGrammarSettled();
      const buffer = editor.getBuffer();
      const layers = () =>
        editor.analyzeSyntax(
          require.resolve("../../spec/helpers/content-edit-inspection"),
          "layers",
        );
      const initial = await layers();
      assert.ok(initial.length > 0);
      const originals = initial.map((layer) => ({
        scope: layer.scopeName,
        ranges: layer.ranges.map((range) => buffer.markRange(range, { invalidate: "never" })),
      }));
      const start = source.indexOf("sampleword") + 4;
      const point = buffer.positionForCharacterIndex(start);
      const originalLine = buffer.lineForRow(point.row);
      const before = originalLine.slice(0, point.column),
        after = originalLine.slice(point.column);
      try {
        for (const text of ["a", "r", "f", " "]) {
          assert.equal(policy({ before, oldText: "", newText: text, after }), true);
          buffer.insert(point, text);
          await editor.whenGrammarSettled();
          assert.deepEqual(
            (await layers()).map((layer) => [layer.scopeName, layer.ranges]),
            originals.map((item) => [
              item.scope,
              item.ranges.map((marker) => marker.getRange().serialize()),
            ]),
          );
          buffer.delete([point, point.translate([0, text.length])]);
          await editor.whenGrammarSettled();
        }
        for (const text of ["\n", "\\", "'", "<", "{"])
          assert.equal(policy({ before, oldText: "", newText: text, after }), false);
        assert.equal(editor.getText(), source);
      } finally {
        for (const item of originals) for (const marker of item.ranges) marker.destroy();
      }
    });
});
