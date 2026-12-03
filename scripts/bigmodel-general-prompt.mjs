import { readFileSync } from 'node:fs';

// The reviewed document is the sole prompt source; examples never come from evaluation cases.
export function generalPromptMessages(input) {
  const text = readFileSync(new URL('../docs/evaluation/bigmodel-general-prompt-v1.md', import.meta.url), 'utf8');
  const system = text.match(/```text\r?\n([\s\S]*?)\r?\n```/)?.[1];
  const examples = [...text.matchAll(/示例[一二三]输入：`([^`]+)`\s*```json\r?\n([\s\S]*?)\r?\n```/g)];
  if (!system || examples.length !== 3) throw new Error('invalid_prompt_document');
  return [{ role: 'system', content: system }, ...examples.flatMap(([, question, answer]) => {
    JSON.parse(answer);
    return [{ role: 'user', content: question }, { role: 'assistant', content: answer }];
  }), { role: 'user', content: input }];
}
