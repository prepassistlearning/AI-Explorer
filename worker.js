const SYS=`You extract data from Engineering Graphics questions (first-angle projection). Reply with JSON only, no prose: {"topic":"point"|"line"|"other","points":[{"n":"A","x":number|null,"d":number|null,"h":number|null}],"length":number|null}. d = distance from VP in mm: positive if IN FRONT of VP, negative if BEHIND VP. h = height from HP in mm: positive ABOVE HP, negative BELOW HP. x = distance along XY if stated, else null. Never invent values; use null for anything not stated.`;
const hits = new Map();
const J = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { 'content-type': 'application/json' } });

export default {
  async fetch(req, env) {
    const u = new URL(req.url);
    if (u.pathname === '/api/solve') {
      if (req.method !== 'POST') return J({ error: 'POST only' }, 405);
      if (!env.AI) return J({ error: 'Workers AI binding "AI" is not configured.', code: 'no_binding' }, 503);
      const ip = req.headers.get('cf-connecting-ip') || 'x', now = Date.now();
      const h = (hits.get(ip) || []).filter(t => now - t < 60000);
      if (h.length >= 6) return J({ error: 'Too many requests. Wait a minute.', code: 'throttle' }, 429);
      h.push(now); hits.set(ip, h);
      let b; try { b = await req.json(); } catch { return J({ error: 'Bad JSON' }, 400); }
      const q = String(b.q || '').slice(0, 1500);
      if (q.length < 5) return J({ error: 'Question too short' }, 400);
      try {
        const r = await env.AI.run('@cf/meta/llama-3.1-8b-instruct', {
          messages: [{ role: 'system', content: SYS }, { role: 'user', content: q }],
          max_tokens: 300, temperature: 0
        });
        let d = r.response;
        if (typeof d === 'string') { const m = d.match(/\{[\s\S]*\}/); d = m ? JSON.parse(m[0]) : null; }
        if (!d || typeof d !== 'object') return J({ error: 'AI returned unusable output', code: 'ai' }, 502);
        return J({ data: d, usage: r.usage || null });
      } catch (e) {
        const s = String((e && e.message) || e), quota = /4006|quota|neurons|limit/i.test(s);
        return J({ error: quota ? 'Daily free AI quota exhausted.' : 'AI call failed.', code: quota ? 'quota' : 'ai' }, quota ? 429 : 502);
      }
    }
    return env.ASSETS.fetch(req);
  }
};
