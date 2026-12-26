const { describe, beforeEach, afterEach, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { Point } = require("lumine");

const HIGHLIGHTS_PATH = path.join(
  __dirname,
  "../..",
  "grammars",
  "typescript-shared-highlights.scm",
);

describe("TypeScript Tree-sitter highlights", () => {
  let editor;
  let languageMode;

  beforeEach(async () => {
    await lumine.packages.activatePackage("language-typescript");
  });

  afterEach(() => editor?.destroy());

  async function setUp(text, fileName = "highlights.ts") {
    editor = await lumine.workspace.open(fileName);
    editor.setText(text);
    languageMode = editor.getBuffer().languageMode;
    await languageMode.ready;
  }

  function indexOfOccurrence(needle, occurrence = 0) {
    const text = editor.getText();
    let index = -1;
    for (let count = 0; count <= occurrence; count++) {
      index = text.indexOf(needle, index + 1);
    }
    assert.notEqual(index, -1);
    return index;
  }

  function scopesIn(needle, offset = 0, occurrence = 0) {
    const index = indexOfOccurrence(needle, occurrence) + offset;
    const point = editor.getBuffer().positionForCharacterIndex(index);
    return editor.scopeDescriptorForBufferPosition(point).getScopesArray();
  }

  async function rawCaptures(startRow, endRow) {
    const options =
      startRow == null
        ? undefined
        : {
            startPosition: new Point(startRow, 0),
            endPosition: new Point(endRow, 0),
          };
    return capturesInRange(options);
  }

  async function capturesInRange(options) {
    const query = await editor.getGrammar().getQuery("highlightsQuery");
    const root = editor.getSyntaxNodeAtBufferPosition([0, 0], (node) => !node.parent);
    return query.captures(root, options);
  }

  function rootHasError() {
    return editor.getSyntaxNodeAtBufferPosition([0, 0], (node) => !node.parent).hasError;
  }

  function expectDelimiterScopes(needle, beginScope, endScope, occurrence = 0) {
    const openingScopes = scopesIn(needle, 0, occurrence);
    const closingScopes = scopesIn(needle, needle.length - 1, occurrence);

    assert.ok(openingScopes.includes(beginScope));
    assert.ok(!openingScopes.includes(endScope));
    assert.ok(closingScopes.includes(endScope));
    assert.ok(!closingScopes.includes(beginScope));
  }

  for (const [fileName, scope] of [
    ["highlights.ts", "ts"],
    ["highlights.tsx", "ts.tsx"],
  ]) {
    it(`distinguishes function arrows from callable type arrows in ${fileName}`, async () => {
      await setUp(
        [
          "const arrow = () => 1;",
          "type Callback = (value: number) => number;",
          "type Constructor = abstract new (value: number) => Widget;",
        ].join("\n"),
        fileName,
      );

      const positions = ["=> 1", "=> number", "=> Widget"].map((arrow) =>
        editor.getBuffer().positionForCharacterIndex(indexOfOccurrence(arrow)),
      );
      const descriptors = await editor.getScopeDescriptorsForBufferPositions(positions);
      const [runtimeArrow, ...typeArrows] = descriptors.map((descriptor) =>
        descriptor.getScopesArray(),
      );
      assert.ok(runtimeArrow.includes(`punctuation.function.arrow.${scope}`));
      assert.ok(!runtimeArrow.includes(`storage.type.arrow.${scope}`));

      for (const scopes of typeArrows) {
        assert.ok(scopes.includes(`storage.type.arrow.${scope}`));
        assert.ok(!scopes.includes(`punctuation.function.arrow.${scope}`));
      }
    });
  }

  it("preserves enum, object, generic, string, template, and regex scopes", async () => {
    await setUp(
      [
        "enum Status { Ready, Done = 1 }",
        "const item = 1;",
        "const object = { item };",
        "function identity<T, U>(value: T): U { return value as unknown as U; }",
        "const result = identity<T, U>(item);",
        'const doubleValue = "value";',
        'const emptyDouble = "";',
        "const singleValue = 'value';",
        "const emptySingle = '';",
        "const templateValue = `value ${item}`;",
        "const emptyTemplate = ``;",
        "type Label = `value-${Status}`;",
        "type EmptyLabel = ``;",
        "const pattern = /value+/gi;",
        "// comment",
        "const next = true;",
      ].join("\r\n"),
    );

    assert.ok(scopesIn("Ready").includes("variable.declaration.enum.ts"));
    assert.ok(scopesIn("Done").includes("variable.declaration.enum.ts"));
    assert.ok(scopesIn("{ item }", 2).includes("entity.other.attribute-name.shorthand.ts"));

    for (const occurrence of [0, 1]) {
      assert.ok(
        scopesIn("<T, U>", 0, occurrence).includes(
          "punctuation.definition.parameters.begin.bracket.angle.ts",
        ),
      );
      assert.ok(
        scopesIn("<T, U>", 5, occurrence).includes(
          "punctuation.definition.parameters.end.bracket.angle.ts",
        ),
      );
    }

    expectDelimiterScopes(
      '"value"',
      "punctuation.definition.string.begin.ts",
      "punctuation.definition.string.end.ts",
    );
    expectDelimiterScopes(
      '""',
      "punctuation.definition.string.begin.ts",
      "punctuation.definition.string.end.ts",
    );
    expectDelimiterScopes(
      "'value'",
      "punctuation.definition.string.begin.ts",
      "punctuation.definition.string.end.ts",
    );
    expectDelimiterScopes(
      "''",
      "punctuation.definition.string.begin.ts",
      "punctuation.definition.string.end.ts",
    );
    expectDelimiterScopes(
      "`value ${item}`",
      "punctuation.definition.string.begin.ts",
      "punctuation.definition.string.end.ts",
    );
    expectDelimiterScopes(
      "``",
      "punctuation.definition.string.begin.ts",
      "punctuation.definition.string.end.ts",
    );
    expectDelimiterScopes(
      "`value-${Status}`",
      "punctuation.delimiter.string.begin.ts",
      "punctuation.delimiter.string.end.ts",
    );
    assert.ok(scopesIn("${Status}").includes("punctuation.section.embedded.begin.ts"));
    assert.ok(scopesIn("${Status}", 2).includes("meta.embedded.line.interpolation.ts"));
    expectDelimiterScopes(
      "``",
      "punctuation.delimiter.string.begin.ts",
      "punctuation.delimiter.string.end.ts",
      1,
    );
    expectDelimiterScopes(
      "/value+/",
      "punctuation.definition.string.begin.ts",
      "punctuation.definition.string.end.ts",
    );

    assert.ok(!scopesIn("const next").includes("comment.line.double-slash.ts"));
  });

  it("returns local closing captures when multiline parents start before the query range", async () => {
    await setUp(
      [
        "const result = factory<",
        "  Alpha,",
        "  Beta,",
        "  Gamma",
        ">();",
        "const message = `start",
        "middle",
        "end`;",
      ].join("\n"),
    );

    const typeCaptures = (await rawCaptures(2, 5)).filter(
      (capture) => capture.name.startsWith("punctuation.") && capture.name.includes(".parameters."),
    );
    assert.equal(
      typeCaptures.every(
        (capture) => capture.node.startPosition.row >= 2 && capture.node.startPosition.row < 5,
      ),
      true,
    );
    assert.equal(
      typeCaptures.some(
        (capture) =>
          capture.name === "punctuation.definition.parameters.end.bracket.angle.ts" &&
          capture.node.startPosition.row === 4,
      ),
      true,
    );

    const templateCaptures = (await rawCaptures(6, 8)).filter((capture) =>
      capture.name.startsWith("punctuation.definition.string."),
    );
    assert.equal(
      templateCaptures.every(
        (capture) => capture.node.startPosition.row >= 6 && capture.node.startPosition.row < 8,
      ),
      true,
    );
    assert.equal(
      templateCaptures.some(
        (capture) =>
          capture.name === "punctuation.definition.string.end.ts" &&
          capture.node.startPosition.row === 7,
      ),
      true,
    );
  });

  it("keeps large destructuring patterns locally rooted", async () => {
    await setUp("function generated({ key, fallback = 1, ...rest }) {}");
    assert.ok(scopesIn("key").includes("variable.parameter.destructuring.ts"));
    assert.ok(scopesIn("fallback").includes("variable.parameter.destructuring.with-default.ts"));
    assert.ok(scopesIn("rest").includes("variable.parameter.destructuring.rest.ts"));

    await setUp(
      "const { key: alias, shorthand, fallback: defaulted = 1 } = source;\n" +
        "const [first, second = 2] = values;",
    );
    assert.ok(scopesIn("key").includes("entity.other.attribute-name.ts"));
    assert.ok(scopesIn("alias").includes("variable.other.assignment.destructuring.ts"));
    assert.ok(scopesIn("shorthand").includes("variable.other.assignment.destructuring.ts"));
    assert.ok(scopesIn("defaulted").includes("variable.other.assignment.destructuring.ts"));
    assert.ok(scopesIn("first").includes("variable.other.assignment.destructuring.ts"));
    assert.ok(scopesIn("second").includes("variable.other.assignment.destructuring.ts"));

    const objectLines = ["const {"];
    for (let index = 0; index < 6000; index++) {
      objectLines.push(`  item${index}${index < 5999 ? "," : ""}`);
    }
    objectLines.push("} = source;");
    editor.setText(objectLines.join("\r\n"));
    await languageMode.atTransactionEnd();

    let captures = await rawCaptures(3000, 3006);
    assert.ok(captures.length <= 32);
    assert.equal(
      captures.every(
        (capture) =>
          capture.node.startPosition.row >= 3000 && capture.node.startPosition.row < 3006,
      ),
      true,
    );

    const arrayLines = ["const ["];
    for (let index = 0; index < 6000; index++) {
      arrayLines.push(`  item${index}${index < 5999 ? "," : ""}`);
    }
    arrayLines.push("] = source;");
    editor.setText(arrayLines.join("\r\n"));
    await languageMode.atTransactionEnd();

    captures = await rawCaptures(3000, 3006);
    assert.ok(captures.length <= 24);
    assert.equal(
      captures.every(
        (capture) =>
          capture.node.startPosition.row >= 3000 && capture.node.startPosition.row < 3006,
      ),
      true,
    );

    const query = fs.readFileSync(HIGHLIGHTS_PATH, "utf8");
    assert.ok(query.includes("(#is? test.childOfType object_pattern)"));
    assert.ok(query.includes('(#is? test.typeAt "parent.parent object_pattern")'));
    assert.ok(query.includes("(#is? test.childOfType array_pattern)"));
    assert.doesNotMatch(query, /^\((?:object_pattern|array_pattern)\s+\(/m);
    assert.ok(!query.includes("pattern: (object_pattern"));
    assert.doesNotMatch(
      query,
      /\(for_in_statement[\s\S]{0,160}left: \((?:object_pattern|array_pattern)/,
    );
  });

  it("keeps tile captures local inside a large type-argument parent", async () => {
    const lines = ["type Result = Factory<"];
    for (let index = 0; index < 6000; index++) lines.push(`  Type${index},`);
    lines.push(">;");
    await setUp(lines.join("\r\n"));

    const captures = await rawCaptures(3000, 3006);
    assert.ok(captures.length <= 16);
    assert.equal(
      captures.every(
        (capture) =>
          capture.node.startPosition.row >= 3000 && capture.node.startPosition.row < 3006,
      ),
      true,
    );
  });

  it("keeps template escapes local inside a 6000-line template string", async () => {
    const lines = ["const value = `", ...Array.from({ length: 6000 }, () => "  \\n"), "`;"];
    await setUp(lines.join("\r\n"));
    assert.equal(rootHasError(), false);
    assert.ok(
      editor
        .scopeDescriptorForBufferPosition([1, 2])
        .getScopesArray()
        .includes("constant.character.escape.ts"),
    );

    const startRow = 2998;
    const endRow = startRow + 6;
    const captures = await rawCaptures(startRow, endRow);
    assert.ok(captures.length <= 24);
    assert.equal(
      captures
        .filter(({ name }) => name === "constant.character.escape.ts")
        .every(({ node }) => node.startPosition.row >= startRow && node.startPosition.row < endRow),
      true,
    );

    const query = fs.readFileSync(HIGHLIGHTS_PATH, "utf8");
    assert.doesNotMatch(query, /\(template_string\s+\(escape_sequence\)/);
    assert.doesNotMatch(query, /\(template_string\s+"`"/);
    assert.ok(query.includes('(#is? test.childOfType "string template_string")'));
  });

  it("keeps ordinary string escapes local within one soft-wrapped row", async () => {
    const escapeCount = 20000;
    const prefix = 'const value = "';
    await setUp(`${prefix}${"\\n".repeat(escapeCount)}";`);
    assert.equal(rootHasError(), false);

    const startColumn = prefix.length + escapeCount;
    assert.ok(
      editor
        .scopeDescriptorForBufferPosition([0, startColumn])
        .getScopesArray()
        .includes("constant.character.escape.ts"),
    );
    const captures = await capturesInRange({
      startPosition: new Point(0, startColumn),
      endPosition: new Point(0, startColumn + 12),
    });
    const escapes = captures.filter(({ name }) => name === "constant.character.escape.ts");
    assert.equal(escapes.length, 6);
    assert.equal(
      escapes.every(
        ({ node }) =>
          node.startPosition.column >= startColumn && node.startPosition.column < startColumn + 12,
      ),
      true,
    );

    const query = fs.readFileSync(HIGHLIGHTS_PATH, "utf8");
    assert.doesNotMatch(query, /\(string\s+\(escape_sequence\)/);
    assert.doesNotMatch(query, /\(string\s+["']/);
    assert.ok(query.includes('(#is? test.textAt "firstChild \\"")'));
    assert.ok(query.includes('(#is? test.childOfType "string template_string")'));
  });

  it("keeps template literal type interpolations local", async () => {
    const lines = [
      "type Value = `",
      ...Array.from({ length: 6000 }, (_, index) => `  \${Type${index}}`),
      "`;",
    ];
    await setUp(lines.join("\r\n"));
    assert.equal(rootHasError(), false);

    const startRow = 2998;
    const endRow = startRow + 6;
    const captures = await rawCaptures(startRow, endRow);
    assert.ok(captures.length <= 72);
    assert.equal(
      captures
        .filter(
          ({ name }) =>
            name.startsWith("punctuation.section.embedded.") || name.startsWith("meta.embedded."),
        )
        .every(({ node }) => node.startPosition.row >= startRow && node.startPosition.row < endRow),
      true,
    );

    const query = fs.readFileSync(HIGHLIGHTS_PATH, "utf8");
    assert.doesNotMatch(query, /\(template_literal_type\s+"`"/);
    assert.doesNotMatch(query, /\(template_literal_type\s+\(template_type/);
    assert.ok(query.includes("((template_type) @meta.embedded.line.interpolation._LANG_"));
  });
});
