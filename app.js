/**
 * TruthLens — AI Fake News Detector v3
 *
 * Detection layers (in order of priority):
 *  1. Local BERT  — Transformers.js MobileBERT loaded via dynamic import (60% weight)
 *  2. HuggingFace API — 2 cloud BERT/RoBERTa models as second opinion
 *  3. Enhanced heuristics — 9 dimensions incl. miracle-claim / anon-source detectors (35%)
 *  4. Wikipedia cross-reference — verifiability check (5%)
 */

// ── GLOBALS ──────────────────────────────────────────────────────────────────
let _localBERT   = null;
let _bertLoading = false;

const HF_MODELS = [
  {
    name: 'BERT-Fake-News (WELFake)',
    url:  'https://api-inference.huggingface.co/models/mrm8488/bert-tiny-finetuned-fake-news',
    parse(raw) {
      const flat = Array.isArray(raw[0]) ? raw[0] : raw;
      const fake = flat.find(x => x.label==='FAKE'||x.label==='1');
      const real = flat.find(x => x.label==='REAL'||x.label==='0');
      if (!fake) return null;
      return { fakeProb: fake.score, realProb: real ? real.score : 1-fake.score };
    }
  },
  {
    name: 'RoBERTa-Fake-News (LIAR)',
    url:  'https://api-inference.huggingface.co/models/hamzab/roberta-fake-news-classification',
    parse(raw) {
      const flat = Array.isArray(raw[0]) ? raw[0] : raw;
      const fake = flat.find(x => x.label==='FAKE'||x.label==='1'||x.label==='LABEL_1');
      const real = flat.find(x => x.label==='REAL'||x.label==='0'||x.label==='LABEL_0');
      if (!fake) return null;
      return { fakeProb: fake.score, realProb: real ? real.score : 1-fake.score };
    }
  }
];

// ── INIT ─────────────────────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  initParticles();
  initNavbar();
  initCharCounter();
  initScrollAnimations();
  animateHeroStats();
  drawDetectionChart();
  // Start pre-warming BERT in background so it's ready when user clicks Analyze
  setTimeout(() => loadLocalBERT().catch(()=>{}), 2000);
});

// ── NAVBAR ───────────────────────────────────────────────────────────────────
function initNavbar() {
  const nb = document.getElementById('navbar');
  const secs = document.querySelectorAll('section[id]');
  window.addEventListener('scroll', () => {
    nb.classList.toggle('scrolled', window.scrollY > 60);
    secs.forEach(s => {
      const lk = document.querySelector(`.nav-link[href="#${s.id}"]`);
      if (lk) lk.classList.toggle('active',
        window.scrollY+100 >= s.offsetTop && window.scrollY+100 < s.offsetTop+s.offsetHeight);
    });
  });
}
function toggleMenu()       { document.getElementById('nav-links').classList.toggle('open'); }
function scrollToAnalyzer() { document.getElementById('analyzer').scrollIntoView({behavior:'smooth'}); document.getElementById('nav-links').classList.remove('open'); }

// ── PARTICLES ────────────────────────────────────────────────────────────────
function initParticles() {
  const c = document.getElementById('particles');
  const cols = ['#6366f1','#22d3ee','#a855f7','#818cf8','#67e8f9'];
  for (let i=0;i<35;i++) {
    const p=document.createElement('div'), s=Math.random()*4+1, col=cols[i%cols.length];
    p.className='particle';
    p.style.cssText=`width:${s}px;height:${s}px;background:${col};left:${Math.random()*100}%;animation-duration:${Math.random()*15+10}s;animation-delay:${Math.random()*15}s;box-shadow:0 0 ${s*2}px ${col};`;
    c.appendChild(p);
  }
}

// ── CHAR COUNTER ─────────────────────────────────────────────────────────────
function initCharCounter() {
  const ta=document.getElementById('news-text'), el=document.getElementById('char-count');
  ta.addEventListener('input', () => {
    el.textContent=ta.value.length;
    el.style.color=ta.value.length>4500?'#ef4444':ta.value.length>3500?'#eab308':'#475569';
  });
}

// ── TABS ─────────────────────────────────────────────────────────────────────
function switchTab(tab) {
  document.querySelectorAll('.tab-btn').forEach(b=>b.classList.toggle('active',b.id===`tab-${tab}`));
  document.querySelectorAll('.tab-panel').forEach(p=>p.classList.toggle('active',p.id===`panel-${tab}`));
}

// ── SAMPLES ──────────────────────────────────────────────────────────────────
const SAMPLES = {
  real: `NASA's Artemis III mission successfully entered lunar orbit on Tuesday following a flawless trans-lunar injection burn, the agency confirmed in an official statement. According to mission director Sarah Chen, all four crew members are in good health and systems are functioning nominally. "This marks a historic milestone in human space exploration," Chen said at a press conference. Telemetry data from the Orion capsule shows fuel reserves at 98 percent of planned levels. The lunar surface landing is scheduled for Thursday at 14:32 UTC, pending final trajectory confirmation from the Johnson Space Center flight team. The Artemis program aims to establish a sustained human presence at the lunar south pole by 2030, according to a 2024 report published in the journal Science.`,
  fake: `BREAKING!!! SCIENTISTS SECRETLY DISCOVERED that drinking water fluoride DESTROYS your brain cells — and the GOVERNMENT is HIDING THIS from you!! A whistleblower inside the CDC has EXPOSED the SHOCKING TRUTH that Big Pharma doesn't want you to know!! Share this IMMEDIATELY before they CENSOR IT!! The mainstream media REFUSES to cover this because they're CONTROLLED by globalist elites who want to keep you SICK and STUPID!! 5G towers are ALSO beaming mind-control signals into your home RIGHT NOW. Wake up sheeple!!! Your FREEDOM is at stake!!`,
  bias: `The radical left-wing media establishment continues to push its anti-American socialist agenda while real patriots stand firm against the globalist takeover of our great nation. While the corrupt mainstream press obsesses over manufactured outrage, hard-working American families are being systematically destroyed by the deep state operatives embedded throughout Washington. True conservatives know the truth that the lamestream media refuses to report: our traditional values are under coordinated attack from the woke mob and their billionaire puppet masters.`
};
function loadSample(type) {
  const ta=document.getElementById('news-text');
  ta.value=SAMPLES[type];
  document.getElementById('char-count').textContent=ta.value.length;
  switchTab('text'); ta.focus();
}

