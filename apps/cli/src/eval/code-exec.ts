import type { Suite } from './suites.ts';


/** Execution and grading are performed only by the configured isolated-code capability. */
export const codeExecSuite: Suite = {
  kind: 'isolated-code',
  promptVersion: 'code-exec-2',
  maxTokens: 512,
  needsEndSignal: true,
  localSource: '../../../../scripts/benchmarks/code-exec-v1.jsonl',
  items(source, count) {
    const rows = source.trim().split('\n').map((line) => {
      const row: unknown = JSON.parse(line);
      if (typeof row !== 'object' || row === null || Array.isArray(row)
          || Object.keys(row).sort().join(',') !== 'function,id,prompt,tests'
          || !('id' in row) || typeof row.id !== 'string' || !row.id
          || !('function' in row) || typeof row.function !== 'string' || !/^[A-Za-z_][A-Za-z0-9_]*$/.test(row.function)
          || !('prompt' in row) || typeof row.prompt !== 'string' || !row.prompt
          || !('tests' in row) || !Array.isArray(row.tests) || row.tests.length === 0) {
        throw new Error('invalid coding source item');
      }
      const tests = row.tests.map((test: unknown) => {
        if (typeof test !== 'object' || test === null || Array.isArray(test)
            || Object.keys(test).sort().join(',') !== 'args,expected'
            || !('args' in test) || !Array.isArray(test.args) || !('expected' in test)) throw new Error('invalid coding source test');
        return { args: test.args, expected: test.expected };
      });
      return { id: row.id, prompt: row.prompt, functionName: row.function, tests };
    });
    if (rows.length !== count || new Set(rows.map((row) => row.id)).size !== count) throw new Error('invalid coding source item set');
    return rows.map((row, index) => ({
      index,
      messages: [{ role: 'user', content: row.prompt }],
      expected: `benchmark tests for ${row.id}`,
      codeTests: { functionName: row.functionName, tests: row.tests },
      judge() { throw new Error('coding replies require an isolated execution backend'); },
    }));
  },
};
