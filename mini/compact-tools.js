// Smaller tool definitions for small context windows. The full set costs about 8,000 tokens,
// half of a 16k window. The engine accepts every argument it did before; the model is just
// told about fewer of the optional ones.
export const SLIM_WINDOW = 40_960       // at or below: short schemas, every tool
export const MINIMAL_WINDOW = 12_288    // at or below: short schemas, essential tools

const OPTIONAL_TOOLS = new Set(['screenshot', 'handle_dialog', 'fill_form', 'hover', 'upload'])
const OPTIONAL_ARGS = new Set(['intent', 'timeoutMs', 'expect', 'modifiers'])
const NOISE = new Set(['$schema', 'additionalProperties', 'minLength', 'maxLength'])
const HUGE = Number.MAX_SAFE_INTEGER
const TARGET = {
  type:'object',
  description:'Element: {"ref":"e12"} from the latest observation, or {"role","name"} matching exactly one element',
  properties:{ref:{type:'string'}, role:{type:'string'}, name:{type:'string'}}
}

// Only a union made purely of element references; scroll's "top"/"bottom" choice must survive.
const isTarget = schema => Array.isArray(schema?.anyOf) && schema.anyOf.every(option => option?.properties) && schema.anyOf.some(option => option?.properties?.ref) && schema.anyOf.some(option => option?.properties?.role)

// `names` is true while walking a `properties` map, whose keys are argument names, not keywords.
function slim(node, names = false) {
  if (Array.isArray(node)) return node.map(item => slim(item))
  if (!node || typeof node !== 'object') return node
  if (!names && isTarget(node)) return structuredClone(TARGET)
  const out = {}
  for (const [key, value] of Object.entries(node)) {
    if (!names && NOISE.has(key)) continue
    if (!names && (key === 'minimum' || key === 'maximum') && Math.abs(value) >= HUGE) continue
    out[key] = slim(value, !names && key === 'properties')
  }
  return out
}

function slimParameters(parameters) {
  if (!parameters || typeof parameters !== 'object') return parameters
  const required = new Set(parameters.required ?? [])
  const copy = slim(parameters)
  for (const name of OPTIONAL_ARGS) if (!required.has(name)) delete copy.properties?.[name]
  if (copy.properties?.tabId) delete copy.properties.tabId.description
  return copy
}

export function slimTools(tools, window) {
  if (!(window > 0) || window > SLIM_WINDOW) return tools
  return tools
    .filter(tool => window > MINIMAL_WINDOW || tool.required || !OPTIONAL_TOOLS.has(tool.name))
    .map(tool => ({...tool, parameters:slimParameters(tool.parameters)}))
}

// How much of one tool result to keep: 8,000 characters, less when the window is small.
export function resultCap(window, most = 8000) {
  return window > 0 ? Math.max(1500, Math.min(most, Math.floor(window * 0.4))) : most
}

// Text to summarise must fit the model that summarises it. Earlier steps are already in
// the previous summary or the ledger, so the newest text is the part to keep.
export function newest(text, window) {
  const cap = Math.max(4000, Math.floor(window * 0.55 * 3.5))
  // An unknown window (NaN) is no reason to claim text was dropped: keep it all.
  if (!Number.isFinite(cap)) return text
  return text.length <= cap ? text : `[The oldest steps were left out to fit.]\n${text.slice(-cap)}`
}