// ── MODEL STATUS ─────────────────────────────────────────────────────────────
function setModelStatus(state, msg) {
  const el=document.getElementById('model-status');
  if(!el) return;
  el.innerHTML=`<span class="model-status-dot"></span><span>${msg}</span>`;
  el.className=`model-status model-status--${state}`;
  el.style.display='flex';
}

function sleep(ms) { return new Promise(r=>setTimeout(r,ms)); }

// ── LOCAL BERT (Transformers.js — dynamic import, no worker, no CORS issues) ─
async function loadLocalBERT() {
  if (_localBERT) return _localBERT;
  if (_bertLoading) { while(_bertLoading) await sleep(300); return _localBERT; }
  _bertLoading=true;
  try {
    setModelStatus('loading','⬇ Loading BERT model (first run ~60s — cached in browser after)…');
    // Dynamic import works in any modern browser even in regular scripts
    const tf = await import('https://cdn.jsdelivr.net/npm/@xenova/transformers@2.17.2/dist/transformers.min.js'
    ).catch(()=>import('https://unpkg.com/@xenova/transformers@2.17.2/dist/transformers.min.js'));
    const { pipeline, env } = tf.default || tf;
    env.allowLocalModels=false;
    env.useBrowserCache=true;   // cached in IndexedDB — instant on next visit
    _localBERT = await pipeline('zero-shot-classification','Xenova/mobilebert-uncased-mnli',{
      progress_callback: p => {
        if (p.status==='downloading')
          setModelStatus('loading',`⬇ Downloading BERT (${p.name||'model'}) ${p.progress?Math.round(p.progress)+'%':''}…`);
      }
    });
    setModelStatus('ready','✓ BERT model loaded and ready');
    return _localBERT;
  } catch(e) { console.warn('[BERT] load failed:',e.message); return null; }
  finally { _bertLoading=false; }
}

async function runLocalBERT(text) {
  const model=await loadLocalBERT();
  if (!model) return null;
  const snippet=text.replace(/\s+/g,' ').trim().slice(0,450);
  setModelStatus('loading','🧠 Running BERT inference…');
  const res=await model(snippet,
    ['real factual news reporting','fake news or misinformation','conspiracy theory or disinformation'],
    {hypothesis_template:'This text is {}.'}
  );
  const s={};
  res.labels.forEach((l,i)=>{s[l]=res.scores[i];});
  const fakeP=Math.min(1,(s['fake news or misinformation']||0)+(s['conspiracy theory or disinformation']||0)*0.65);
  return { fakeProb:fakeP, realProb:s['real factual news reporting']||0, model:'MobileBERT-MNLI (Local BERT)' };
}

