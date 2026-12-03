# Assistente de Voz (web)

Site estático (`public/`) + funções serverless (`api/`) prontos para a Vercel.
As chaves ficam só no servidor, nunca no navegador.

## Estrutura
    api/        youtube.js, interpret.js, transcribe.js, _gemini.js (auxiliar, não vira rota)
    public/     index.html, style.css, app.js
    vercel.json, package.json, .gitignore, .env.example

## Rodar local
    npm i -g vercel
    cp .env.example .env.local   # preencha as chaves
    vercel dev

## Publicar
1. Suba esta pasta para o GitHub (`.env.local` já está no `.gitignore`).
2. Vercel: Add New > Project > importe o repositório.
3. Framework Preset: **Other**. Deixe Build Command, Output Directory e Install Command vazios.
4. Settings > Environment Variables: `GEMINI_API_KEY` e `YOUTUBE_API_KEY` (Production, Preview e Development).
5. Deploy (ou Redeploy, se as variáveis foram criadas depois).
