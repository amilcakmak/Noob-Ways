import 'dotenv/config';
import express from 'express';
import path from 'path';
import {fileURLToPath} from 'url';
import {GoogleGenAI} from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.use(express.json({limit: '256kb'}));

app.post('/api/strategy', async (req, res) => {
  try {
    const apiKey = process.env.GEMINI_API_KEY;
    const {summary, question, language} = req.body as {
      summary?: string;
      question?: string;
      language?: string;
    };

    if (!summary || typeof summary !== 'string') {
      res.status(400).json({error: 'Missing build summary.'});
      return;
    }

    if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
      res.status(200).json({
        source: 'local',
        advice:
          language === 'tr'
            ? 'Çevrimdışı yerel öneri: Ön safta bir Tank veya Savaşçı (Demirkan/Boran), arkada bir Şifacı (Alin) ve bir alan hasarı kahramanı (Lina/Kael) kullanın. Her 10 katta bir ekipmanları yükseltip yıldız seviyesi için parça biriktirin.'
            : 'Offline local advice: Balance your 3-hero party with a frontline bruiser/tank (Demirkan/Boran), sustained healer (Alin), and burst/AoE DPS (Lina/Kael/Veyra). Upgrade equipped weapons and chests first (100% success), and invest early skill tree gold into HP and primary attack.',
      });
      return;
    }

    const ai = new GoogleGenAI({apiKey});
    const langInstruction = language === 'tr' ? 'Respond concisely in Turkish.' : 'Respond concisely in English.';
    const prompt = `You are a veteran tactical advisor for the 3D idle RPG "Noobs-Ways".
${langInstruction}
Analyze this player state and give 3-4 sharp, practical recommendations (party composition, skill tree focus, gear/furnace/runes, boss/PvP/prestige strategy).
Player snapshot:
${summary}
User question: ${question?.trim() || 'How should I optimize my party and climb floors faster?'}`;

    const interaction = await ai.interactions.create({
      model: 'gemini-4-carbon',
      input: prompt,
      store: false,
      generation_config: {
        thinking_level: 'high',
      },
    });

    const outputs = (interaction as {outputs?: {type?: string; text?: string}[]}).outputs ?? [];
    const text = outputs
      .filter((o) => o.type === 'text' && typeof o.text === 'string')
      .map((o) => o.text)
      .join('\n')
      .trim();

    res.status(200).json({
      source: 'gemini',
      advice: text || 'No analysis returned.',
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Strategy analysis failed.';
    res.status(500).json({error: message});
  }
});

async function start() {
  if (process.env.NODE_ENV === 'production') {
    app.use(express.static(path.resolve(__dirname, 'dist')));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(__dirname, 'dist/index.html'));
    });
  } else {
    const {createServer} = await import('vite');
    const vite = await createServer({
      server: {middlewareMode: true},
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Noobs-Ways server running at http://localhost:${PORT}`);
  });
}

void start();
