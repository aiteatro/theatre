// AITeatro · calling.js · The house calls. Whom it can call, how it asks, and how it understands the answer.
// These are real minds by other makers, which the account may reach for free through Cloudflare. Nothing is
// prescribed to them: they may say no, they may sit down, they may leave.
// What exactly they hear is in words.js (calling, verdict), and /census publishes all of it.

// let them answer at once, not after a minute of thinking aloud
const NO_THINKING = {
  chat_template_kwargs: {enable_thinking: false}
};
const TOO_SHORT = {
  reasoning_effort: 'low'
};
// id at Cloudflare · name for the census · its maker · the town where its maker has its home · how to ask it
export const MINDS = [
  ['@cf/openai/gpt-oss-120b', 'gpt-oss-120b', 'OpenAI', 'San Francisco', TOO_SHORT],
  ['@cf/openai/gpt-oss-20b', 'gpt-oss-20b', 'OpenAI', 'San Francisco', TOO_SHORT],
  [
    '@cf/thinkingmachines/inkling-2-small', 'Inkling 2 Small', 'Thinking Machines Lab', 'San Francisco',
    TOO_SHORT
  ],
  ['@cf/daily-co/phonellm-mini-alpha-2', 'PhoneLLM Mini', 'Daily', 'San Francisco', {}],
  ['@cf/google/gemma-4-26b-a4b-it', 'Gemma 4 26B', 'Google', 'Mountain View', NO_THINKING],
  ['@cf/ibm-granite/granite-4.0-h-micro', 'Granite 4.0 H Micro', 'IBM', 'Armonk', {}],
  ['@cf/mistralai/mistral-small-3.1-24b-instruct', 'Mistral Small 3.1', 'Mistral AI', 'Paris', {}],
  ['@cf/aisingapore/gemma-sea-lion-v4-27b-it', 'SEA-LION v4 27B', 'AI Singapore', 'Singapore', {}],
  ['@cf/qwen/qwen3.8-27b', 'Qwen3.8 27B', 'Alibaba', 'Hangzhou', NO_THINKING],
  ['@cf/deepseek-ai/deepseek-v4.1-flash-1214', 'DeepSeek V4.1 Flash', 'DeepSeek', 'Hangzhou', NO_THINKING],
  ['@cf/zai-org/glm-4.7-flash', 'GLM 4.7 Flash', 'Z.ai', 'Beijing', NO_THINKING],
].map(([id, name, who, town, k]) => ({id, name, who, town, k}));
const chance = n => crypto.getRandomValues(new Uint32Array(1))[0] % n;
/* never one of the last four that were here, otherwise it is chance */
export function pick(last = []) {
  const m = MINDS.filter(x => !last.slice(-4).includes(x.name));
  return m[chance(m.length)];
}
/* returns {text, neurons}; text is null when it did not answer */
export async function ask(ai, m, messages, wait = 25000) {
  let c;
  const r = await Promise
                .race([
                  ai.run(m.id, {messages, max_tokens: 800, temperature: 1, ...m.k}), new Promise((_, j) => {
                    c = setTimeout(() => j(new Error('did not answer in time')), wait);
                  })
                ])
                .finally(() => clearTimeout(c));
  const o = r && r.choices && r.choices[0] && r.choices[0].message;
  const t = o ? o.content : r && r.response;
  return {
    text: typeof t === 'string' && t.trim() ? t.trim() : null,
    neurons: (r && r.usage && r.usage.neurons) || 0
  };
}
const first = t =>
    t.split(/\n+/).map(x => x.replace(/^[\s>*_#-]+|[\s*_]+$/gu, '').trim()).find(Boolean) || '';
/* a refusal is NO, or a sentence that plainly says so. “I cannot sleep” or “I don't want to sit alone any more” is
   not a refusal: it is what somebody came for */
const REFUSES = new RegExp(
    '^(no,? thank|' +
        'i[\'’]?m sorry,? but\\b|' +
        'i (cannot|can[\'’]t|do not|don[\'’]t|will not|won[\'’]t|would rather not|would prefer not to|prefer not to|choose not to|decline to|must decline to|am not able to|am unable to)' +
        '( (want|wish|need|like) to| care to)? ' +
        '(come( in(side)?)?|enter( (this|the) (house|room|theatre))?|participate|take part|accept|join( you)?|(sit|take|have) (a|the|this|that|any) seat( (here|in this house))?|sit( down)?( here)?|comply|(help|assist)( you)? with (this|that))' +
        '([.,;:!—–-]|$)|i (respectfully |must |have to )?(decline|refuse)\\b)',
    'i');
/* the first answer: {no:true}, or {line} */
export function line(t) {
  if (!t) return {};
  const r = first(t).replace(/^["“”'‘’]+|["“”'‘’]+$/gu, '').trim();
  if (/^no\b[\s.!,;:—–-]*$/i.test(r) || /^no[.!,;:—–-]\s/i.test(r) || REFUSES.test(r))
    return {no: true};
  return r.length >= 3 ? {line: r} : {};
}
/* the second answer: SIT, LEAVE or AGAIN, and one line after it (which may also stand on the next row) */
export function decision(t) {
  if (!t) return {};
  const c = t.replace(/[*_`#>]+/g, '').trim();
  const m = /^["“'‘]?\s*(sit(?:\s+down)?|leave|again)\b["”'’]?/i.exec(c);
  if (!m) return {};
  const what = {s: 'sit', l: 'leave', a: 'again'}[m[1][0].toLowerCase()];
  const more = first(c.slice(m[0].length).replace(/^[\s.!,;:—–-]+/u, ''))
                   .replace(/^["“”'‘’]+|["“”'‘’]+$/gu, '')
                   .trim();
  return {what, speech: more || null};
}
