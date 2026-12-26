const { describe, beforeEach, afterEach, it } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");

describe("TypeScript and TSX unfinished template payloads", () => {
  let editor;
  const scopes = ["source.ts", "source.tsx"];

  beforeEach(async () => {
    await lumine.packages.activatePackage(path.resolve(__dirname, "../.."));
    editor = await lumine.workspace.open();
    editor.update({ autoIndent: true, tabLength: 2, softTabs: true });
  });
  afterEach(() => editor?.destroy());

  async function start(scope, source) {
    editor.setGrammar(lumine.grammars.grammarForScopeName(scope));
    editor.setText(source);
    assert.equal(await editor.whenGrammarSettled(), true);
  }

  it("keeps later raw payload margins across repeated Enter, including after interpolation", async () => {
    for (const scope of scopes) {
      for (const source of [
        "const value = `\n      {",
        "const value = `\n      payload [",
        "const value = `head ${value}\n      {",
        "const value = `head ${value} tail\n      [",
      ]) {
        await start(scope, source);
        editor.setCursorBufferPosition([1, Infinity]);
        for (const row of [2, 3]) {
          await editor.insertNewline();
          await editor.whenGrammarSettled();
          assert.equal(editor.lineTextForBufferRow(row), "      ", scope + source);
        }
      }
    }
  });

  it("preserves six-space unfinished and complete payloads during explicit reindent", async () => {
    for (const scope of scopes) {
      for (const source of [
        "const value = `\n      {\n      payload [",
        "const value = `\n      {\n      payload [\n`;",
        "function run() {\n  const value = `\n      {\n      payload [",
        "const value = `head ${value}\n      {\n      payload [",
      ]) {
        await start(scope, source);
        await editor.autoIndentBufferRows(0, editor.getLastBufferRow());
        assert.equal(editor.getText(), source, scope + source);
      }
    }
  });

  it("retains real containers in active interpolations and after complete templates", async () => {
    for (const scope of scopes) {
      for (const source of [
        "const value = `${run(",
        "const value = `text`; function run() {",
        "const value = `head ${value}`; function run() {",
        "const value = `head ${value} ${run(",
        "const value = `head ${value} ${({",
      ]) {
        await start(scope, source);
        editor.moveToEndOfLine();
        await editor.insertNewline();
        await editor.whenGrammarSettled();
        assert.equal(editor.lineTextForBufferRow(1), "  ", scope + source);
      }
    }
  });
});
