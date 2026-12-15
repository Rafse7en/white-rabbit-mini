// muse.ai refuses to be framed by other sites (X-Frame-Options + CSP frame-ancestors).
// This session rule strips those headers only for muse.ai sub-frames that this
// extension's own pages load, so ordinary websites still cannot frame muse.ai.
export const MUSE_URL = 'https://muse.ai/'
export const MUSE_RULE_ID = 7301

export function museRule() {
  return {
    id: MUSE_RULE_ID,
    priority: 1,
    action: {type:'modifyHeaders', responseHeaders: [
      {header:'x-frame-options', operation:'remove'},
      {header:'content-security-policy', operation:'remove'}
    ]},
    condition: {
      requestDomains: ['muse.ai'],
      initiatorDomains: [chrome.runtime.id],
      resourceTypes: ['sub_frame']
    }
  }
}

export async function ensureMuseRule() {
  // Always rewrite: the call removes the rule id first, so it is idempotent, and a
  // stale rule left by an older version heals instead of surviving by existing.
  await chrome.declarativeNetRequest.updateSessionRules({removeRuleIds:[MUSE_RULE_ID], addRules:[museRule()]})
}
