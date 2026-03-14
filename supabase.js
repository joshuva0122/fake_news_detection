/**
 * TruthLens – Supabase Integration
 * Logs every analysis to the `analyses` table for community stats.
 *
 * HOW TO SET UP:
 *  1. Create a free project at https://supabase.com
 *  2. Run the SQL in supabase_schema.sql in your Supabase SQL editor
 *  3. Replace SUPABASE_URL and SUPABASE_ANON_KEY below with your project values
 *     (found in: Project Settings → API)
 */

const SUPABASE_URL     = 'YOUR_SUPABASE_URL';       // e.g. https://xyzabc.supabase.co
const SUPABASE_ANON_KEY = 'YOUR_SUPABASE_ANON_KEY'; // public anon key (safe to expose)

// ── Lightweight Supabase REST helper (no npm needed) ──────────────────────────
async function supabaseInsert(table, payload) {
  if (SUPABASE_URL === 'YOUR_SUPABASE_URL') return; // skip until configured
  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/${table}`, {
      method:  'POST',
      headers: {
        'Content-Type':  'application/json',
        'apikey':         SUPABASE_ANON_KEY,
        'Authorization': `Bearer ${SUPABASE_ANON_KEY}`,
        'Prefer':        'return=minimal'
      },
      body: JSON.stringify(payload)
    });
    if (!res.ok) console.warn('[Supabase] insert failed:', res.status);
  } catch (e) {
    console.warn('[Supabase] network error:', e.message);
  }
}

async function supabaseFetchStats() {
  if (SUPABASE_URL === 'YOUR_SUPABASE_URL') return null;
  try {
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/analyses?select=verdict,credibility_score,created_at&order=created_at.desc&limit=100`,
      {
        headers: {
          'apikey':         SUPABASE_ANON_KEY,
          'Authorization': `Bearer ${SUPABASE_ANON_KEY}`
        }
      }
    );
    if (!res.ok) return null;
    return await res.json();
  } catch (e) { return null; }
}

/**
 * Call this after every analysis completes.
 * Only logs: verdict, score, text length — NO article content is stored.
 */
window.logAnalysisToSupabase = async function(result, textLength) {
  await supabaseInsert('analyses', {
    verdict:          result.verdict,
    credibility_score: result.credibility,
    manipulation_score: result.manipulation,
    sentiment_positive: result.sentiment?.positive || 0,
    sentiment_negative: result.sentiment?.negative || 0,
    bias_label:        result.bias?.label || 'Unknown',
    ml_used:           result.mlUsed || false,
    text_length:       textLength,
    // No article text is stored — privacy first
  });
};

/**
 * Fetch live community stats from Supabase and update the live counter.
 */
window.loadLiveStats = async function() {
  const data = await supabaseFetchStats();
  if (!data || data.length === 0) return;

  const totalEl = document.getElementById('live-total');
  const fakeEl  = document.getElementById('live-fake');
  const realEl  = document.getElementById('live-real');
  if (!totalEl) return;

  const fakeCount = data.filter(d => d.credibility_score < 40).length;
  const realCount = data.filter(d => d.credibility_score >= 70).length;

  totalEl.textContent = data.length;
  if (fakeEl) fakeEl.textContent = fakeCount;
  if (realEl) realEl.textContent = realCount;
};

// Load stats on page start
document.addEventListener('DOMContentLoaded', () => {
  window.loadLiveStats && window.loadLiveStats();
});
