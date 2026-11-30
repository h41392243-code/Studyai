'use client';
import { useEffect, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import 'katex/dist/katex.min.css';

type Part = { type: 'text'; text: string } | { type: 'image'; mime: string; data: string } | { type: 'pdf'; name: string; data: string };
type Msg = { role: 'user' | 'assistant'; parts: Part[] };
type Conv = { id: string; title: string; msgs: Msg[] };
const MODES: [string, string][] = [['step', 'Step-by-step'], ['simple', 'Simple'], ['detailed', 'Detailed'], ['exam', 'Exam-focused'], ['answer', 'Answer only'], ['ar', 'Arabic'], ['en', 'English'], ['ar_en', 'Arabic + English terms']];
const TOOLS: [string, string][] = [['solve', 'Solve a question'], ['explain', 'Explain a concept'], ['summarize', 'Summarize a PDF'], ['mcq', 'Generate MCQs'], ['flashcards', 'Flashcards'], ['translate', 'Translate'], ['image', 'Analyze an image'], ['guide', 'Study guide'], ['study', 'Study mode (quiz me)']];
const b64 = (f: File) => new Promise<string>(r => { const x = new FileReader(); x.onload = () => r((x.result as string).split(',')[1]); x.readAsDataURL(f); });
const txt = (m: Msg) => m.parts.map(p => (p.type === 'text' ? p.text : '')).join('');

export default function Home() {
  const [convs, setConvs] = useState<Conv[]>([]);
  const [cur, setCur] = useState('');
  const [input, setInput] = useState('');
  const [files, setFiles] = useState<Part[]>([]);
  const [mode, setMode] = useState('step');
  const [tool, setTool] = useState('solve');
  const [busy, setBusy] = useState(false);
  const [dark, setDark] = useState(false);
  const [side, setSide] = useState(false);
  const [up, setUp] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  const abort = useRef<AbortController | null>(null);
  const loaded = useRef(false);
  const conv = convs.find(c => c.id === cur);

  useEffect(() => {
    try {
      const c = JSON.parse(localStorage.getItem('convs') || '[]'); setConvs(c); setCur(c[0]?.id || '');
      setDark(localStorage.getItem('dark') === '1');
    } catch {}
    loaded.current = true;
  }, []);
  useEffect(() => { if (loaded.current) try { localStorage.setItem('convs', JSON.stringify(convs)); } catch {} }, [convs]);
  useEffect(() => { document.documentElement.dataset.theme = dark ? 'dark' : ''; if (loaded.current) localStorage.setItem('dark', dark ? '1' : '0'); }, [dark]);
  useEffect(() => { end.current?.scrollIntoView({ behavior: 'smooth' }); }, [convs]);

  const patch = (id: string, f: (c: Conv) => Conv) => setConvs(cs => cs.map(c => (c.id === id ? f(c) : c)));

  async function run(id: string, msgs: Msg[]) {
    setBusy(true);
    patch(id, c => ({ ...c, msgs: [...msgs, { role: 'assistant', parts: [{ type: 'text', text: '' }] }] }));
    abort.current = new AbortController();
    let acc = '';
    try {
      const res = await fetch('/api/chat', { method: 'POST', signal: abort.current.signal, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ messages: msgs, mode, tool }) });
      if (!res.ok || !res.body) throw new Error(`Request failed (${res.status})`);
      const rd = res.body.getReader(), dec = new TextDecoder();
      for (;;) {
        const { done, value } = await rd.read(); if (done) break;
        acc += dec.decode(value, { stream: true });
        const t = acc; patch(id, c => ({ ...c, msgs: [...c.msgs.slice(0, -1), { role: 'assistant', parts: [{ type: 'text', text: t }] }] }));
      }
    } catch (e: any) {
      if (e.name !== 'AbortError') patch(id, c => ({ ...c, msgs: [...c.msgs.slice(0, -1), { role: 'assistant', parts: [{ type: 'text', text: `⚠️ ${e.message}` }] }] }));
    }
    setBusy(false);
  }

  function send() {
    if (busy || (!input.trim() && !files.length)) return;
    const m: Msg = { role: 'user', parts: [...files, { type: 'text', text: input.trim() || 'Please solve the attached question.' }] };
    let id = cur;
    if (!conv) { id = crypto.randomUUID(); setConvs(cs => [{ id, title: input.trim().slice(0, 40) || 'Uploaded question', msgs: [] }, ...cs]); setCur(id); }
    run(id, [...(conv?.msgs || []), m]);
    setInput(''); setFiles([]);
  }

  async function addFiles(list: FileList | File[]) {
    const out: Part[] = [];
    for (const f of Array.from(list)) {
      if (f.size > 20e6) { alert(`${f.name} is over 20MB`); continue; }
      if (f.type === 'application/pdf') out.push({ type: 'pdf', name: f.name, data: await b64(f) });
      else if (['image/png', 'image/jpeg', 'image/webp'].includes(f.type)) out.push({ type: 'image', mime: f.type, data: await b64(f) });
      else alert(`${f.name}: unsupported type`);
    }
    setFiles(x => [...x, ...out]);
  }

  function voice() {
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SR) return alert('Voice input is not supported in this browser.');
    const r = new SR(); r.lang = mode.startsWith('ar') ? 'ar-SA' : 'en-US';
    r.onresult = (e: any) => setInput(i => i + ' ' + e.results[0][0].transcript); r.start();
  }

  const regen = () => { if (conv && !busy) run(conv.id, conv.msgs.slice(0, -1)); };
  const edit = (i: number) => {
    if (!conv || busy) return;
    const t = prompt('Edit message', txt(conv.msgs[i])); if (t === null) return;
    const m = conv.msgs[i]; run(conv.id, [...conv.msgs.slice(0, i), { role: 'user', parts: [...m.parts.filter(p => p.type !== 'text'), { type: 'text', text: t }] }]);
  };
  const save = (m: Msg) => { const s = JSON.parse(localStorage.getItem('saved') || '[]'); s.push({ at: Date.now(), text: txt(m) }); localStorage.setItem('saved', JSON.stringify(s)); alert('Saved'); };

  return (
    <div className="app" onDragOver={e => { e.preventDefault(); setUp(true); }} onDragLeave={() => setUp(false)} onDrop={e => { e.preventDefault(); setUp(false); addFiles(e.dataTransfer.files); }}>
      <aside className={'side' + (side ? ' open' : '')}>
        <button className="btn p" onClick={() => { setCur(''); setSide(false); }}>＋ New chat</button>
        {convs.map(c => (
          <div key={c.id} className="row" style={{ margin: 0, flexWrap: 'nowrap' }}>
            <button className="btn" style={{ flex: 1, textAlign: 'left', overflow: 'hidden', background: c.id === cur ? 'var(--bd)' : undefined }} onClick={() => { setCur(c.id); setSide(false); }}>{c.title}</button>
            <button className="btn" title="Rename" onClick={() => { const t = prompt('Rename', c.title); if (t) patch(c.id, x => ({ ...x, title: t })); }}>✎</button>
            <button className="btn" title="Delete" onClick={() => { setConvs(cs => cs.filter(x => x.id !== c.id)); if (cur === c.id) setCur(''); }}>🗑</button>
          </div>
        ))}
        <div style={{ marginTop: 'auto' }} className="row">
          <button className="btn" onClick={() => setDark(!dark)}>{dark ? '☀️ Light' : '🌙 Dark'}</button>
        </div>
      </aside>
      <main className="main">
        <div className="top">
          <button className="btn menu" onClick={() => setSide(!side)}>☰</button>
          <b style={{ color: 'var(--ac)' }}>StudyAI</b>
          <select className="btn" value={tool} onChange={e => setTool(e.target.value)} style={{ marginLeft: 'auto' }}>{TOOLS.map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
          <select className="btn" value={mode} onChange={e => setMode(e.target.value)}>{MODES.map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        </div>
        <div style={{ flex: 1, overflow: 'auto', display: 'flex', flexDirection: 'column' }}>
          {!conv?.msgs.length ? (
            <div className="hero"><h1>What are you studying today?</h1><p style={{ color: 'var(--mut)' }}>Snap a question, upload a PDF, or just ask. I'll teach it step by step.</p></div>
          ) : (
            <div className="msgs">
              {conv.msgs.map((m, i) => m.role === 'user' ? (
                <div key={i} className="u">
                  {m.parts.map((p, j) => p.type === 'image' ? <img key={j} alt="" src={`data:${p.mime};base64,${p.data}`} style={{ height: 60, borderRadius: 8, marginRight: 4 }} /> : p.type === 'pdf' ? <div key={j}>📄 {p.name}</div> : <div key={j}>{p.text}</div>)}
                  <a style={{ cursor: 'pointer', fontSize: 12, opacity: .8 }} onClick={() => edit(i)}>edit</a>
                </div>
              ) : (
                <div key={i} className="a">
                  {txt(m) ? <ReactMarkdown remarkPlugins={[remarkGfm, remarkMath]} rehypePlugins={[rehypeKatex]}>{txt(m)}</ReactMarkdown> : <span className="dot">● ● ●</span>}
                  {!(busy && i === conv.msgs.length - 1) && <div className="row">
                    <button className="btn" onClick={() => navigator.clipboard.writeText(txt(m))}>Copy</button>
                    <button className="btn" onClick={() => save(m)}>Save</button>
                    {i === conv.msgs.length - 1 && <button className="btn" onClick={regen}>Regenerate</button>}
                  </div>}
                </div>
              ))}
              <div ref={end} />
            </div>
          )}
        </div>
        <div className="box" style={up ? { borderColor: 'var(--ac)' } : undefined}>
          {files.map((f, i) => <span key={i} className="chip">{f.type === 'image' ? <img alt="" src={`data:${f.mime};base64,${f.data}`} /> : <span className="btn">📄 {f.type === 'pdf' && f.name}</span>}<a style={{ cursor: 'pointer', position: 'absolute', top: -4, right: -2 }} onClick={() => setFiles(x => x.filter((_, j) => j !== i))}>✕</a></span>)}
          <textarea placeholder="Ask anything or upload a question…" value={input} onChange={e => setInput(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }} />
          <div className="row" style={{ margin: 0 }}>
            <label className="btn" title="Upload image / PDF">📎<input hidden type="file" multiple accept="image/png,image/jpeg,image/webp,application/pdf" onChange={e => e.target.files && addFiles(e.target.files)} /></label>
            <label className="btn" title="Camera">📷<input hidden type="file" accept="image/*" capture="environment" onChange={e => e.target.files && addFiles(e.target.files)} /></label>
            <button className="btn" title="Voice" onClick={voice}>🎤</button>
            {busy ? <button className="btn" style={{ marginLeft: 'auto' }} onClick={() => abort.current?.abort()}>■ Stop</button> : <button className="btn p" style={{ marginLeft: 'auto' }} onClick={send}>Send ↑</button>}
          </div>
        </div>
      </main>
    </div>
  );
}
