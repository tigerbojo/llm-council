export const codexJsonlParser = {
  name: 'codex-jsonl',
  parse(stdout) {
    const lines = stdout.trim().split('\n');
    const texts = [];

    for (const line of lines) {
      try {
        const event = JSON.parse(line);
        if (event.type === 'item.completed' && event.item?.text) {
          texts.push(event.item.text);
        }
      } catch {
        // Skip non-JSON lines (e.g. "Reading additional input from stdin...")
      }
    }

    if (texts.length === 0) {
      throw new Error('No item.completed events found in Codex JSONL output');
    }

    return texts.join('\n');
  },
};
