const API_BASE = import.meta.env.VITE_API_BASE_URL || "/api/v1";

class ApiClient {
  getToken() {
    return localStorage.getItem("noc_jwt_token");
  }

  setToken(token) {
    if (token) {
      localStorage.setItem("noc_jwt_token", token);
    } else {
      localStorage.removeItem("noc_jwt_token");
    }
  }

  async request(path, options = {}) {
    const token = this.getToken();
    const headers = {
      ...(options.body instanceof FormData ? {} : { "Content-Type": "application/json" }),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(options.headers || {}),
    };

    const response = await fetch(`${API_BASE}${path}`, {
      ...options,
      headers,
    });

    if (response.status === 401 && !path.includes("/auth/login")) {
      this.setToken(null);
      window.dispatchEvent(new CustomEvent("noc:unauthorized"));
    }

    if (!response.ok) {
      let detail = `Request failed (${response.status})`;
      try {
        const errBody = await response.json();
        if (errBody?.errors && Array.isArray(errBody.errors)) {
          detail = errBody.errors.map((e) => `${e.field}: ${e.message}`).join("; ");
        } else if (errBody?.detail) {
          detail = typeof errBody.detail === "string" ? errBody.detail : JSON.stringify(errBody.detail);
        }
      } catch {
        // ignore parse error
      }
      throw new Error(detail);
    }

    if (options.responseType === "blob") {
      return await response.blob();
    }
    if (response.status === 204) {
      return null;
    }
    return await response.json();
  }

  get(path) {
    return this.request(path, { method: "GET" });
  }

  post(path, body) {
    return this.request(path, { method: "POST", body: JSON.stringify(body ?? {}) });
  }

  put(path, body) {
    return this.request(path, { method: "PUT", body: JSON.stringify(body ?? {}) });
  }

  patch(path, body) {
    return this.request(path, { method: "PATCH", body: JSON.stringify(body ?? {}) });
  }

  delete(path) {
    return this.request(path, { method: "DELETE" });
  }

  async downloadFile(path, filename) {
    const blob = await this.request(path, { method: "GET", responseType: "blob" });
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.URL.revokeObjectURL(url);
  }
}

export const api = new ApiClient();
