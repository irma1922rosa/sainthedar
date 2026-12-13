export async function onRequestGet(context) {
  try {
    const key = (context.request.headers.get('xi-api-key') || '').trim();
    if (!key) {
      return Response.json({ error: 'Chave CVoice não informada.' }, { status: 400 });
    }

    const res = await fetch('https://cvoice.ai/api/eleven/v1/voices', {
      method: 'GET',
      headers: { 'xi-api-key': key }
    });

    const text = await res.text();
    return new Response(text, {
      status: res.status,
      headers: { 'Content-Type': 'application/json' }
    });
  } catch (err) {
    return Response.json({ error: err.message || 'Erro ao consultar vozes no CVoice.' }, { status: 500 });
  }
}
