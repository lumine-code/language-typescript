const { describe, beforeEach, afterEach, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

describe("language-typescript conservative indentation", () => {
  let editor;

  beforeEach(async () => {
    const pack = await lumine.packages.activatePackage(path.resolve(__dirname, "../.."));
    for (const grammar of pack.grammars) {
      if (grammar.queryPaths?.indentsQuery) await grammar.getQuery("indentsQuery");
    }
    editor = await lumine.workspace.open();
    editor.setGrammar(lumine.grammars.grammarForScopeName("source.ts"));
    editor.update({ tabLength: 2, softTabs: true });
  });

  afterEach(() => editor?.destroy());

  async function setText(source) {
    editor.setText(source);
    assert.equal(await editor.whenGrammarSettled(), true);
  }

  async function enter(source, expected, row = 0) {
    await setText(source);
    editor.setCursorBufferPosition([row, Infinity]);
    editor.insertText("\n", { autoIndent: true, autoIndentNewline: true });
    await editor.whenGrammarSettled();
    assert.equal(editor.lineTextForBufferRow(row + 1), " ".repeat(expected), source);
    assert.equal(editor.getCursorBufferPosition().column, expected, source);
  }

  for (const scope of ["source.ts", "source.tsx"]) {
    it(`aligns the closing brace of a long ${scope} block independently of object braces`, async () => {
      editor.setGrammar(lumine.grammars.grammarForScopeName(scope));
      const lines = [
        "  function read() {",
        "    const options = {",
        "          key: 42,",
        "         };",
        ...Array.from({ length: 256 }, () => "    use(options);"),
        "        finish();",
        "         }",
      ];
      await setText(lines.join("\n"));
      await editor.autoIndentBufferRows(3, 3);
      assert.equal(editor.lineTextForBufferRow(3), "        };");
      const last = lines.length - 1;
      await editor.autoIndentBufferRows(last, last);
      assert.equal(editor.lineTextForBufferRow(last), "  }");
    });
  }

  it("keeps the closing brace query independent of the number of statements", () => {
    const query = fs.readFileSync(
      path.resolve(__dirname, "../../grammars/typescript-shared-indents.scm"),
      "utf8",
    );
    assert.doesNotMatch(query, /\(statement_block\s+"}"\s+@match\b/);
  });

  it("keeps ambiguous continuations at the current indentation by default", async () => {
    for (const source of [
      "if (ready)",
      "else",
      "const value = test ?",
      "const value = first &&",
      "const value = first ||",
    ]) {
      await enter(source, 0);
    }
  });

  it("still indents unambiguous delimiters and balances one-line constructs", async () => {
    for (const source of ["function run() {", "const values = [", "run("]) await enter(source, 2);
    for (const source of [
      "function run() {}",
      "const value = { nested: [] };",
      "// {",
      "const value = '{';",
    ])
      await enter(source, 0);
  });

  it("keeps a brace on its own line aligned with the conditional", async () => {
    await setText("if (ready)\n{\nrun();\n}");
    await editor.autoIndentBufferRows(0, 3);
    assert.equal(editor.getText(), "if (ready)\n{\n  run();\n}");
  });

  it("keeps unfinished template text separate from recovered code delimiters in TS and TSX", async () => {
    for (const scope of ["source.ts", "source.tsx"]) {
      editor.setGrammar(lumine.grammars.grammarForScopeName(scope));
      for (const source of ["const value = `{", "const value = `text {", "const value = `["])
        await enter(source, 0);
      await enter("function run() {\n  const value = `{", 2, 1);
      await enter("const value = `text`; function run() {", 2);
      await enter("const value = `${run(", 2);
    }
  });

  it("opens case bodies only after a label ending at its colon in TS and TSX", async () => {
    for (const scope of ["source.ts", "source.tsx"]) {
      editor.setGrammar(lumine.grammars.grammarForScopeName(scope));
      for (const label of ["case 1:", "default:"]) {
        await enter("switch (value) {\n  " + label, 4, 1);
        await enter("switch (value) {\n  " + label + " run();", 2, 1);
        await enter("switch (value) {\n  " + label + " run();\n}", 2, 1);
      }
    }
  });

  it("uses the TSX owner's margin after multiline tags", async () => {
    editor.setGrammar(lumine.grammars.grammarForScopeName("source.tsx"));
    await enter("const view = <Box></Box>;", 0);
    await enter('const node = <div\n  prop="value">', 2, 1);
    await enter('const node = <div\n  prop="value"\n  >', 2, 2);
    await enter('const node = <div\n  prop="value" />', 0, 1);
    await enter('const node = <div\n  prop="value"\n/>', 0, 2);
  });

  it("keeps TSX attributes indented while typing their self-closing delimiter", async () => {
    editor.setGrammar(lumine.grammars.grammarForScopeName("source.tsx"));
    for (const [source, row, expected] of [
      ['const node = <div\n  prop="value" ', 1, '  prop="value" />'],
      ['const node = <div\n  prop="value"\n  ', 2, "/>"],
    ]) {
      await setText(source);
      editor.setCursorBufferPosition([row, Infinity]);
      for (const character of "/>") {
        await editor.insertText(character, { autoIndent: true, autoDecreaseIndent: true });
        await editor.whenGrammarSettled();
      }
      assert.equal(editor.lineTextForBufferRow(row), expected);
    }
  });

  it("dedents a closing brace typed after Enter", async () => {
    await enter("function run() {", 2);
    editor.insertText("}", { autoIndent: true, autoDecreaseIndent: true });
    await editor.whenGrammarSettled();
    assert.equal(editor.lineTextForBufferRow(1), "}");
  });

  it("keeps speculative indentation available as an explicit preference", async () => {
    lumine.config.set("language-typescript.indentation.indentAfterBracelessIf", true);
    try {
      await enter("if (ready)", 2);
    } finally {
      lumine.config.unset("language-typescript.indentation.indentAfterBracelessIf");
    }
  });

  it("preserves whitespace inside multiline literals and comments when reindenting", async () => {
    const source =
      "function run() {\n  const text = `head\n       literal {\n raw }\n`;\n  /* comment\n       aligned\n  */\n}";
    await setText(source);
    const before = editor.getText().split("\n");
    await editor.autoIndentBufferRows(0, editor.getLastBufferRow());
    for (const row of [2, 3, 4, 6, 7]) {
      assert.equal(editor.lineTextForBufferRow(row), before[row], String(row));
    }
  });

  it("preserves the contents of template literal types", async () => {
    await setText("type Message = `head\n     raw\n`;");
    await editor.autoIndentBufferRows(0, 2);
    assert.equal(editor.lineTextForBufferRow(1), "     raw");
  });
});
