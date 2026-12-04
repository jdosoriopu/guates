import { withDeadline } from "./deadline.js";

const FALLBACK = "No pudimos conectarnos con el servidor. Revisa tu conexión e intenta de nuevo.";

export class ApiError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function request(path, { method = "GET", token, body, signal } = {}) {
  let res, json;
  try {
    [res, json] = await withDeadline(async (abort) => {
      const r = await fetch(`/api/cata${path}`, {
        method,
        headers: {
          Accept: "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
        },
        body: body !== undefined ? JSON.stringify(body) : undefined,
        signal: abort,
      });
      return [r, r.status === 204 ? null : await r.json().catch(() => null)];
    }, { signal });
  } catch {
    throw new ApiError(0, "network", FALLBACK);
  }
  if (res.status === 204) return null;
  if (!res.ok) throw new ApiError(res.status, json?.code ?? "server_error", json?.error ?? FALLBACK);
  // null stays reserved for a real 204, so any other 2xx must carry an object.
  if (json === null || typeof json !== "object") throw new ApiError(0, "bad_response", "No pudimos leer la respuesta. Intenta de nuevo.");
  return json;
}

const at = (code) => `/${encodeURIComponent(code)}`;
const query = (params) => {
  const q = new URLSearchParams(Object.entries(params).filter(([, v]) => v != null).map(([k, v]) => [k, String(v)])).toString();
  return q ? `?${q}` : "";
};

export const cataApi = {
  join: (code, name) => request(`${at(code)}/join`, { method: "POST", body: { name } }),
  state: (code, token, v, { signal } = {}) => request(`${at(code)}/state${query({ v })}`, { token, signal }),
  save: (code, token, position, answers, { signal } = {}) =>
    request(`${at(code)}/answers/${encodeURIComponent(position)}`, { method: "PUT", token, body: answers, signal }),
  savePicks: (code, token, stage, position, words, { signal } = {}) =>
    request(`${at(code)}/momentos/${encodeURIComponent(stage)}/${encodeURIComponent(position)}`, { method: "PUT", token, body: { words }, signal }),
  listo: (code, token, stage, done, { signal } = {}) =>
    request(`${at(code)}/listo/${encodeURIComponent(stage)}`, { method: "PUT", token, body: { done }, signal }),
  room: (code, key, v, { signal } = {}) => request(`${at(code)}/room${query({ v })}`, { token: key, signal }),
};
