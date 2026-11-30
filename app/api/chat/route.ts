import { streamAI, Msg } from '@/lib/ai';
export const runtime = 'nodejs';

const MODES: Record<string, string> = {
  simple: 'Explain simply, as to a beginner.',
  detailed: 'Give a detailed, thorough explanation.',
  exam: 'Be exam-focused: key points, common traps, marking-scheme style.',
  step: 'Give a clear step-by-step solution.',
  answer: 'Give the final answer only, with at most one line of justification.',
  ar: 'Respond entirely in Arabic.',
  en: 'Respond entirely in English.',
  ar_en: 'Respond in Arabic, keeping scientific terms in English in parentheses.',
};
const TOOLS: Record<string, string> = {
  solve: 'Identify the question and subject, restate it clearly, explain the concept, solve step by step, state the final answer, explain why it is correct. For MCQs explain why each other option is wrong.',
  explain: 'Explain the concept clearly with examples and analogies.',
  summarize: 'Summarize the attached document: key ideas, definitions, formulas, and takeaways.',
  mcq: 'Generate 10 MCQs from the material with 4 options each, and an answer key with explanations.',
  flashcards: 'Create flashcards as a Markdown table: Front | Back.',
  translate: 'Translate between Arabic and English, preserving meaning and terminology.',
  image: 'Analyze the attached image/diagram/chart in detail and explain it.',
  guide: 'Create a structured study guide with headings, key points, and a revision checklist.',
  study: 'STUDY MODE: do NOT reveal the answer. Ask one guiding question at a time, wait for the student, give hints, and confirm only when they get it right.',
};

export async function POST(req: Request) {
  const { messages, mode, tool } = (await req.json()) as { messages: Msg[]; mode: string; tool: string };
  const system = `You are an expert personal tutor for students (math, physics, chemistry, biology, medicine, and more). Use Markdown, LaTeX ($...$ and $$...$$) for equations, and tables where useful. Read text and handwriting from images/PDFs. Be accurate; if unsure, say so.\nTask: ${TOOLS[tool] || TOOLS.solve}\nStyle: ${MODES[mode] || MODES.step}`;
  const enc = new TextEncoder();
  const stream = new ReadableStream({
    async start(c) {
      try { for await (const t of streamAI(system, messages)) c.enqueue(enc.encode(t)); }
      catch (e: any) { c.enqueue(enc.encode(`\n\n⚠️ ${e.message}`)); }
      c.close();
    },
  });
  return new Response(stream, { headers: { 'content-type': 'text/plain; charset=utf-8' } });
}
