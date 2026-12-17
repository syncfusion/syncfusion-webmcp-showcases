// AI providers for the server's /api/chat proxy. Each one takes an OpenAI-format chat completion request
// ({ model, messages, tools }), so the page and the agent loop stay the same for all of them: only the URL,
// the key header and a few request fields differ. Keys stay on the server; the browser never sees them.
//
// Choose one with AI_PROVIDER (azure, openai, gemini, cloudflare, openrouter). Without AI_PROVIDER, the first
// provider whose settings are all filled in is used, in that order.

/** @typedef {{ id: string, label: string, model: string, url: string, headers: Record<string, string>, sendsParallelFlag: boolean, missing: string[], error?: string }} Provider */

const trimSlash = (s) => s.replace(/\/+$/, '');

const PROVIDERS = {
  azure: {
    label: 'Azure OpenAI',
    needs: ['AZURE_OPENAI_ENDPOINT', 'AZURE_OPENAI_API_KEY', 'AZURE_OPENAI_DEPLOYMENT'],
    build: (get) => {
      const endpoint = get('AZURE_OPENAI_ENDPOINT');
      const deployment = get('AZURE_OPENAI_DEPLOYMENT');
      const apiVersion = get('AZURE_OPENAI_API_VERSION') || '2024-10-21';
      const url = endpoint.includes('/chat/completions')
        ? endpoint
        : `${trimSlash(endpoint).replace(/\/openai$/, '')}/openai/deployments/${encodeURIComponent(deployment)}/chat/completions?api-version=${encodeURIComponent(apiVersion)}`;
      return { model: deployment, url, headers: { 'api-key': get('AZURE_OPENAI_API_KEY') }, sendsParallelFlag: true };
    },
  },
  openai: {
    label: 'OpenAI',
    needs: ['OPENAI_API_KEY'],
    build: (get) => ({
      model: get('OPENAI_MODEL') || 'gpt-4.1-mini',
      url: `${trimSlash(get('OPENAI_BASE_URL') || 'https://api.openai.com/v1')}/chat/completions`,
      headers: { authorization: `Bearer ${get('OPENAI_API_KEY')}` },
      sendsParallelFlag: true,
    }),
  },
  gemini: {
    label: 'Google Gemini',
    needs: ['GEMINI_API_KEY'],
    // Gemini's OpenAI-compatible endpoint.
    build: (get) => ({
      model: get('GEMINI_MODEL') || 'gemini-2.5-flash',
      url: `${trimSlash(get('GEMINI_BASE_URL') || 'https://generativelanguage.googleapis.com/v1beta/openai')}/chat/completions`,
      headers: { authorization: `Bearer ${get('GEMINI_API_KEY')}` },
      sendsParallelFlag: false,
    }),
  },
  cloudflare: {
    label: 'Cloudflare AI Gateway (OpenRouter)',
    needs: ['CF_OPENROUTER_BASE_URL', 'CF_PROVIDER_KEY', 'CF_OPENROUTER_MODEL_NAME'],
    // OpenRouter through a Cloudflare AI Gateway: the gateway's OpenRouter URL, for example
    // https://gateway.ai.cloudflare.com/v1/<account id>/<gateway id>/openrouter. The provider key is the OpenRouter key;
    // the gateway token is needed only when the gateway requires authentication.
    build: (get) => ({
      model: get('CF_OPENROUTER_MODEL_NAME'),
      url: `${trimSlash(get('CF_OPENROUTER_BASE_URL'))}/chat/completions`,
      headers: {
        authorization: `Bearer ${get('CF_PROVIDER_KEY')}`,
        ...(get('CF_GATEWAY_TOKEN') ? { 'cf-aig-authorization': `Bearer ${get('CF_GATEWAY_TOKEN')}` } : {}),
      },
      sendsParallelFlag: true,
    }),
  },
  openrouter: {
    label: 'OpenRouter',
    needs: ['OPENROUTER_API_KEY'],
    build: (get) => ({
      model: get('OPENROUTER_MODEL') || 'openai/gpt-4.1-mini',
      url: `${trimSlash(get('OPENROUTER_BASE_URL') || 'https://openrouter.ai/api/v1')}/chat/completions`,
      // Optional attribution headers that OpenRouter shows on its dashboard.
      headers: { authorization: `Bearer ${get('OPENROUTER_API_KEY')}`, 'x-title': 'Syncfusion WebMCP IT Incident Desk' },
      sendsParallelFlag: true,
    }),
  },
};

export const PROVIDER_IDS = Object.keys(PROVIDERS);

/**
 * The provider the settings choose, or null when none is configured.
 * @param {(key: string) => string} get reads a setting (environment first, then .env)
 * @returns {Provider | { id: string, label: string, missing: string[] } | null}
 */
export function resolveProvider(get) {
  const filled = (id) => PROVIDERS[id].needs.every((k) => get(k));
  const chosen = get('AI_PROVIDER').trim().toLowerCase();
  if (chosen) {
    const p = PROVIDERS[chosen];
    if (!p) return { id: chosen, label: chosen, missing: ['AI_PROVIDER'], error: `AI_PROVIDER "${chosen}" is not one of: ${PROVIDER_IDS.join(', ')}.` };
    if (!filled(chosen)) return { id: chosen, label: p.label, missing: p.needs.filter((k) => !get(k)) };
    return { id: chosen, label: p.label, missing: [], ...p.build(get) };
  }
  const id = PROVIDER_IDS.find(filled);
  return id ? { id, label: PROVIDERS[id].label, missing: [], ...PROVIDERS[id].build(get) } : null;
}

/**
 * The request body for the provider: the page's messages and tools, with the provider's model.
 * @param {Provider} provider
 * @param {{ messages?: unknown[], tools?: unknown[] }} body
 */
export function chatPayload(provider, body) {
  const tools = Array.isArray(body.tools) && body.tools.length ? body.tools : null;
  return JSON.stringify({
    model: provider.model,
    messages: Array.isArray(body.messages) ? body.messages : [],
    ...(tools ? { tools, tool_choice: 'auto', ...(provider.sendsParallelFlag ? { parallel_tool_calls: false } : {}) } : {}),
  });
}
