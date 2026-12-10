import { createContext, useContext, useEffect, useState } from "react";
import { authAPI, userAPI } from "../services/api";
import { cleanupAllMedia } from "../utils/mediaCleanup";

const AuthContext = createContext();

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => {
    const raw = localStorage.getItem("user");
    try {
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  });
  const [loading, setLoading] = useState(Boolean(localStorage.getItem("accessToken")));

  useEffect(() => {
    const token = localStorage.getItem("accessToken");
    if (!token) {
      setLoading(false);
      return;
    }
    userAPI
      .getProfile()
      .then((res) => {
        setUser(res.data.user);
        localStorage.setItem("user", JSON.stringify(res.data.user));
      })
      .catch(() => {
        localStorage.removeItem("accessToken");
        localStorage.removeItem("refreshToken");
        localStorage.removeItem("user");
        setUser(null);
      })
      .finally(() => setLoading(false));
  }, []);

  const persistSession = ({ accessToken, refreshToken, user: userObj }) => {
    localStorage.setItem("accessToken", accessToken);
    localStorage.setItem("refreshToken", refreshToken);
    localStorage.setItem("user", JSON.stringify(userObj));
    setUser(userObj);
  };

  const login = async (credentials) => {
    const res = await authAPI.login(credentials);
    persistSession(res.data);
    return res.data.user;
  };

  const register = async (payload) => {
    const res = await authAPI.register(payload);
    persistSession(res.data);
    return res.data.user;
  };

  const logout = async () => {
    cleanupAllMedia({ permanentSpeechStop: true });
    try {
      const refreshToken = localStorage.getItem("refreshToken");
      await authAPI.logout(refreshToken);
    } catch {
      // Clear local session regardless
    } finally {
      localStorage.removeItem("accessToken");
      localStorage.removeItem("refreshToken");
      localStorage.removeItem("user");
      setUser(null);
    }
  };

  const refreshProfile = async () => {
    const res = await userAPI.getProfile();
    setUser(res.data.user);
    localStorage.setItem("user", JSON.stringify(res.data.user));
    return res.data.user;
  };

  return (
    <AuthContext.Provider
      value={{ user, setUser, loading, login, register, logout, refreshProfile }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
