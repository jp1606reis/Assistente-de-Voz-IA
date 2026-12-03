import { gemini } from './_gemini.js';
export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).end();
  const { audio, mime } = req.body || {};
  if (!audio) return res.status(400).json({ error: 'Áudio ausente.' });
  try {
    const text = await gemini({ contents: [{ parts: [
      { inline_data: { mime_type: String(mime || 'audio/webm').split(';')[0], data: audio } },
      { text: 'Transcreva a fala em português do Brasil. Responda só com a transcrição, ou vazio se não houver fala.' },
    ] }] });
    res.json({ text: text.trim() });
  } catch (e) { res.status(500).json({ error: e.message }); }
}
