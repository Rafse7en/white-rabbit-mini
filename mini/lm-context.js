export function isLmEndpoint(kind, baseUrl) {
  if (kind === 'lmstudio') return true
  if (kind !== 'openai-compatible' || !baseUrl) return false
  try {
    return new URL(baseUrl).port === '1234'
  } catch { return false }
}

// A probe that fails (an older server answering 404, say) must not escape:
// the fallback endpoint below exists for exactly those servers.
async function probe(get, url, options) {
  try { return await get(url, options) } catch { return undefined }
}

export async function loadedContext(base, name, key, get) {
  const options = {redirect:'error', headers:key ? {Authorization:'Bearer '+key} : {}}
  const current = await probe(get, base+'/api/v1/models', options)
  const models = Array.isArray(current?.models) ? current.models : []
  const instances = models.flatMap(model => model.loaded_instances || [])
  const exact = instances.find(instance => instance.id === name)
  const siblings = models.find(model => model.key === name)?.loaded_instances || []
  const instance = exact || (siblings.length === 1 ? siblings[0] : null)
  const length = instance?.config?.context_length
  if (Number.isSafeInteger(length) && length > 0) return length
  const legacy = await probe(get, base+'/api/v0/models', options)
  const previous = legacy?.data?.find(model => model.id === name)?.loaded_context_length
  if (Number.isSafeInteger(previous) && previous > 0) return previous
}

// Other local OpenAI-compatible servers: llama.cpp reports n_ctx on /props, vLLM and
// several others put max_model_len on the model itself.
export async function serverContext(base, name, key, get) {
  const options = {redirect:'error', headers:key ? {Authorization:'Bearer '+key} : {}}
  const positive = value => Number.isSafeInteger(value) && value > 0 ? value : undefined
  const props = await probe(get, base+'/props', options)
  const loaded = positive(props?.default_generation_settings?.n_ctx) ?? positive(props?.n_ctx)
  if (loaded) return loaded
  const models = (await probe(get, base+'/v1/models', options))?.data
  const model = Array.isArray(models) ? models.find(item => item?.id === name) ?? (models.length === 1 ? models[0] : null) : null
  return positive(model?.max_model_len) ?? positive(model?.meta?.n_ctx)
}
