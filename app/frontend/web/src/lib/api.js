async function request(url, options) {
  const res = await fetch(url, options);
  let data = null;
  try {
    data = await res.json();
  } catch {
    /* corps vide */
  }
  if (!res.ok) {
    const error = new Error("Request failed");
    error.status = res.status;
    error.data = data;
    throw error;
  }
  return data;
}

const postJson = (url, body) =>
  request(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

export const getMe = () => request("/auth/me");
export const login = (email, password) => postJson("/auth/login", { email, password });
export const logout = () => request("/auth/logout", { method: "POST" });
export const getConfig = () => request("/config");
export const optimize = (requestBody) => postJson("/optimize", requestBody);
