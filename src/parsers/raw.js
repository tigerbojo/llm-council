export const rawParser = {
  name: 'raw',
  parse(stdout) {
    return stdout.trim();
  },
};
