const API_BASE = (import.meta.env.VITE_API_URL || "").replace(/\/$/, "");
const TOKEN_KEY = "fintrack_token";

export function getStoredToken() {
  return localStorage.getItem(TOKEN_KEY);
}

export function setStoredToken(token) {
  if (token) {
    localStorage.setItem(TOKEN_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_KEY);
  }
}

function buildQuery(params = {}) {
  const sp = new URLSearchParams();
  Object.entries(params).forEach(([key, val]) => {
    if (val !== undefined && val !== null && val !== "") {
      sp.append(key, String(val));
    }
  });
  const qs = sp.toString();
  return qs ? `?${qs}` : "";
}

async function apiRequest(path, options = {}) {
  const token = getStoredToken();
  const isFormData =
    typeof FormData !== "undefined" && options.body instanceof FormData;
  const headers = {
    ...(options.body && !isFormData ? { "Content-Type": "application/json" } : {}),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(options.headers || {}),
  };

  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
    credentials: "include",
  });

  if (response.status === 401 && !options.skipAuthEvent) {
    setStoredToken(null);
    window.dispatchEvent(new CustomEvent("fintrack:unauthorized"));
  }

  let data = null;
  const contentType = response.headers.get("content-type") || "";
  if (contentType.includes("application/json")) {
    data = await response.json();
  }

  if (!response.ok) {
    const message =
      (data && (data.error || data.message)) ||
      `Request failed with status ${response.status}`;
    const err = new Error(message);
    err.status = response.status;
    err.data = data;
    throw err;
  }

  return data;
}

export const authApi = {
  register: (payload) =>
    apiRequest("/api/auth/register", {
      method: "POST",
      body: JSON.stringify(payload),
      skipAuthEvent: true,
    }),
  login: (payload) =>
    apiRequest("/api/auth/login", {
      method: "POST",
      body: JSON.stringify(payload),
      skipAuthEvent: true,
    }),
  logout: () =>
    apiRequest("/api/auth/logout", {
      method: "POST",
      skipAuthEvent: true,
    }),
  me: () => apiRequest("/api/auth/me", { skipAuthEvent: true }),
  googleConfig: () =>
    apiRequest("/api/auth/google/config", { skipAuthEvent: true }),
  googleSignIn: (credential) =>
    apiRequest("/api/auth/google", {
      method: "POST",
      body: JSON.stringify({ credential }),
      skipAuthEvent: true,
    }),
};

export const transactionsApi = {
  list: (params) => apiRequest(`/api/transactions${buildQuery(params)}`),
  create: (payload) =>
    apiRequest("/api/transactions", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  update: (id, payload) =>
    apiRequest(`/api/transactions/${id}`, {
      method: "PUT",
      body: JSON.stringify(payload),
    }),
  remove: (id) =>
    apiRequest(`/api/transactions/${id}`, {
      method: "DELETE",
    }),
};

export const budgetsApi = {
  list: (params) => apiRequest(`/api/budgets${buildQuery(params)}`),
  create: (payload) =>
    apiRequest("/api/budgets", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  update: (id, payload) =>
    apiRequest(`/api/budgets/${id}`, {
      method: "PUT",
      body: JSON.stringify(payload),
    }),
  remove: (id) =>
    apiRequest(`/api/budgets/${id}`, {
      method: "DELETE",
    }),
};

export const analyticsApi = {
  summary: (params) => apiRequest(`/api/analytics/summary${buildQuery(params)}`),
  categories: (params) =>
    apiRequest(`/api/analytics/categories${buildQuery(params)}`),
  monthly: (params) => apiRequest(`/api/analytics/monthly${buildQuery(params)}`),
};

export const reportsApi = {
  summary: (params) => apiRequest(`/api/reports/summary${buildQuery(params)}`),
  exportCsv: async (params) => {
    const token = getStoredToken();
    const response = await fetch(
      `${API_BASE}/api/reports/export${buildQuery(params)}`,
      {
        method: "GET",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        credentials: "include",
      }
    );

    if (!response.ok) {
      let msg = "Failed to export CSV report.";
      try {
        const errJson = await response.json();
        msg = errJson.error || msg;
      } catch {
        // ignore
      }
      throw new Error(msg);
    }

    const blob = await response.blob();
    const disposition = response.headers.get("Content-Disposition") || "";
    const match = disposition.match(/filename="?([^"]+)"?/i);
    const filename = match ? match[1] : `fintrack-report.csv`;

    const url = window.URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.URL.revokeObjectURL(url);

    return {
      filename,
      count: Number(response.headers.get("X-Export-Count") || 0),
    };
  },
};

export const profileApi = {
  get: () => apiRequest("/api/profile"),
  update: (payload) =>
    apiRequest("/api/profile", {
      method: "PUT",
      body: JSON.stringify(payload),
    }),
  changePassword: (payload) =>
    apiRequest("/api/profile/change-password", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
};

export const notificationsApi = {
  list: () => apiRequest("/api/notifications"),
  markRead: (id) =>
    apiRequest(`/api/notifications/${id}/read`, {
      method: "PUT",
    }),
  markAllRead: () =>
    apiRequest("/api/notifications/read-all", {
      method: "PUT",
    }),
};

export const finGApi = {
  chat: (payload) =>
    apiRequest("/api/fin-g/chat", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  confirmAction: (actionId) =>
    apiRequest(`/api/fin-g/actions/${actionId}/confirm`, {
      method: "POST",
    }),
  cancelAction: (actionId) =>
    apiRequest(`/api/fin-g/actions/${actionId}/cancel`, {
      method: "POST",
    }),
  listSessions: () => apiRequest("/api/fin-g/sessions"),
  getSession: (sessionId) => apiRequest(`/api/fin-g/sessions/${sessionId}`),
  deleteSession: (sessionId) =>
    apiRequest(`/api/fin-g/sessions/${sessionId}`, {
      method: "DELETE",
    }),
  clearAllSessions: () =>
    apiRequest("/api/fin-g/sessions", {
      method: "DELETE",
    }),
};

export const receiptScannerApi = {
  status: () => apiRequest("/api/transactions/receipt/status"),
  scan: (payload) => {
    if (payload instanceof FormData) {
      return apiRequest("/api/transactions/receipt/scan", {
        method: "POST",
        body: payload,
      });
    }
    return apiRequest("/api/transactions/receipt/scan", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },
  upload: (formData) =>
    apiRequest("/api/transactions/receipt/upload", {
      method: "POST",
      body: formData,
    }),
  processLink: (payload) =>
    apiRequest("/api/transactions/receipt/process-link", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  scanQr: (payload) =>
    apiRequest("/api/transactions/receipt/scan-qr", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  confirm: (payload) =>
    apiRequest("/api/transactions/receipt/confirm", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
};
