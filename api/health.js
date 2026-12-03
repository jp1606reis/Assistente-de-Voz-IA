export default function handler(req, res) {
  res.status(200).json({
    ok: true,
    YOUTUBE_API_KEY: Boolean((process.env.YOUTUBE_API_KEY || '').trim()),
    GEMINI_API_KEY: Boolean((process.env.GEMINI_API_KEY || '').trim()),
  });
}
