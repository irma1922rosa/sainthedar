const TRUSTED_CLIENT_TOKEN = '6A5AA1D4EAFF4E9FB37E23D68491D6F4';
const SEC_MS_GEC_VERSION = '1-143.0.3650.75';
const WIN_EPOCH_DIFF = 11644473600n;

async function generateSecMsGec() {
  const nowSec = BigInt(Math.floor(Date.now() / 1000));
  const winSec = nowSec + WIN_EPOCH_DIFF;
  const rounded = winSec - (winSec % 300n);
  const ticks = (rounded * 10000000n).toString();
  const data = new TextEncoder().encode(ticks + TRUSTED_CLIENT_TOKEN);
  const hashBuf = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(hashBuf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase();
}

function escapeXml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function uuidNoDash() {
  return crypto.randomUUID().replace(/-/g, '');
}

export async function onRequestPost(context) {
  try {
    const body = await context.request.json();
    const text = String(body?.text || '').trim();
    const voice = String(body?.voice || 'pt-BR-AntonioNeural').trim();

    if (!text) {
      return Response.json({ error: 'Texto vazio.' }, { status: 400 });
    }

    const secMsGec = await generateSecMsGec();
    const connId = uuidNoDash();
    const reqId = uuidNoDash();

    const wsUrl =
      `https://speech.platform.bing.com/consumer/speech/synthesize/readaloud/edge/v1` +
      `?TrustedClientToken=${TRUSTED_CLIENT_TOKEN}` +
      `&Sec-MS-GEC=${secMsGec}` +
      `&Sec-MS-GEC-Version=${SEC_MS_GEC_VERSION}` +
      `&ConnectionId=${connId}`;

    const wsRes = await fetch(wsUrl, {
      headers: {
        Upgrade: 'websocket',
        Origin: 'chrome-extension://jdiccldimpdaibmpdkjnbmckianbfold',
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0'
      }
    });

    const ws = wsRes.webSocket;
    if (!ws) {
      return Response.json({ error: `Falha ao abrir WebSocket Edge TTS (${wsRes.status}).` }, { status: 502 });
    }
    ws.accept();

    const audioChunks = [];
    const audioData = await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        try { ws.close(); } catch (_) {}
        reject(new Error('Tempo esgotado no Edge TTS.'));
      }, 15000);

      ws.addEventListener('message', async (event) => {
        if (typeof event.data === 'string') {
          if (event.data.includes('Path:turn.end')) {
            clearTimeout(timeout);
            try { ws.close(); } catch (_) {}
            const totalLen = audioChunks.reduce((acc, c) => acc + c.byteLength, 0);
            const merged = new Uint8Array(totalLen);
            let offset = 0;
            for (const c of audioChunks) {
              merged.set(c, offset);
              offset += c.byteLength;
            }
            resolve(merged);
          }
          return;
        }

        let buf;
        if (event.data instanceof ArrayBuffer) {
          buf = new Uint8Array(event.data);
        } else if (event.data instanceof Blob) {
          buf = new Uint8Array(await event.data.arrayBuffer());
        } else {
          return;
        }

        if (buf.byteLength < 2) return;
        const headerLen = (buf[0] << 8) | buf[1];
        const headerBytes = buf.subarray(2, 2 + headerLen);
        const headerStr = new TextDecoder().decode(headerBytes);
        if (headerStr.includes('Path:audio')) {
          const payload = buf.subarray(2 + headerLen);
          if (payload.byteLength > 0) {
            audioChunks.push(payload);
          }
        }
      });

      ws.addEventListener('error', () => {
        clearTimeout(timeout);
        reject(new Error('Erro na conexão WebSocket do Edge TTS.'));
      });

      const ts = new Date().toISOString();
      const configMsg =
        `X-Timestamp:${ts}\r\n` +
        `Content-Type:application/json; charset=utf-8\r\n` +
        `Path:speech.config\r\n\r\n` +
        JSON.stringify({
          context: {
            synthesis: {
              audio: {
                metadataoptions: { sentenceBoundaryEnabled: 'false', wordBoundaryEnabled: 'false' },
                outputFormat: 'audio-24khz-48kbitrate-mono-mp3'
              }
            }
          }
        });

      const ssml =
        `<speak version='1.0' xmlns='http://www.w3.org/2001/10/synthesis' xml:lang='pt-BR'>` +
        `<voice name='${escapeXml(voice)}'>` +
        `<prosody pitch='+0Hz' rate='+0%' volume='+0%'>${escapeXml(text)}</prosody>` +
        `</voice></speak>`;

      const ssmlMsg =
        `X-RequestId:${reqId}\r\n` +
        `Content-Type:application/ssml+xml\r\n` +
        `X-Timestamp:${ts}Z\r\n` +
        `Path:ssml\r\n\r\n` +
        ssml;

      ws.send(configMsg);
      ws.send(ssmlMsg);
    });

    if (!audioData || audioData.byteLength === 0) {
      return Response.json({ error: 'Edge TTS retornou áudio vazio.' }, { status: 502 });
    }

    return new Response(audioData, {
      status: 200,
      headers: { 'Content-Type': 'audio/mpeg' }
    });
  } catch (err) {
    return Response.json({ error: err.message || 'Erro no Edge TTS.' }, { status: 500 });
  }
}
