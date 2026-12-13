export async function onRequestPost(context) {
  try {
    const key = (context.request.headers.get('xi-api-key') || '').trim();
    if (!key) {
      return Response.json({ error: 'Chave CVoice não informada.' }, { status: 400 });
    }

    const body = await context.request.json();
    const voiceId = String(body?.voiceId || '').trim();
    const text = String(body?.text || '').trim();
    const modelId = String(body?.modelId || 'eleven_multilingual_v2').trim();

    if (!voiceId || !text) {
      return Response.json({ error: 'voiceId e text são obrigatórios.' }, { status: 400 });
    }

    const res = await fetch(`https://cvoice.ai/api/eleven/v1/text-to-speech/${encodeURIComponent(voiceId)}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'xi-api-key': key
      },
      body: JSON.stringify({
        text,
        model_id: modelId
      })
    });

    if (!res.ok) {
      const errText = await res.text();
      return new Response(errText, {
        status: res.status,
        headers: { 'Content-Type': 'application/json' }
      });
    }

    const audioBuf = await res.arrayBuffer();
    return new Response(audioBuf, {
      status: 200,
      headers: {
        'Content-Type': res.headers.get('Content-Type') || 'audio/mpeg'
      }
    });
  } catch (err) {
    return Response.json({ error: err.message || 'Erro ao gerar áudio no CVoice.' }, { status: 500 });
  }
}
