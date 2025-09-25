// api/nlu.js
export default async function handler(req, res) {
  try {
    if (req.method !== 'POST') {
      return res.status(405).json({ error: 'Method not allowed' });
    }

    // Для Vercel body уже спарсен (если нет — используйте middleware), но проверим:
    const { query } = req.body || {};
    if (!query) return res.status(400).json({ error: 'No query' });

    const system = `Ты экстрактор параметров недвижимости. Верни строго JSON с полями:
priceMin, priceMax, seaMax, yearMin, yearMax, layout, floor, type (квартира|вилла|другое),
ready (true|false|null), installment (true|false|null), installmentMonths, city, amenities[] (русские теги).
Если не уверен — ставь null или пусто. Никакого текста вне JSON.`;

    // Вызов OpenAI (можно заменить на другого провайдера)
    const resp = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + process.env.OPENAI_API_KEY,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        model: 'gpt-4o-mini',
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: 'Запрос: ' + query }
        ],
        temperature: 0.1,
        response_format: { type: 'json_object' }
      })
    });

    if (!resp.ok) {
      const txt = await resp.text();
      return res.status(502).json({ error: 'LLM error', detail: txt });
    }

    const data = await resp.json();
    let parsed;
    try {
      parsed = JSON.parse(data.choices?.[0]?.message?.content || '{}');
    } catch {
      return res.status(502).json({ error: 'Bad JSON from LLM', raw: data });
    }

    const num = v => (v === null || v === undefined || v === '' ? null : Number(v));
    const bool = v => (typeof v === 'boolean' ? v : null);

    const out = {
      priceMin: num(parsed.priceMin),
      priceMax: num(parsed.priceMax),
      seaMax: num(parsed.seaMax),
      yearMin: num(parsed.yearMin),
      yearMax: num(parsed.yearMax),
      layout: parsed.layout || null,
      floor: parsed.floor || null,
      type: parsed.type || '',
      ready: bool(parsed.ready),
      installment: bool(parsed.installment),
      installmentMonths: num(parsed.installmentMonths),
      city: parsed.city || '',
      amenities: Array.isArray(parsed.amenities) ? parsed.amenities : []
    };

    return res.status(200).json(out);
  } catch (e) {
    return res.status(500).json({ error: 'Server error', detail: String(e) });
  }
}
