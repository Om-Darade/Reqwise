import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { analyse } from './public/js/engine.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = process.env.PORT || 3000;
const MAX_INPUT_CHARS = 5000;

app.disable('x-powered-by');
app.use(express.json({ limit: '100kb' }));
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});
app.use(express.static(path.join(__dirname, 'public'), { extensions: ['html'], maxAge: '1h' }));

// No API key, no external service: the analysis engine runs locally.
app.get('/api/health', (_req, res) => res.json({ ok: true, engine: 'built-in', needsApiKey: false }));

app.post('/api/analyse', (req, res) => {
  const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
  if (text.length < 10) return res.status(400).json({ error: 'Please enter at least 10 characters.' });
  if (text.length > MAX_INPUT_CHARS) return res.status(400).json({ error: `Please keep the request under ${MAX_INPUT_CHARS} characters.` });
  res.json(analyse(text));
});

app.get('*', (_req, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));
app.listen(PORT, () => console.log(`BriefReady running at http://localhost:${PORT}`));
