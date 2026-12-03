import { gemini } from './_gemini.js';
const SYS = `Você interpreta comandos de voz em português de um assistente web. Responda JSON {intent, query, target}.
intents: open_youtube; search_youtube (query = assunto); make_list (query = assunto; criar lista de vídeos); next; prev; select (abrir/selecionar o vídeo atual); add_playlist; play; pause; mute; unmute; forward (avançar 10s); back (voltar 10s); open_notes; dictate_start; dictate_stop; note_save; open_calculator; open_site (target: gmail|github|chatgpt); open_folder; home; exit; confirm; cancel; none.
Use "none" se não for um comando. Entrada: {text, screen, hasVideo}. Frases alternativas e sinônimos valem.`;
export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).end();
  const { text, screen, hasVideo } = req.body || {};
  try {
    const out = await gemini({
      systemInstruction: { parts: [{ text: SYS }] },
      contents: [{ role: 'user', parts: [{ text: JSON.stringify({ text, screen, hasVideo }) }] }],
      generationConfig: { temperature: 0, responseMimeType: 'application/json',
        responseSchema: { type: 'OBJECT', properties: { intent: { type: 'STRING' }, query: { type: 'STRING' }, target: { type: 'STRING' } }, required: ['intent'] } },
    });
    res.json(JSON.parse(out));
  } catch (e) { res.status(500).json({ error: e.message }); }
}
