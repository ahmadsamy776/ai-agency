async function req(method, url, body) {
  const res = await fetch(`/api${url}`, {
    method, headers: body ? { 'content-type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined,
  });
  const data = res.status === 204 ? null : await res.json().catch(() => null);
  if (!res.ok) throw new Error(data?.details?.join(', ') || data?.error || `HTTP ${res.status}`);
  return data;
}
export const api = {
  get: (u) => req('GET', u), post: (u, b) => req('POST', u, b ?? {}), patch: (u, b) => req('PATCH', u, b), put: (u, b) => req('PUT', u, b),
};
