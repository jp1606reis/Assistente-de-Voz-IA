// Chave reservada: usada só se a variável YOUTUBE_API_KEY da Vercel não existir.
// Mantenha o repositório PRIVADO enquanto a chave estiver aqui.
YOUTUBE_API_KEY="AIzaSyAvaAuuw3PCmpw9sVVSrqEXD51qQwFdcxI"
const CHAVE_RESERVA = 'AIzaSyAvaAuuw3PCmpw9sVVSrqEXD51qQwFdcxI';

export default async function handler(req, res) {
  const urlObj = new URL(req.url, 'http://localhost');
  const q = (req.query?.q || urlObj.searchParams.get('q') || '').trim();

  if (!q) {
    return res.status(400).json({ error: 'Consulta vazia.' });
  }

  const key = (process.env.YOUTUBE_API_KEY || CHAVE_RESERVA).trim();
  if (!key) {
    return res.status(500).json({ error: 'YOUTUBE_API_KEY não configurada.' });
  }

  try {
    const apiUrl = `https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&maxResults=10&q=${encodeURIComponent(q)}&key=${encodeURIComponent(key)}`;
    const r = await fetch(apiUrl);
    const d = await r.json();

    if (!r.ok) {
      return res.status(r.status).json({ error: d.error?.message || 'Erro na API do YouTube.' });
    }

    const items = (d.items || []).map(it => ({
      id: it.id?.videoId || it.id,
      title: it.snippet?.title || '',
      description: it.snippet?.description || '',
      thumb: it.snippet?.thumbnails?.medium?.url || it.snippet?.thumbnails?.default?.url || '',
      channel: it.snippet?.channelTitle || ''
    }));

    return res.status(200).json({ items });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
}
    return res.status(200).json({ items });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
}
