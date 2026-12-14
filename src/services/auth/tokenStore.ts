const TOKEN_STORAGE_KEY = "sub33.accessToken";
export const AUTH_TOKEN_CHANGED_EVENT = "sub33:auth-token-changed";

function readStoredToken(): string | null {
  if (typeof window === "undefined") return null;
  try {
    const token = localStorage.getItem(TOKEN_STORAGE_KEY);
    return token && token.trim() ? token : null;
  } catch {
    return null;
  }
}

let accessToken: string | null = readStoredToken();

export const tokenStore = {
  get: (): string | null => {
    if (!accessToken) accessToken = readStoredToken();
    return accessToken;
  },
  set: (token: string | null): void => {
    accessToken = token && token.trim() ? token : null;
    if (typeof window !== "undefined") {
      try {
        if (accessToken) localStorage.setItem(TOKEN_STORAGE_KEY, accessToken);
        else localStorage.removeItem(TOKEN_STORAGE_KEY);
        window.dispatchEvent(new CustomEvent(AUTH_TOKEN_CHANGED_EVENT, { detail: { token: accessToken } }));
      } catch {
        /* noop */
      }
    }
  },
  clear: (): void => {
    tokenStore.set(null);
  },
};
