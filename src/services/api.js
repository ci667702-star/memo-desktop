// Thin wrapper over the preload bridge: unwraps { ok, data } and throws ApiError otherwise.
export class ApiError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

export const hasBridge = () => typeof window !== 'undefined' && Boolean(window.retro);

async function call(ns, method, args) {
  if (!hasBridge()) throw new ApiError('NO_BRIDGE', '데스크톱 앱 안에서 실행해 주세요.');
  const res = await window.retro[ns][method](...args);
  if (!res || !res.ok) {
    const err = (res && res.error) || {};
    throw new ApiError(err.code || 'INTERNAL', err.message || '요청을 처리하지 못했습니다.');
  }
  return res.data;
}

// api.memo.list(filters) -> call('memo', 'list', [filters])
export const api = new Proxy(
  {},
  {
    get: (_t, ns) =>
      new Proxy(
        {},
        {
          get: (_m, method) =>
            (...args) =>
              call(ns, method, args),
        }
      ),
  }
);

export function onBridgeEvent(event, callback) {
  if (!hasBridge()) return () => {};
  return window.retro.on(event, callback);
}
