export async function onRequestPost(context) {
  try {
    const authHeader = context.request.headers.get('Authorization') || '';
    const body = await context.request.text();

    const nvidiaRes = await fetch('https://integrate.api.nvidia.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': authHeader
      },
      body
    });

    const data = await nvidiaRes.text();
    return new Response(data, {
      status: nvidiaRes.status,
      headers: {
        'Content-Type': 'application/json'
      }
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: { message: err.message } }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' }
    });
  }
}
