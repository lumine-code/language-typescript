const { describe, beforeEach, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");

const packagePath = (name) => {
  const sibling = path.resolve(__dirname, "../../..", name);
  return fs.existsSync(sibling) ? sibling : name;
};

describe("TypeScript combined regex injections", () => {
  beforeEach(async () => {
    await lumine.packages.activatePackage("language-regex");
    await lumine.packages.activatePackage("language-typescript");
  });

  async function editorFor(text, scope = "source.ts") {
    const editor = await lumine.workspace.open();
    editor.setGrammar(lumine.grammars.grammarForScopeName(scope));
    editor.setText(text);
    await editor.languageMode.ready;
    await editor.languageMode.atTransactionEnd();
    return editor;
  }

  function regexLayers(editor) {
    return editor.languageMode
      .getAllInjectionLayers()
      .filter((layer) => layer.grammar.scopeName === "source.regexp");
  }

  function scopesAt(editor, needle) {
    const index = editor.getText().indexOf(needle);
    return editor
      .scopeDescriptorForBufferPosition(editor.getBuffer().positionForCharacterIndex(index))
      .getScopesArray();
  }

  it("groups template fragments and rechecks their owner in TypeScript and TSX", async () => {
    for (const name of ["language-html", "language-css"]) {
      await lumine.packages.activatePackage(packagePath(name));
    }
    for (const scope of ["source.ts", "source.tsx"]) {
      const editor = await editorFor("const view = HTML`<b>${name}</b>`;", scope);
      try {
        const layers = () => editor.languageMode.getAllInjectionLayers();
        assert.equal(layers().length, 1);
        assert.equal(layers()[0].grammar.scopeName, "text.html.basic");
        assert.equal(layers()[0].getCurrentRanges().length, 2);
        assert.ok(!scopesAt(editor, "name").includes("text.html.basic"));
        const buffer = editor.getBuffer();
        const index = editor.getText().indexOf("HTML");
        buffer.setTextInRange(
          [buffer.positionForCharacterIndex(index), buffer.positionForCharacterIndex(index + 4)],
          "styled.div",
        );
        await editor.languageMode.atGrammarSettlement();
        assert.equal(layers().length, 1);
        assert.equal(layers()[0].grammar.scopeName, "source.css");
      } finally {
        editor.destroy();
      }
    }
  });

  it("limits shared regex layers in TypeScript and TSX without losing boundary scopes", async () => {
    const source = Array.from(
      { length: 300 },
      (_, index) => `const pattern_${index} = /^value_${index}+$/;`,
    ).join("\n");
    for (const scope of ["source.ts", "source.tsx"]) {
      const editor = await editorFor(source, scope);
      try {
        assert.equal(regexLayers(editor).length, 3);
        assert.deepEqual(
          regexLayers(editor)
            .map((layer) => layer.getCurrentRanges().length)
            .sort((a, b) => b - a),
          [128, 128, 44],
        );
        for (const index of [127, 128, 255, 256, 299]) {
          const offset = source.indexOf(`value_${index}+`) + `value_${index}`.length;
          const position = editor.getBuffer().positionForCharacterIndex(offset);
          assert.ok(
            editor
              .scopeDescriptorForBufferPosition(position)
              .getScopesArray()
              .includes("keyword.operator.quantifier.regexp"),
          );
        }
      } finally {
        editor.destroy();
      }
    }
  });

  it("combines valid patterns while isolating partial syntax", async () => {
    const editor = await editorFor(
      "const partial = /(?<name>/;\nconst safe = /x+/;\nconst other = /y*/;",
    );
    assert.equal(regexLayers(editor).length, 2);
    assert.ok(!scopesAt(editor, "const safe").includes("meta.group.capturing.named.regexp"));
    assert.ok(scopesAt(editor, "+").includes("keyword.operator.quantifier.regexp"));
    const buffer = editor.getBuffer();
    const index = editor.getText().indexOf("(?<name>");
    buffer.setTextInRange(
      [buffer.positionForCharacterIndex(index), buffer.positionForCharacterIndex(index + 8)],
      "(?<name>x)",
    );
    await editor.languageMode.atTransactionEnd();
    assert.equal(regexLayers(editor).length, 1);
  });

  it("checks flags and restores the shared layer when an invalid flag is removed", async () => {
    const editor = await editorFor(
      "const partial = /x/gg;\nconst safe = /y+/;\nconst other = /z*/;",
    );
    assert.equal(regexLayers(editor).length, 2);
    const buffer = editor.getBuffer();
    const index = editor.getText().indexOf("gg");
    buffer.setTextInRange(
      [buffer.positionForCharacterIndex(index), buffer.positionForCharacterIndex(index + 2)],
      "g",
    );
    await editor.languageMode.atTransactionEnd();
    assert.equal(regexLayers(editor).length, 1);
  });

  it("keeps oversized patterns isolated without unbounded syntax validation", async () => {
    const editor = await editorFor(`const large = /${"a".repeat(17000)}/;\nconst safe = /x+/;`);
    assert.equal(regexLayers(editor).length, 2);
  });

  it("keeps legacy escapes and trailing backreferences out of the shared lexer stream", async () => {
    for (const separator of ["; const b = ", ";\nconst b = "]) {
      for (const [first, second] of [
        [String.raw`\x`, "41"],
        [String.raw`\c`, "A"],
        [String.raw`(a)\1`, "1"],
      ]) {
        const editor = await editorFor(
          `const a = /${first}/${separator}/${second}/; const safe = /z+/;`,
        );
        assert.equal(regexLayers(editor).length, 2);
        assert.ok(
          !scopesAt(editor, "const b").includes("constant.character.escape.backslash.regexp"),
        );
        editor.destroy();
      }
    }
  });

  it("isolates Unicode sets and unsupported group-name syntax", async () => {
    for (const literal of [String.raw`/[[a-z]--[aeiou]]/v`, "/(?<ż>a)/u", String.raw`/\k<ż>/`]) {
      const editor = await editorFor(`const a = ${literal}; const safe = /x+/;`);
      assert.equal(regexLayers(editor).length, 2);
      assert.ok(!scopesAt(editor, "const safe").includes("meta.group.capturing.named.regexp"));
      editor.destroy();
    }
  });
});
