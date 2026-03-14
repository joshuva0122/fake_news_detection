# 🔍 TruthLens — AI Fake News Detector

> Detect misinformation in seconds using **MobileBERT**, heuristic NLP, and Wikipedia cross-referencing — runs 100% in the browser, no server required.

[![Netlify Status](https://api.netlify.com/api/v1/badges/YOUR_BADGE_ID/deploy-status)](https://app.netlify.com/sites/YOUR_SITE_NAME/deploys)

---

## ✨ Features

- 🤖 **Real AI** — MobileBERT (Transformers.js) runs directly in your browser
- 📊 **9-Dimension Heuristic Engine** — sensationalism, source quality, factual density, conspiracy patterns, manipulation tactics & more
- 📚 **Wikipedia Cross-Reference** — verifies named entities against Wikipedia
- 🌐 **HuggingFace API Models** — BERT-Fake-News (WELFake) + RoBERTa-Fake-News (LIAR) as cloud backup
- 📈 **Live Community Stats** — powered by Supabase (analyses logged anonymously)
- 🔒 **Privacy First** — no article text is ever stored or sent to any third party

## 🚀 Live Demo

👉 **[https://YOUR-SITE.netlify.app](https://YOUR-SITE.netlify.app)**

## 🛠 Tech Stack

| Layer | Technology |
|---|---|
| Frontend | Vanilla HTML, CSS, JavaScript |
| AI (local) | Transformers.js + MobileBERT-MNLI |
| AI (cloud) | HuggingFace Inference API |
| Database | Supabase (PostgreSQL) |
| Hosting | Netlify |
| Version Control | GitHub |

## 📦 Project Structure

```
my project/
├── index.html          # Main app (single page)
├── style.css           # All styles (dark theme, glassmorphism)  
├── app.js              # Analysis engine + UI logic
├── supabase.js         # Supabase integration (community stats)
├── worker.js           # Web Worker (BERT loading)
├── supabase_schema.sql # Database schema (run once in Supabase SQL editor)
├── netlify.toml        # Netlify deployment config
└── .gitignore
```

## 🔧 Local Development

Just open `index.html` in a browser, or serve locally:

```bash
# Python
python -m http.server 8080

# Node.js
npx serve . -p 8080
```

## 🗄 Supabase Setup (optional — enables live community stats)

1. Create a project at [supabase.com](https://supabase.com)
2. Go to **SQL Editor** and run `supabase_schema.sql`
3. Go to **Project Settings → API** and copy your URL + anon key
4. Paste them into `supabase.js`:
   ```js
   const SUPABASE_URL      = 'https://YOUR_PROJECT.supabase.co';
   const SUPABASE_ANON_KEY = 'YOUR_ANON_KEY';
   ```

## 📄 License

MIT — free to use, share, modify.
