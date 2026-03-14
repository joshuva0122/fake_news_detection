/**
 * TruthLens — AI Web Worker (Classic Worker)
 * Uses importScripts so it works on localhost without CORS/module restrictions.
 * Loads Transformers.js (ONNX Runtime in browser) for real NLP inference.
 */

importScripts('https://cdn.jsdelivr.net/npm/@xenova/transformers@2.17.2/dist/transformers.min.js');

// Shorthand
const { pipeline, env } = self.Transformers || {};

if (env) {
  env.allowLocalModels  = false;
  env.useBrowserCache   = true;   // models cached in IndexedDB across sessions
}

let _zeroShot  = null;
let _sentiment = null;

const ZERO_SHOT_MODEL = 'Xenova/mobilebert-uncased-mnli';
const SENTIMENT_MODEL  = 'Xenova/distilbert-base-uncased-finetuned-sst-2-english';

function relay(stage, info) {
  self.postMessage({ type: 'loading_progress', stage, info });
}

async function getZeroShot() {
  if (!_zeroShot) {
    _zeroShot = await pipeline(
      'zero-shot-classification',
      ZERO_SHOT_MODEL,
      { progress_callback: (info) => relay('Zero-shot (MobileBERT)', info) }
    );
  }
  return _zeroShot;
}

async function getSentiment() {
  if (!_sentiment) {
    _sentiment = await pipeline(
      'sentiment-analysis',
      SENTIMENT_MODEL,
      { progress_callback: (info) => relay('Sentiment (DistilBERT)', info) }
    );
  }
  return _sentiment;
}

self.onmessage = async ({ data }) => {
  const { id, type, text } = data;

  if (type === 'warmup') {
    try {
      self.postMessage({ id, type: 'status', message: '⬇ Downloading AI models (first run ~30–60s, then cached)…' });
      await Promise.all([getZeroShot(), getSentiment()]);
      self.postMessage({ id, type: 'warmup_done' });
    } catch (err) {
      self.postMessage({ id, type: 'error', message: err.message });
    }
    return;
  }

  if (type === 'analyze') {
    try {
      self.postMessage({ id, type: 'status', message: '🧠 Loading BERT models…' });

      const [zs, sa] = await Promise.all([getZeroShot(), getSentiment()]);

      self.postMessage({ id, type: 'status', message: '⚡ Running NLP inference…' });

      // Truncate to stay within model token limits
      const snippet = text.replace(/\s+/g, ' ').trim().slice(0, 460);

      const [zsResult, sentResult] = await Promise.all([
        zs(snippet,
          [
            'real and factual news reporting',
            'fake news or misinformation',
            'misleading or biased content',
            'satire or parody'
          ],
          { hypothesis_template: 'This text is {}.' }
        ),
        sa(snippet)
      ]);

      self.postMessage({ id, type: 'result', zsResult, sentResult });

    } catch (err) {
      self.postMessage({ id, type: 'error', message: err.message });
    }
  }
};
