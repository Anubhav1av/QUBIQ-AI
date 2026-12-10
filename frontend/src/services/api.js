import axios from "axios";

const API_BASE_URL = import.meta.env.VITE_API_URL || "http://localhost:8000/api";

const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: 65000,
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem("accessToken");
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

let isRefreshing = false;
let pendingQueue = [];

function processQueue(error, token = null) {
  pendingQueue.forEach(({ resolve, reject }) => {
    if (error) reject(error);
    else resolve(token);
  });
  pendingQueue = [];
}

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const original = error.config;
    if (
      error.response?.status === 401 &&
      !original?._retry &&
      !original?.url?.includes("/auth/login") &&
      !original?.url?.includes("/auth/refresh")
    ) {
      const refreshToken = localStorage.getItem("refreshToken");
      if (!refreshToken) {
        return Promise.reject(error);
      }

      if (isRefreshing) {
        return new Promise((resolve, reject) => {
          pendingQueue.push({ resolve, reject });
        }).then((newToken) => {
          original.headers.Authorization = `Bearer ${newToken}`;
          return api(original);
        });
      }

      original._retry = true;
      isRefreshing = true;

      try {
        const res = await axios.post(`${API_BASE_URL}/auth/refresh`, { refreshToken });
        const { accessToken, refreshToken: nextRefresh } = res.data;
        localStorage.setItem("accessToken", accessToken);
        localStorage.setItem("refreshToken", nextRefresh);
        processQueue(null, accessToken);
        original.headers.Authorization = `Bearer ${accessToken}`;
        return api(original);
      } catch (refreshErr) {
        processQueue(refreshErr, null);
        localStorage.removeItem("accessToken");
        localStorage.removeItem("refreshToken");
        localStorage.removeItem("user");
        return Promise.reject(refreshErr);
      } finally {
        isRefreshing = false;
      }
    }
    return Promise.reject(error);
  }
);

export function getApiErrorMessage(err, fallback = "Something went wrong.") {
  return (
    err?.response?.data?.error?.message ||
    err?.response?.data?.message ||
    err?.message ||
    fallback
  );
}

export const authAPI = {
  register: (data) => api.post("/auth/register", data),
  login: (data) => api.post("/auth/login", data),
  logout: (refreshToken) => api.post("/auth/logout", { refreshToken }),
  forgotPassword: (email) => api.post("/auth/forgot-password", { email }),
  resetPassword: (data) => api.post("/auth/reset-password", data),
};

export const userAPI = {
  getProfile: () => api.get("/users/profile"),
  updateProfile: (data) => api.put("/users/profile", data),
  updateSettings: (data) => api.put("/users/settings", data),
  deleteAccount: () => api.delete("/users/account"),
};

export const resumeAPI = {
  upload: (file) => {
    const formData = new FormData();
    formData.append("resume", file);
    return api.post("/resumes/upload", formData, {
      headers: { "Content-Type": "multipart/form-data" },
    });
  },
  list: () => api.get("/resumes"),
  get: (id) => api.get(`/resumes/${id}`),
  remove: (id) => api.delete(`/resumes/${id}`),
};

export const interviewAPI = {
  create: (data) => api.post("/interviews/create", data),
  generate: (id) => api.post(`/interviews/${id}/generate`),
  startGeneration: (id) => api.post(`/interviews/${id}/generate-start`),
  cancelGeneration: (id) => api.post(`/interviews/${id}/generate-cancel`),
  getGenerationStatus: (id) => api.get(`/interviews/${id}/generation-status`),
  start: (id, accessibilityMode = false) =>
    api.post(`/interviews/${id}/start`, { accessibilityMode }),
  get: (id) => api.get(`/interviews/${id}`),
  getCurrentQuestion: (id) => api.get(`/interviews/${id}/current-question`),
  submitAnswer: (id, data) => api.post(`/interviews/${id}/answer`, data),
  skipQuestion: (id, data) => api.post(`/interviews/${id}/skip`, data),
  complete: (id) => api.post(`/interviews/${id}/complete`),
  history: (params) => api.get("/interviews/history", { params }),
  remove: (id) => api.delete(`/interviews/${id}`),
};

export const codeAPI = {
  run: (data) => api.post("/code/run", data),
  submit: (data) => api.post("/code/submit", data),
  getSubmission: (id) => api.get(`/code/submissions/${id}`),
};

export const evaluationAPI = {
  listByInterview: (interviewId) => api.get(`/evaluations/${interviewId}`),
  retry: (id) => api.post(`/evaluations/${id}/retry`),
};

export const reportAPI = {
  get: (interviewId) => api.get(`/reports/${interviewId}`),
  download: (interviewId) => api.get(`/reports/${interviewId}/download`),
};

export const dashboardAPI = {
  overview: (params) => api.get("/dashboard/overview", { params }),
  analytics: () => api.get("/dashboard/analytics"),
  progress: () => api.get("/dashboard/progress"),
  recommendations: () => api.get("/dashboard/recommendations"),
};

export const speechAPI = {
  initSession: () => api.post("/speech/session"),
};

export default api;
