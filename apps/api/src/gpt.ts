export const GPT_MODEL_PRESETS = [
  {
    name: 'gpt-4o-mini',
    displayName: 'GPT-4o mini',
    vendor: 'OpenAI',
    contextLength: 128000,
    inputPricePerM: 0.15,
    outputPricePerM: 0.6,
  },
  {
    name: 'gpt-4o',
    displayName: 'GPT-4o',
    vendor: 'OpenAI',
    contextLength: 128000,
    inputPricePerM: 2.5,
    outputPricePerM: 10,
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
