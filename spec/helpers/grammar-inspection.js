// Only send data across the parser boundary. Raw captures must include
// candidates that would be discarded during scope resolution.
exports.hasError = (context) => context.getRootSyntaxNode().hasError;

exports.highlights = async (context, { start, end }) => {
  const query = await context.getGrammar().getQuery("highlightsQuery");
  context.signal.throwIfAborted();
  const captures = query.captures(context.getRootSyntaxNode(), {
    startPosition: new context.Point(...start),
    endPosition: new context.Point(...end),
  });
  return captures.map(({ name, node }) => {
    const { row, column } = node.startPosition;
    return { name, row, column };
  });
};

exports.tags = async (context) => {
  const groups = await context.getGrammarQueryCaptureGroups("tagsQuery");
  const group = groups.find(({ grammar }) => grammar === context.getGrammar());
  return group.captures.map(({ name, node, setProperties }) => ({
    name,
    text: name === "name" ? node.text : undefined,
    tag: setProperties?.["symbol.tag"],
  }));
};
