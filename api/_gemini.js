const MODEL = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
export async function gemini(body) {
  const key = (process.env.GEMINI_API_KEY || '').trim();
  if (!key) throw new Error('GEMINI_API_KEY não configurada na Vercel (faça Redeploy depois de cadastrar).');
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
    body: JSON.stringify(body),
  });
  const d = await r.json();
  if (!r.ok) throw new Error(d.error?.message || 'Falha no Gemini.');
  return (d.candidates?.[0]?.content?.parts || []).map(p => p.text || '').join('');
}
