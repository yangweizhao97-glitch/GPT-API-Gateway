export const GPT_MODEL_PRESETS = [
  {
    name: 'gpt-5.5',
    displayName: 'GPT-5.5',
    vendor: 'OpenAI',
    contextLength: 1000000,
    maxOutputLength: 128000,
    inputPricePerM: 5,
    outputPricePerM: 30,
  },
  {
    name: 'gpt-5.4',
    displayName: 'GPT-5.4',
    vendor: 'OpenAI',
    contextLength: 1000000,
    maxOutputLength: 128000,
    inputPricePerM: 2.5,
    outputPricePerM: 15,
  },
];

export function isGptModelName(name?: string | null) {
  return typeof name === 'string' && /^gpt[-\w.]*$/i.test(name.trim());
}

export function gptModelWhere(extra: Record<string, any> = {}) {
  return {
    ...extra,
    name: { startsWith: 'gpt' },
  };
}
