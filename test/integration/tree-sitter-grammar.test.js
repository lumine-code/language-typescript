const { describe, beforeEach, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");

const highlightsPath = path.join(
  __dirname,
  "../..",
  "grammars",
  "typescript-shared-highlights.scm",
);

describe("WASM Tree-sitter TypeScript grammar", () => {
  beforeEach(async () => {
    await lumine.packages.activatePackage("language-typescript");
  });

  describe("regular grammar", () => {
    it("passes grammar tests", async () => {
      await runGrammarTests(path.join(__dirname, "../../spec/fixtures", "sample.ts"), /\/\//);
    });
  });

  describe("TSX grammar", () => {
    it("passes grammar tests", async () => {
      await runGrammarTests(path.join(__dirname, "../../spec/fixtures", "sample.tsx"), /\/\//);
    });
  });

  it("injects the shared Tree-sitter regex grammar", async () => {
    await lumine.packages.activatePackage("language-regex");

    const grammar = lumine.grammars.grammarForScopeName("source.ts");
    const editor = await lumine.workspace.open();
    editor.setGrammar(grammar);
    editor.setText("const pattern: RegExp = /^([a-z]+)$/;");

    const languageMode = editor.getBuffer().getLanguageMode();
    await languageMode.ready;
    await languageMode.atTransactionEnd();

    const scopesAt = (needle) => {
      const index = editor.getText().indexOf(needle);
      const point = editor.getBuffer().positionForCharacterIndex(index);
      return editor.scopeDescriptorForBufferPosition(point).getScopesArray();
    };

    assert.ok(scopesAt("^").includes("keyword.control.anchor.regexp"));
    assert.ok(scopesAt("+").includes("keyword.operator.quantifier.regexp"));
    assert.ok(scopesAt("$").includes("keyword.control.anchor.regexp"));
  });

  it("keeps unbounded highlight contexts leaf-rooted", () => {
    const query = fs.readFileSync(highlightsPath, "utf8");

    assert.ok(query.includes("(#is? test.childOfType enum_body)"));
    assert.ok(query.includes("(#is? test.childOfType object)"));
    assert.ok(query.includes("(#is? test.childOfType type_arguments)"));
    assert.ok(query.includes("(#is? test.childOfType type_parameters)"));
    assert.ok(query.includes('(#is? test.typeAt "previousNamedSibling regex_pattern")'));
    assert.ok(query.includes('(#set! adjust.endBeforeFirstMatchOf "\\\\r?$")'));
  });
});
