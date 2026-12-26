const { describe, beforeEach, afterEach, it } = require("node:test");
const assert = require("node:assert/strict");
const path = require("path");

describe("TypeScript symbol queries", () => {
  let pack;
  let editor;

  beforeEach(async () => {
    pack = await lumine.packages.activatePackage(path.resolve(__dirname, "../.."));
  });

  afterEach(() => editor?.destroy());

  for (const scopeName of ["source.ts", "source.tsx"]) {
    it(`captures both enclosing ${scopeName} symbols from inside a method body`, async () => {
      const grammar = pack.grammars.find((item) => item.scopeName === scopeName);
      assert.equal(grammar.queryPaths.tagsQuerySupportsLocalPath, true);
      const body = scopeName === "source.tsx" ? "return <div>🧪</div>;" : 'return "🧪";';
      const source = ["class Outer {", "  inner() {", `    ${body}`, "  }", "}"].join("\r\n");
      const query = await grammar.getQuery("tagsQuery");
      const parser = grammar.createParser(await grammar.getLanguage());
      try {
        const tree = await parser.parse(source);
        assert.equal(tree.rootNode.hasError, false);
        const matches = query.matches(tree.rootNode, {
          startPosition: { row: 2, column: 5 },
          endPosition: { row: 2, column: 7 },
        });
        const path = matches
          .map(({ captures }) => {
            const definition = captures.find(({ name }) => name.startsWith("definition."));
            const label = captures.find(({ name }) => name === "name");
            assert.equal(captures.length, 2);
            assert.equal(definition.node.range.containsRange(label.node.range), true);
            return [definition.name, label.node.text];
          })
          .sort();
        assert.deepEqual(path, [
          ["definition.class", "Outer"],
          ["definition.method", "inner"],
        ]);
      } finally {
        parser.close();
      }
    });

    it(`keeps ${scopeName} arrow-function symbols independent of preceding comments`, async () => {
      const grammar = pack.grammars.find((item) => item.scopeName === scopeName);
      const source = `${Array.from({ length: 3000 }, (_, i) => `// documentation ${i}\n`).join("")}const value = () => {};`;
      const query = await grammar.getQuery("tagsQuery");
      const parser = grammar.createParser(await grammar.getLanguage());
      const tree = await parser.parse(source);
      try {
        assert.equal(tree.rootNode.hasError, false);
        assert.deepEqual(
          query.captures(tree.rootNode, {
            startPosition: { row: 1500, column: 0 },
            endPosition: { row: 1506, column: 0 },
          }),
          [],
        );
        assert.equal(query.didExceedMatchLimit(), false);
      } finally {
        parser.close();
      }
      editor = await lumine.workspace.open();
      editor.setGrammar(grammar);
      editor.setText(source);
      const groups = await editor.getGrammarQueryCaptureGroups("tagsQuery");
      const captures = groups.find((group) => group.grammar === grammar).captures;
      assert.deepEqual(
        captures.map(({ name }) => name),
        ["definition.function", "name"],
      );
      assert.equal(captures.find(({ name }) => name === "name").node.text, "value");
    });
  }

  it("preserves TypeScript declarations and their explicit symbol kinds", async () => {
    const grammar = pack.grammars.find(({ scopeName }) => scopeName === "source.ts");
    editor = await lumine.workspace.open();
    editor.setGrammar(grammar);
    editor.setText(
      "// module documentation\nmodule Scope {}\ninterface Shape {}\nclass Example { method() {} }\nfunction declared() {}\nconst arrow = () => {};",
    );
    const groups = await editor.getGrammarQueryCaptureGroups("tagsQuery");
    const captures = groups.find((group) => group.grammar === grammar).captures;
    const names = captures.filter(({ name }) => name === "name");
    assert.deepEqual(
      names.map(({ node }) => node.text),
      ["Scope", "Shape", "Example", "method", "declared", "arrow"],
    );
    assert.deepEqual(
      names.slice(0, 5).map(({ setProperties }) => setProperties["symbol.tag"]),
      ["module", "interface", "class", "method", "function"],
    );
  });
});
