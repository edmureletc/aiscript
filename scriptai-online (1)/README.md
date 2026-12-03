# ScriptAI

Transforme links de notícias e matérias em roteiros completos para **Vídeo Vertical (9:16)**, **Vídeo Horizontal (16:9)** e **História Narrada**, com exportação em PDF.

## 1. Como publicar online (Vercel — recomendado)

1. Suba esta pasta para um repositório no **GitHub** (pode ser privado).
2. Acesse [vercel.com](https://vercel.com), clique em **Add New Project** e importe o repositório.
3. Em **Environment Variables**, adicione:
   - Nome: `GEMINI_API_KEY`
   - Valor: sua chave gerada em [aistudio.google.com/apikey](https://aistudio.google.com/apikey)
4. Clique em **Deploy**. O site e a rota `/api/generate-scripts` sobem automaticamente.

## 2. Alternativa: Render / Railway (Node.js)

Se preferir hospedar como servidor Node tradicional:
- **Build Command**: `npm install && npm run build`
- **Start Command**: `npm start`
- **Variável de ambiente**: `GEMINI_API_KEY` (e `NODE_ENV=production`)

## 3. Rodando localmente

```bash
npm install
cp .env.example .env
# Cole sua GEMINI_API_KEY no arquivo .env
npm run dev
```
Acesse `http://localhost:3000`.