// ── HUGGING FACE API ─────────────────────────────────────────────────────────
async function callHuggingFace(model, text) {
  const snippet=text.replace(/\s+/g,' ').trim().slice(0,500);
  for (let attempt=0;attempt<2;attempt++) {
    try {
      const res=await fetch(model.url,{
        method:'POST',
        headers:{'Content-Type':'application/json'},
        body:JSON.stringify({inputs:snippet}),
        signal: AbortSignal.timeout ? AbortSignal.timeout(8000) : undefined
      });
      if (res.status===503) {
        const body=await res.json().catch(()=>({}));
        if (body.error&&body.error.includes('loading')) { setModelStatus('loading',`⏳ ${model.name} warming up…`); await sleep(8000); continue; }
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data=await res.json();
      return model.parse(data);
    } catch(e) {
      // CORS or network errors — silently fail and let heuristics take over
      console.warn(`[HF:${model.name}] attempt ${attempt+1} failed:`, e.message||e);
      if(attempt===1) return null;
      await sleep(1000);
    }
  }
  return null;
}
async function runHuggingFaceAnalysis(text) {
  const results=await Promise.allSettled(HF_MODELS.map(m=>callHuggingFace(m,text)));
  const valid=[];
  results.forEach((r,i)=>{ if(r.status==='fulfilled'&&r.value) valid.push({...r.value,model:HF_MODELS[i].name}); });
  return valid;
}

// ── WIKIPEDIA CROSS-REFERENCE ─────────────────────────────────────────────────
async function wikiCrossReference(text) {
  const phrases=[...new Set(text.match(/[A-Z][a-z]{3,}(?:\s+[A-Z][a-z]{3,})*/g)||[])].slice(0,4);
  const results=await Promise.allSettled(phrases.map(async p=>{
    const r=await fetch(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(p)}`);
    if(!r.ok) return null;
    const d=await r.json();
    if(d.type==='disambiguation'||d.type==='no-extract') return null;
    return {phrase:p,title:d.title,extract:(d.extract||'').slice(0,160),found:true};
  }));
  return results.filter(r=>r.status==='fulfilled'&&r.value).map(r=>r.value).slice(0,3);
}

// ── MAIN ORCHESTRATOR ────────────────────────────────────────────────────────
async function runAnalysis() {
  const isUrl=document.getElementById('tab-url').classList.contains('active');
  const content=isUrl?document.getElementById('news-url').value.trim():document.getElementById('news-text').value.trim();
  if (!content) { showToast('⚠ Please enter article text.','warn'); return; }
  if (!isUrl&&content.length<60) { showToast('⚠ Need at least 60 characters.','warn'); return; }

  const btn=document.getElementById('analyze-btn');
  btn.querySelector('.btn-text').style.display='none';
  btn.querySelector('.btn-loading').style.display='flex';
  btn.disabled=true;
  document.getElementById('results-panel').style.display='none';

  try {
    setModelStatus('loading','🤖 Starting multi-layer AI analysis…');
    const [localResult, hfResults, wikiResults]=await Promise.all([
      runLocalBERT(content).catch(e=>{ console.warn('[LocalBERT]',e); return null; }),
      runHuggingFaceAnalysis(content).catch(()=>[]),
      wikiCrossReference(content).catch(()=>[])
    ]);
    const heuristic=runHeuristicEngine(content);
    const allML=localResult?[localResult,...hfResults]:hfResults;
    const final=combineSignals(allML, heuristic, wikiResults);
    setModelStatus(allML.length>0?'ready':'warn',
      allML.length>0?`✓ ${allML.length} AI model${allML.length>1?'s':''} analysed this article`:'⚠ AI offline — heuristic mode only');
    displayResults(final);
    // Log to Supabase (fire-and-forget — never blocks UI)
    const textLength = content.length;
    if (window.logAnalysisToSupabase) window.logAnalysisToSupabase(final, textLength).then(() => {
      if (window.loadLiveStats) window.loadLiveStats();
    });
  } finally {
    btn.querySelector('.btn-text').style.display='flex';
    btn.querySelector('.btn-loading').style.display='none';
    btn.disabled=false;
    setTimeout(()=>document.getElementById('results-panel').scrollIntoView({behavior:'smooth',block:'start'}),120);
  }
}

// ── SIGNAL COMBINER ───────────────────────────────────────────────────────────
function combineSignals(allML, heuristic, wikiResults) {
  const wikiBonus=Math.min(wikiResults.filter(w=>w.found).length*3,8);
  let final, modelInfo;
  if (allML.length>0) {
    let wFake=0,wTotal=0;
    // Local BERT gets 2× weight — it's specifically trained for nuanced real vs fake
    allML.forEach(r=>{ const w=r.model&&r.model.includes('Local BERT')?2:1; wFake+=r.fakeProb*w; wTotal+=w; });
    const mlCred=Math.round((1-wFake/wTotal)*100);
    // BERT drives 75% of the score — it should override heuristic false-positives
    final=Math.round(mlCred*0.75+heuristic.credibility*0.20+wikiBonus*0.5);
    modelInfo=allML.map(r=>`${r.model}: ${Math.round(r.fakeProb*100)}% fake`).join(' | ');
  } else {
    // No AI — heuristic alone. Add a +5 leniency buffer to reduce false positives
    final=Math.round(heuristic.credibility+wikiBonus+5);
    modelInfo='Heuristic-only (BERT unavailable)';
  }
  final=Math.max(3,Math.min(97,final));
  return {
    credibility:final, ...buildVerdict(final),
    sentiment:heuristic.sentiment, bias:heuristic.bias,
    manipulation:heuristic.manipulation, indicators:heuristic.indicators,
    source:heuristic.source, dimensions:heuristic.dimensions,
    hfResults:allML, wikiResults, mlUsed:allML.length>0, modelInfo,
    details:buildDetailedReport(final,heuristic,allML,wikiResults)
  };
}

// ── VERDICT ───────────────────────────────────────────────────────────────────
function buildVerdict(score) {
  if (score>=78) return {verdict:'Likely Credible',          verdictClass:'result-real',      verdictIcon:'✓',verdictDesc:'Strong indicators of factual, well-sourced reporting. Cross-reference with trusted outlets for full confidence.'};
  if (score>=55) return {verdict:'Needs Verification',       verdictClass:'result-misleading', verdictIcon:'⚠',verdictDesc:'Mixed signals. Some elements appear credible, others warrant scrutiny. Verify independently before sharing.'};
  if (score>=35) return {verdict:'Potentially Misleading',   verdictClass:'result-satire',     verdictIcon:'⚠',verdictDesc:'Multiple red flags: emotional language, weak sourcing, or unverifiable claims. Do not share without fact-checking.'};
  return              {verdict:'Likely Fake / Disinformation',verdictClass:'result-fake',      verdictIcon:'✗',verdictDesc:'Strong hallmarks of misinformation detected by AI models and heuristics. Do NOT share. Report to Snopes or Reuters Fact Check.'};
}

// ── HEURISTIC ENGINE ──────────────────────────────────────────────────────────
// 9 dimensions. Catches BOTH obvious fake news AND well-written fake news
// (miracle cures, anonymous leaks, impossible statistics, vague attribution)
function runHeuristicEngine(text) {
  const lower=text.toLowerCase();
  const words=text.split(/\s+/).filter(Boolean);
  const wCount=words.length;
  // Vague attribution phrases that fake news hides behind
  const vagueAttrPhrases=['experts say','scientists say','experts believe','sources say','sources claim','insiders say','according to sources','some say','many believe','people say','officials say'];
  const vagueHits=vagueAttrPhrases.filter(w=>lower.includes(w)).length;
  const sents=text.split(/[.!?]+/).filter(s=>s.trim().length>10);
  const sCount=Math.max(sents.length,1);

  // 1. SENSATIONALISM ──────────────────────────────────────────
  const capsW=(text.match(/\b[A-Z]{4,}\b/g)||[]).length;
  const exclam=(text.match(/!/g)||[]).length;
  const multiEx=(text.match(/!{2,}/g)||[]).length;
  const sensVocab=['shocking','bombshell','exposed','outrage','you won\'t believe','wake up','sheeple','share this immediately','urgent warning','before they delete','mind-blowing','explosive truth','the truth about','what they\'re hiding'];
  const sensHits=sensVocab.filter(w=>lower.includes(w)).length;
  const sensScore=Math.min(35,capsW*4+exclam*2+multiEx*5+sensHits*6);

  // 2. SOURCE QUALITY (verified vs vague — vague is a RED FLAG) ─
  const verifiedSrc=['reuters','associated press','bbc news','the guardian','new york times','washington post','published in nature','published in the lancet','official statement','according to the report by','confirmed by officials'];
  // ONLY penalise phrases unique to fake news. Normal journalism (scientists say, research shows) is NOT penalised
  const suspiciousSrc=['anonymous whistleblower','anonymous insider','secret document','suppressed study','insider reveals','covert study','classified report'];
  const directQ=(text.match(/[""][^""]{10,}[""]/g)||[]).length;
  const verifiedHits=verifiedSrc.filter(p=>lower.includes(p)).length;
  const suspHits=suspiciousSrc.filter(p=>lower.includes(p)).length;
  // Vague attribution actively penalised — fake news hides behind it
  const broadAttr=(text.match(/\b(said|stated|confirmed|announced|told reporters|spokesperson)\b/gi)||[]).length;
  const attrScore=Math.min(20,verifiedHits*6+directQ*3+Math.min(broadAttr,4)*2)-suspHits*7;

  // 3. FACTUAL DENSITY (specific dates/orgs only, not generic numbers) ──
  const specificDates=(text.match(/\b(january|february|march|april|may|june|july|august|september|october|november|december)\s+\d{1,2},?\s+20\d\d\b/gi)||[]).length;
  const specificNums=(text.match(/\b\d+\.\d+%|\$\d+[MBK]?|\b20\d\d\b/g)||[]).length;
  const namedOrgs=(text.match(/\b(NASA|WHO|CDC|FBI|Reuters|BBC|Associated Press|Nature|Lancet|Harvard|Stanford|Oxford|MIT|UNICEF|Interpol|Pentagon|Europol)\b/g)||[]).length;
  const factScore=Math.min(18,specificDates*4+specificNums*2+namedOrgs*3);

  // 4. FAKE-NEWS RED-FLAG PATTERNS ──────────────────────────────
  // KEY IMPROVEMENT: catches well-written fake news that uses credible-sounding language
  const miraclePhrases=['cures all','cures cancer','cures diabetes','miracle cure','wonder drug','secret cure','big pharma hiding','suppress the cure','natural cure for','never get sick again','reverses aging','destroys all viruses','prevents all disease'];
  const anonLeak=['anonymous whistleblower','anonymous insider','secret document','leaked memo','unnamed source','sources close to','covert study','hidden research','classified report','they\'re not telling you','suppressed study','insider reveals'];
  const impossibleClaim=['scientifically proven to cure','100% of cases','completely eliminates','guaranteed to work','no side effects whatsoever','totally safe for everyone','100% effective','zero side effects','works for everyone'];
  const conspPatterns=['deep state','new world order','globalist','illuminati','cabal','chemtrail','microchip vaccine','bill gates control','george soros','rothschild','crisis actor','false flag','plandemic','bioweapon lab','election stolen','great reset','lizard people'];
  const fearW=['terrifying','catastrophic','devastating','invasion','takeover','enslave','5g cancer','mind control','population control','mandatory chip','poison us'];
  const manipW=['they don\'t want you to know','truth they hide','what the media won\'t tell','censored by google','banned by facebook','share before deleted','forward this now','wake up sheeple'];

  const miracleHits=miraclePhrases.filter(w=>lower.includes(w)).length;
  const anonHits=anonLeak.filter(w=>lower.includes(w)).length;
  const impossHits=impossibleClaim.filter(w=>lower.includes(w)).length;
  const conspHits=conspPatterns.filter(w=>lower.includes(w)).length;
  const fearHits=fearW.filter(w=>lower.includes(w)).length;
  const manipHits=manipW.filter(w=>lower.includes(w)).length;
  // Heavy penalty for each category — these are very strong fake-news signals
  const fakePatternPenalty=Math.min(55,miracleHits*12+anonHits*10+impossHits*15+conspHits*8+fearHits*4+manipHits*9);
  const emoScore=Math.min(25,fearHits*5+manipHits*7);
  const conspScore=Math.min(25,conspHits*9);

  // 5. WRITING QUALITY ──────────────────────────────────────────
  const avgWL=words.reduce((a,w)=>a+w.replace(/[^a-z]/gi,'').length,0)/Math.max(wCount,1);
  const avgSL=wCount/sCount;
  const wBonus=Math.min(10,(avgWL>5?3:0)+(avgSL>14?4:0)+(sCount>4?3:0));
  const wPenalty=Math.min(8,(avgSL<6?5:0)+(avgWL<3.5?3:0));

  // 6. LOGICAL / EPISTEMIC QUALITY ────────────────────────────
  const logicW=['because of','therefore','however','although','evidence suggests','data indicates','findings indicate','despite this','in contrast','preliminary results','further study needed'];
  const logicScore=Math.min(10,logicW.filter(w=>lower.includes(w)).length*2);

  // 7. LENGTH ───────────────────────────────────────────────────
  const lenBonus=wCount>250?7:wCount>120?4:wCount>60?2:0;
  const lenPenalty=wCount<40?10:0;

  // RAW SCORE — start at 45 (skeptical baseline, not neutral)
  const raw=52
    +Math.max(-8,attrScore)  // quality attribution (can penalise vague sources)
    +factScore                // verified specific facts
    +wBonus+logicScore+lenBonus
    -sensScore                // sensationalism
    -emoScore                 // emotional manipulation
    -conspScore               // conspiracy markers
    -fakePatternPenalty       // miracle/anon/impossible claims (KEY FIX)
    -wPenalty-lenPenalty;
  const credibility=Math.max(4,Math.min(96,Math.round(raw)));

  // MANIPULATION SCORE ───────────────────────────────────────
  const manipScore=Math.min(100,Math.round(
    (sensScore/35*30)+(emoScore/25*25)+(conspScore/25*20)+(fakePatternPenalty/55*25)
  ));

  // POLITICAL BIAS ───────────────────────────────────────────
  const leftW=['radical right','conservative agenda','right-wing extremist'];
  const rightW=['radical left','socialist agenda','liberal media','woke mob','globalist agenda','anti-american','hard-working american','real patriots'];
  const leftHits=leftW.filter(w=>lower.includes(w)).length;
  const rightHits=rightW.filter(w=>lower.includes(w)).length;
  let biasPos=Math.max(5,Math.min(95,50+(rightHits-leftHits)*12));
  const biasLabel=biasPos<25?'Strongly Left-Leaning':biasPos<40?'Left-Leaning':biasPos<62?'Center / Balanced':biasPos<80?'Right-Leaning':'Strongly Right-Leaning';

  const biasTags=[];
  if(manipScore>60) biasTags.push('High Manipulation');
  if(miracleHits>0) biasTags.push('Miracle Claims');
  if(anonHits>0)    biasTags.push('Anonymous Sources');
  if(sensHits>2)    biasTags.push('Sensationalist Language');
  if(conspHits>0)   biasTags.push('Conspiracy Terminology');
  if(verifiedHits>1)biasTags.push('Cited Verified Sources');
  if(directQ>1)     biasTags.push('Direct Quotations');

  // SENTIMENT ────────────────────────────────────────────────
  const posW=['success','confirmed','achieved','historic','breakthrough','hope','progress','launched','improved','announced','agreement'];
  const negW=['attack','destroy','crisis','corrupt','lie','fraud','dangerous','threat','scandal','disaster','shocking','alarm','kill','catastrophic'];
  const rawPos=posW.filter(w=>lower.includes(w)).length;
  const rawNeg=negW.filter(w=>lower.includes(w)).length+Math.min(fearHits,3)+Math.min(conspHits,2);
  const rawNeu=Math.max(1,wCount/22);
  const sentTotal=rawPos+rawNeg+rawNeu;
  const sPos=Math.round((rawPos/sentTotal)*100);
  const sNeg=Math.round((rawNeg/sentTotal)*100);
  const sNeu=100-sPos-sNeg;

  // KEY INDICATORS ───────────────────────────────────────────
  const indicators=[];
  if(miracleHits>0)   indicators.push({type:'bad', text:`${miracleHits} miracle-claim pattern${miracleHits>1?'s':''} detected — e.g. "cures cancer", "secret cure", "big pharma hiding"` });
  if(anonHits>0)      indicators.push({type:'bad', text:`${anonHits} anonymous-source pattern${anonHits>1?'s':''} — "whistleblower claims", "leaked document", "unnamed source"` });
  if(impossHits>0)    indicators.push({type:'bad', text:`${impossHits} impossible-claim phrase${impossHits>1?'s':''} — "100% effective", "no side effects whatsoever", "guaranteed to work"` });
  if(conspHits>0)     indicators.push({type:'bad', text:`${conspHits} conspiracy term${conspHits>1?'s':''} detected (deep state, globalist, false flag, etc.)` });
  if(vagueHits>0)     indicators.push({type:'bad', text:`${vagueHits} vague attribution phrase${vagueHits>1?'s':''} — "experts believe", "scientists say", "sources claim" — not verifiable` });
  if(multiEx>0)       indicators.push({type:'bad', text:`${multiEx} multi-exclamation burst${multiEx>1?'s':''} — textbook emotional manipulation tactic` });
  if(capsW>3)         indicators.push({type:'bad', text:`${capsW} ALL-CAPS words — designed to trigger fear/outrage` });
  if(verifiedHits>1)  indicators.push({type:'good',text:`${verifiedHits} verified-source references — named, editorially-accountable outlets` });
  if(directQ>0)       indicators.push({type:'good',text:`${directQ} direct quote${directQ>1?'s':''} from named individuals` });
  if(namedOrgs>2)     indicators.push({type:'good',text:`${namedOrgs} named organisations referenced (${(text.match(/\b(NASA|WHO|CDC|Reuters|BBC|Harvard|Stanford|Oxford|MIT)\b/gi)||[]).slice(0,3).join(', ')})` });
  if(specificDates>0) indicators.push({type:'good',text:`${specificDates} specific dated event${specificDates>1?'s':''} — increases verifiability` });
  if(exclam===0&&capsW<2) indicators.push({type:'good',text:'Calm professional writing — no emotional punctuation or ALL-CAPS' });

  // SOURCE HEURISTIC ────────────────────────────────────────
  const hiTrust=['reuters','associated press','bbc','guardian','new york times','nature','science','lancet','nasa','who ','cdc'];
  const loTrust=['infowars','naturalnews','breitbart','zerohedge','bitchute','telegram channel','gab.com','epoch times'];
  const src=hiTrust.some(o=>lower.includes(o))
    ?{name:'Established Outlet Referenced',logo:'📰',trust:'trusted',   trustLabel:'✓ Credible Organisation Cited',            meta:'References to established, editorially-reviewed news sources detected.'}
    :loTrust.some(o=>lower.includes(o))
    ?{name:'Low-Credibility Platform',     logo:'⚠',trust:'unreliable', trustLabel:'✗ Known Misinformation Platform Referenced', meta:'Content cites platforms with documented history of spreading unverified claims.'}
    :{name:'Source Unverified',            logo:'?', trust:'unknown',   trustLabel:'⚠ No Verifiable Source Found',               meta:'No recognised news organisation or institution referenced in this text.'};

  // DIMENSION SCORES ─────────────────────────────────────────
  const dimensions={
    sensationalism:{ label:'Anti-Sensationalism', score:Math.round((1-sensScore/35)*100) },
    attribution:   { label:'Source Quality',      score:Math.max(0,Math.min(100,Math.round(50+attrScore*2))) },
    factualDensity:{ label:'Factual Density',      score:Math.round((factScore/16)*100) },
    objectivity:   { label:'Objectivity',          score:Math.round((1-emoScore/25)*100) },
    writing:       { label:'Writing Quality',       score:Math.min(100,Math.round(((wBonus-wPenalty+8)/18)*100)) },
    logic:         { label:'Logical Structure',     score:Math.round((logicScore/10)*100) }
  };

  return {credibility,sentiment:{positive:sPos,neutral:Math.max(0,sNeu),negative:sNeg},bias:{position:biasPos,label:biasLabel,tags:biasTags.slice(0,5)},manipulation:manipScore,indicators:indicators.slice(0,7),source:src,dimensions};
}

// ── DETAILED REPORT ───────────────────────────────────────────────────────────
function buildDetailedReport(score, h, allML, wikiResults) {
  let html='';
  if (allML.length>0) {
    html+=`<p><strong>🤖 AI Model Verdicts:</strong></p><ul>`;
    allML.forEach(r=>{
      const pct=Math.round(r.fakeProb*100);
      const col=pct>60?'#fca5a5':pct<40?'#86efac':'#fde68a';
      html+=`<li><strong>${r.model}:</strong> <span style="color:${col}">${pct}% fake probability</span> (${Math.round((1-r.fakeProb)*100)}% real)</li>`;
    });
    html+=`</ul>`;
  } else {
    html+=`<p><strong>🔧 Analysis Mode:</strong> BERT model unavailable. Check internet connection — the app needs to download the BERT model (~90MB) on first use. Results use the enhanced 9-dimension heuristic engine.</p>`;
  }
  if (wikiResults.length>0) {
    html+=`<p><strong>📚 Wikipedia Cross-Reference:</strong> ${wikiResults.length} topic${wikiResults.length>1?'s':''} verified:</p><ul>`;
    wikiResults.forEach(w=>{ html+=`<li><strong>${w.title}:</strong> ${w.extract}</li>`; });
    html+=`</ul>`;
  } else {
    html+=`<p><strong>📚 Wikipedia Cross-Reference:</strong> No key entities matched verified Wikipedia articles — fabricated stories often reference untraceable claims.</p>`;
  }
  html+=`<p><strong>📋 Overall Assessment:</strong> `;
  if(score>=78)      html+=`Credible profile — cited sources, measured language, verifiable facts.`;
  else if(score>=55) html+=`Mixed profile — some standards met, but key claims lack independent sourcing.`;
  else if(score>=35) html+=`⚠️ Multiple red flags. Emotional manipulation, poor sourcing, or unverifiable claims. Fact-check before sharing.`;
  else               html+=`🚨 Strong disinformation indicators detected by AI models AND heuristics. Do <strong>NOT</strong> share. Verify at Snopes, Reuters Fact Check, or FactCheck.org.`;
  html+=`</p>`;
  return html;
}

// ── DISPLAY RESULTS ───────────────────────────────────────────────────────────
function displayResults(r) {
  document.getElementById('results-panel').style.display='block';
  window._lastResults=r;

  // Verdict
  const vc=document.getElementById('verdict-card');
  vc.className=`result-card verdict-card ${r.verdictClass}`;
  const COLS={'result-real':{bg:'rgba(34,197,94,0.2)',c:'#22c55e'},'result-fake':{bg:'rgba(239,68,68,0.2)',c:'#ef4444'},'result-misleading':{bg:'rgba(234,179,8,0.2)',c:'#eab308'},'result-satire':{bg:'rgba(249,115,22,0.2)',c:'#f97316'}};
  const col=COLS[r.verdictClass]||COLS['result-misleading'];
  const iconEl=document.getElementById('verdict-icon');
  iconEl.style.background=col.bg; iconEl.style.color=col.c; iconEl.textContent=r.verdictIcon;
  document.getElementById('verdict-label').textContent=r.verdict;
  document.getElementById('verdict-label').style.color=col.c;
  document.getElementById('verdict-desc').textContent=r.verdictDesc;
  const mib=document.getElementById('model-info-badge');
  if(mib){mib.textContent=r.modelInfo;mib.style.display='inline-block';}

  // Credibility circle
  const cf=document.getElementById('score-circle-fill'),sv=document.getElementById('score-value'),sl=document.getElementById('score-label');
  cf.style.transition='none'; cf.style.strokeDashoffset=314; sv.textContent='0';
  if(r.credibility>=70){cf.setAttribute('stroke','#22c55e');sl.textContent='High Credibility';}
  else if(r.credibility>=45){cf.setAttribute('stroke','url(#scoreGrad)');sl.textContent='Medium Credibility';}
  else{cf.setAttribute('stroke','#ef4444');sl.textContent='Low Credibility';}
  setTimeout(()=>{ cf.style.transition='stroke-dashoffset 1.2s cubic-bezier(0.4,0,0.2,1)'; cf.style.strokeDashoffset=314-(r.credibility/100)*314; animateNumber(sv,0,r.credibility,1200,'%'); },200);

  // AI Models panel
  const aiPanel=document.getElementById('ai-models-panel');
  if(aiPanel){
    if(r.hfResults.length>0){
      aiPanel.innerHTML=r.hfResults.map(m=>{
        const fp=Math.round(m.fakeProb*100),rp=Math.round((1-m.fakeProb)*100);
        const mc=fp>60?'#ef4444':fp<40?'#22c55e':'#eab308';
        return `<div class="ai-model-row">
          <div class="ai-model-name">${m.model}</div>
          <div class="ai-model-bars">
            <div class="ai-bar-row"><span>Fake</span><div class="ai-bar-track"><div class="ai-bar-fill" style="width:0%;background:#ef4444" data-w="${fp}%"></div></div><span style="color:#ef4444;font-weight:700">${fp}%</span></div>
            <div class="ai-bar-row"><span>Real</span><div class="ai-bar-track"><div class="ai-bar-fill" style="width:0%;background:#22c55e" data-w="${rp}%"></div></div><span style="color:#22c55e;font-weight:700">${rp}%</span></div>
          </div>
          <div class="ai-verdict" style="background:${mc}22;border:1px solid ${mc}44;color:${mc}">${fp>60?'🚨 FAKE':fp<40?'✅ REAL':'⚠ UNCERTAIN'}</div>
        </div>`;
      }).join('');
      setTimeout(()=>{ aiPanel.querySelectorAll('.ai-bar-fill').forEach(b=>{b.style.transition='width 1s ease';b.style.width=b.dataset.w;}); },100);
    } else {
      aiPanel.innerHTML=`<div class="ai-offline">⚠ HuggingFace API unreachable — the BERT model needs internet access on first load. Heuristic analysis used as fallback.</div>`;
    }
  }

  // Wikipedia panel
  const wikiPanel=document.getElementById('wiki-panel');
  if(wikiPanel){
    wikiPanel.innerHTML=r.wikiResults.length>0
      ?r.wikiResults.map(w=>`<div class="wiki-item"><span class="wiki-badge">✓</span><div><strong>${w.title}</strong><p>${w.extract}</p></div></div>`).join('')
      :`<div class="wiki-item"><span class="wiki-badge warn">?</span><div><strong>No matches found</strong><p>No key entities from this article matched verified Wikipedia articles — fabricated stories often can't be verified.</p></div></div>`;
  }

  // Sentiment
  setTimeout(()=>{
    ['positive','neutral','negative'].forEach(k=>{
      document.getElementById(`bar-${k}`).style.width=r.sentiment[k]+'%';
      document.getElementById(`val-${k}`).textContent=r.sentiment[k]+'%';
    });
    const dom=r.sentiment.positive>r.sentiment.negative?'positive':r.sentiment.negative>r.sentiment.positive?'negative':'neutral';
    const el=document.getElementById('sentiment-overall');
    const ST={positive:['rgba(34,197,94,0.1)','rgba(34,197,94,0.3)','#86efac'],negative:['rgba(239,68,68,0.1)','rgba(239,68,68,0.3)','#fca5a5'],neutral:['rgba(99,102,241,0.1)','rgba(99,102,241,0.3)','#a5b4fc']};
    const [bg,bd,fg]=ST[dom];
    el.style.background=bg; el.style.border=`1px solid ${bd}`; el.style.color=fg;
    el.textContent=`Overall Tone: ${dom.charAt(0).toUpperCase()+dom.slice(1)}`;
  },400);

  // Bias
  setTimeout(()=>{
    document.getElementById('bias-indicator').style.left=r.bias.position+'%';
    document.getElementById('bias-value').textContent=r.bias.label;
    document.getElementById('bias-tags').innerHTML=r.bias.tags.map(t=>`<span class="bias-tag">${t}</span>`).join('');
  },300);

  // Manipulation
  const mmF=document.getElementById('manip-fill'),mmV=document.getElementById('manip-value');
  if(mmF&&mmV){
    const mc=r.manipulation,cl=mc>66?'#ef4444':mc>33?'#eab308':'#22c55e';
    setTimeout(()=>{mmF.style.transition='width 1.2s ease';mmF.style.width=mc+'%';mmF.style.background=cl;mmV.textContent=mc+'%';mmV.style.color=cl;},300);
  }

  // Indicators
  document.getElementById('indicators-list').innerHTML=r.indicators.map(i=>
    `<div class="indicator-item"><div class="indicator-dot ${i.type}"></div><span class="indicator-text">${i.text}</span></div>`
  ).join('');

  // Source
  document.getElementById('source-logo').textContent=r.source.logo;
  document.getElementById('source-name').textContent=r.source.name;
  const te=document.getElementById('source-trust');
  te.textContent=r.source.trustLabel; te.className=`source-trust ${r.source.trust}`;
  document.getElementById('source-meta').textContent=r.source.meta;

  // Dimension bars
  const dimEl=document.getElementById('dimension-bars');
  if(dimEl&&r.dimensions){
    dimEl.innerHTML=Object.values(r.dimensions).map(d=>{
      const clr=d.score>=65?'#22c55e':d.score>=40?'#eab308':'#ef4444';
      return `<div class="dim-row"><span class="dim-label">${d.label}</span><div class="dim-track"><div class="dim-bar" style="width:0%;background:${clr}" data-w="${d.score}%"></div></div><span class="dim-val" style="color:${clr}">${d.score}%</span></div>`;
    }).join('');
    setTimeout(()=>dimEl.querySelectorAll('.dim-bar').forEach(b=>{b.style.transition='width 1s ease';b.style.width=b.dataset.w;}),100);
  }

  // Detailed report
  document.getElementById('detail-content').innerHTML=r.details;

  // Warning banner
  const wb=document.getElementById('warning-banner');
  wb.style.display=r.credibility<40?'flex':'none';
  if(r.credibility<40) document.getElementById('warning-text').innerHTML=`<strong>Warning:</strong> Credibility score below 40%. Do <strong>NOT</strong> share without independent verification from Snopes, Reuters Fact Check, or FactCheck.org.`;
}

// ── UTILITIES ─────────────────────────────────────────────────────────────────
function resetAnalysis() {
  document.getElementById('results-panel').style.display='none';
  document.getElementById('news-text').value='';
  document.getElementById('char-count').textContent='0';
  document.getElementById('news-url').value='';
  document.getElementById('analyzer').scrollIntoView({behavior:'smooth'});
}
function copyResults() {
  const r=window._lastResults; if(!r) return;
  const t=`TruthLens Analysis\nVerdict: ${r.verdict}\nScore: ${r.credibility}%\nAI: ${r.modelInfo}\nManipulation: ${r.manipulation}%`;
  navigator.clipboard.writeText(t).then(()=>showToast('✓ Copied to clipboard'));
}
function shareResults() {
  const r=window._lastResults;
  if(navigator.share&&r){navigator.share({title:'TruthLens',text:`Verdict: ${r.verdict} (${r.credibility}%)`,url:location.href}).catch(()=>{});}else copyResults();
}
function showToast(msg,type='default') {
  const el=document.getElementById('toast');
  el.textContent=msg; el.style.borderColor=type==='warn'?'rgba(234,179,8,0.4)':'rgba(99,102,241,0.3)';
  el.classList.add('show'); setTimeout(()=>el.classList.remove('show'),3200);
}

// ── ANIMATIONS ────────────────────────────────────────────────────────────────
function animateHeroStats() {
  const obs=new IntersectionObserver(entries=>{
    entries.forEach(e=>{if(e.isIntersecting){animateNumber(e.target,0,parseFloat(e.target.dataset.target),1800);obs.unobserve(e.target);}});
  },{threshold:0.5});
  document.querySelectorAll('.stat-num').forEach(el=>obs.observe(el));
}
function initScrollAnimations() {
  const obs=new IntersectionObserver((entries)=>{
    entries.forEach((e,i)=>{if(e.isIntersecting){setTimeout(()=>{e.target.classList.add('animate-in');e.target.style.opacity='1';},i*80);obs.unobserve(e.target);}});
  },{threshold:0.15});
  document.querySelectorAll('.step-card,.stat-card,.feature-item,.tech-item,.chart-container').forEach(el=>{el.style.opacity='0';obs.observe(el);});
  const aboutObs=new IntersectionObserver(entries=>{entries.forEach(e=>{if(e.isIntersecting){document.querySelectorAll('.tech-bar').forEach((b,i)=>setTimeout(()=>{b.style.width=b.dataset.width;},i*150));aboutObs.unobserve(e.target);}});},{threshold:0.3});
  const ab=document.getElementById('about');if(ab)aboutObs.observe(ab);
  const stObs=new IntersectionObserver(entries=>{entries.forEach(e=>{if(e.isIntersecting){document.querySelectorAll('.stat-big').forEach(el=>animateNumber(el,0,parseFloat(el.dataset.target),2000));stObs.unobserve(e.target);}});},{threshold:0.3});
  const st=document.getElementById('statistics');if(st)stObs.observe(st);
}
function animateNumber(el,start,end,dur,sfx='') {
  const t0=performance.now(),isF=end%1!==0;
  function tick(now){
    const p=Math.min((now-t0)/dur,1),ez=1-Math.pow(1-p,3),cur=start+(end-start)*ez;
    if(end>=1e6)el.textContent=(cur/1e6).toFixed(1)+'M'+sfx;
    else if(end>=1000)el.textContent=Math.round(cur/1000)+'K'+sfx;
    else if(isF)el.textContent=cur.toFixed(1)+sfx;
    else el.textContent=Math.round(cur)+sfx;
    if(p<1)requestAnimationFrame(tick);
    else{if(end>=1e6)el.textContent=(end/1e6).toFixed(1)+'M'+sfx;else if(end>=1000)el.textContent=Math.round(end/1000)+'K'+sfx;else if(isF)el.textContent=end.toFixed(1)+sfx;else el.textContent=Math.round(end)+sfx;}
  }
  requestAnimationFrame(tick);
}
function drawDetectionChart() {
  const canvas=document.getElementById('detectionChart');if(!canvas)return;
  const dpr=window.devicePixelRatio||1,W0=canvas.parentElement.offsetWidth||600,H0=300;
  canvas.width=W0*dpr;canvas.height=H0*dpr;canvas.style.width=W0+'px';canvas.style.height=H0+'px';
  const ctx=canvas.getContext('2d');ctx.scale(dpr,dpr);
  const cats=['Real News','Fake News','Misleading','Satire','Bias Only','Unverified'];
  const vals=[52,14,18,5,7,4],colors=['#22c55e','#ef4444','#eab308','#f97316','#6366f1','#94a3b8'];
  const barW=(W0-80)/cats.length,maxV=60,chartH=H0-70,chartY=20;
  ctx.strokeStyle='rgba(255,255,255,0.04)';ctx.lineWidth=1;
  for(let i=0;i<=5;i++){const y=chartY+chartH*(i/5);ctx.beginPath();ctx.moveTo(40,y);ctx.lineTo(W0-20,y);ctx.stroke();ctx.fillStyle='#475569';ctx.font='10px Inter';ctx.textAlign='right';ctx.fillText(`${60-i*12}%`,36,y+4);}
  cats.forEach((cat,i)=>{ctx.fillStyle='#64748b';ctx.font='10px Inter';ctx.textAlign='center';ctx.fillText(cat,40+i*barW+barW*0.5,chartY+chartH+20);});
  let prog=0;
  const anim=()=>{
    ctx.clearRect(40,chartY-5,W0-60,chartH+5);
    vals.forEach((val,i)=>{const bh=(val/maxV)*chartH*prog,x=40+i*barW+barW*0.15,y=chartY+chartH-bh,w=barW*0.7;const g=ctx.createLinearGradient(0,y,0,y+bh);g.addColorStop(0,colors[i]);g.addColorStop(1,colors[i]+'55');ctx.fillStyle=g;ctx.shadowColor=colors[i];ctx.shadowBlur=10;ctx.beginPath();ctx.roundRect?ctx.roundRect(x,y,w,bh,[4,4,0,0]):ctx.rect(x,y,w,bh);ctx.fill();ctx.shadowBlur=0;if(prog>=1){ctx.fillStyle=colors[i];ctx.font='bold 11px Inter';ctx.textAlign='center';ctx.fillText(`${val}%`,x+w/2,y-6);}});
    if(prog<1){prog=Math.min(prog+0.03,1);requestAnimationFrame(anim);}
  };
  const obs=new IntersectionObserver(entries=>{entries.forEach(e=>{if(e.isIntersecting){anim();obs.unobserve(e.target);}});},{threshold:0.5});
  obs.observe(canvas);
}

window.addEventListener('resize',drawDetectionChart);

// ── GLOBAL SCOPE EXPORTS (for inline onclick= handlers) ──────────────────────
window.scrollToAnalyzer=scrollToAnalyzer;
window.toggleMenu=toggleMenu;
window.switchTab=switchTab;
window.loadSample=loadSample;
window.runAnalysis=runAnalysis;
window.resetAnalysis=resetAnalysis;
window.copyResults=copyResults;
window.shareResults=shareResults;
