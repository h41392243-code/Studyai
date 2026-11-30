export type Part =
  | { type: 'text'; text: string }
  | { type: 'image'; mime: string; data: string }
  | { type: 'pdf'; name: string; data: string };
export type Msg = { role: 'user' | 'assistant'; parts: Part[] };

async function* sse(res: Response): AsyncGenerator<any> {
  if (!res.ok || !res.body) throw new Error(`AI provider error ${res.status}: ${await res.text()}`);
  const rd = res.body.getReader(), dec = new TextDecoder();
  let buf = '';
  for (;;) {
    const { done, value } = await rd.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    const lines = buf.split('\n'); buf = lines.pop() || '';
    for (const l of lines) {
      if (!l.startsWith('data:')) continue;
      const d = l.slice(5).trim();
      if (d && d !== '[DONE]') { try { yield JSON.parse(d); } catch {} }
    }
  }
}

const anthropic = async function* (system: string, msgs: Msg[]) {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) throw new Error('ANTHROPIC_API_KEY is not set');
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify({
      model: process.env.ANTHROPIC_MODEL || 'claude-sonnet-4-6', max_tokens: 4096, stream: true, system,
      messages: msgs.map(m => ({ role: m.role, content: m.parts.map(p =>
        p.type === 'text' ? { type: 'text', text: p.text }
        : p.type === 'image' ? { type: 'image', source: { type: 'base64', media_type: p.mime, data: p.data } }
        : { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: p.data } }) })),
    }),
  });
  for await (const e of sse(res)) if (e.type === 'content_block_delta' && e.delta?.text) yield e.delta.text as string;
};

const openai = async function* (system: string, msgs: Msg[]) {
  const key = process.env.OPENAI_API_KEY;
  if (!key) throw new Error('OPENAI_API_KEY is not set');
  const res = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      model: process.env.OPENAI_MODEL || 'gpt-4o', stream: true,
      messages: [{ role: 'system', content: system }, ...msgs.map(m => ({ role: m.role, content: m.parts.map(p =>
        p.type === 'text' ? { type: 'text', text: p.text }
        : p.type === 'image' ? { type: 'image_url', image_url: { url: `data:${p.mime};base64,${p.data}` } }
        : { type: 'file', file: { filename: p.name, file_data: `data:application/pdf;base64,${p.data}` } }) }))],
    }),
  });
  for await (const e of sse(res)) { const t = e.choices?.[0]?.delta?.content; if (t) yield t as string; }
};

// Provider abstraction: switch with the AI_PROVIDER env var.
export const streamAI = (system: string, msgs: Msg[]) =>
  (process.env.AI_PROVIDER === 'openai' ? openai : anthropic)(system, msgs);
