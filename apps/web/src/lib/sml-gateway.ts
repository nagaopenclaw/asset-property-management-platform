type GatewayRequest = {
  model?: string;
  system: string;
  user: string;
  temperature?: number;
};

type GatewayVisionRequest = {
  model?: string;
  system: string;
  user: string;
  imageDataUrl: string;
  temperature?: number;
};

function stripCodeFences(content: string) {
  const trimmed = content.trim();

  if (!trimmed.startsWith('```')) {
    return trimmed;
  }

  const lines = trimmed.split('\n');
  if (lines[0].startsWith('```')) {
    lines.shift();
  }
  if (lines.at(-1)?.trim() === '```') {
    lines.pop();
  }

  return lines.join('\n').trim();
}

async function postGateway(body: unknown) {
  const endpoint = process.env.SML_GATEWAY_URL;
  if (!endpoint) return null;

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${process.env.SML_GATEWAY_API_KEY ?? 'dummy'}`,
    },
    body: JSON.stringify(body),
    cache: 'no-store',
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Gateway request failed (${response.status}): ${text}`);
  }

  return response.json();
}

function parseGatewayJson<T>(payload: unknown): T | null {
  if (typeof payload !== 'object' || payload === null || !('choices' in payload)) return null;

  const choices = (payload as { choices?: Array<{ message?: { content?: unknown } }> }).choices;
  const content = choices?.[0]?.message?.content;

  if (typeof content !== 'string') {
    return null;
  }

  const cleaned = stripCodeFences(content);
  return JSON.parse(cleaned) as T;
}

export async function callGatewayJson<T>({
  model = 'sml/auto',
  system,
  user,
  temperature = 0.2,
}: GatewayRequest): Promise<T | null> {
  const payload = await postGateway({
    model,
    temperature,
    response_format: { type: 'json_object' },
    messages: [
      { role: 'system', content: system },
      { role: 'user', content: user },
    ],
  });

  if (!payload) {
    return null;
  }

  return parseGatewayJson<T>(payload);
}

export async function callGatewayVisionJson<T>({
  model = 'sml/auto',
  system,
  user,
  imageDataUrl,
  temperature = 0.2,
}: GatewayVisionRequest): Promise<T | null> {
  const payload = await postGateway({
    model,
    temperature,
    response_format: { type: 'json_object' },
    messages: [
      { role: 'system', content: system },
      {
        role: 'user',
        content: [
          { type: 'text', text: user },
          { type: 'image_url', image_url: { url: imageDataUrl } },
        ],
      },
    ],
  });

  if (!payload) {
    return null;
  }

  return parseGatewayJson<T>(payload);
}
