export function appendCanvasNodes({ nodes, lastNodeNumbers }, additions) {
  const numbers = { ...lastNodeNumbers };
  // Reserve explicit titles first, including titles later in a restored batch.
  const used = new Set([...nodes, ...additions].map(node => node.title || node.humanPromptTitle));
  const named = additions.map(node => {
    if (node.title || node.humanPromptTitle) return node;
    const prefix = node.kind === '剪辑' ? '剪辑台' : node.kind;
    const previous = numbers[node.kind];
    let number = Number.isSafeInteger(previous) && previous > 0 ? previous + 1 : 1;
    while (used.has(prefix + number)) number++;
    numbers[node.kind] = number;
    const title = prefix + number;
    used.add(title);
    return { ...node, title };
  });
  return { nodes: [...nodes, ...named], lastNodeNumbers: numbers };
}
