import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { authApi, getStoredToken, setStoredToken } from "../services/api";
import { useTheme } from "./ThemeContext";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const { setTheme } = useTheme();

  const applyUser = useCallback(
    (userData) => {
      setUser(userData);
      if (userData?.preferred_theme) {
        setTheme(userData.preferred_theme);
      }
    },
    [setTheme]
  );

  const fetchMe = useCallback(async () => {
    const token = getStoredToken();
    if (!token) {
      setUser(null);
      setLoading(false);
      return;
    }
    try {
      const data = await authApi.me();
      applyUser(data.user);
    } catch {
      setStoredToken(null);
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, [applyUser]);

  useEffect(() => {
    fetchMe();
  }, [fetchMe]);

  useEffect(() => {
    const handleUnauthorized = () => {
      setStoredToken(null);
      setUser(null);
    };
    window.addEventListener("fintrack:unauthorized", handleUnauthorized);
    return () => {
      window.removeEventListener("fintrack:unauthorized", handleUnauthorized);
    };
  }, []);

  const login = useCallback(
    async (credentials) => {
      const data = await authApi.login(credentials);
      setStoredToken(data.token);
      applyUser(data.user);
      return data;
    },
    [applyUser]
  );

  const register = useCallback(
    async (payload) => {
      const data = await authApi.register(payload);
      setStoredToken(data.token);
      applyUser(data.user);
      return data;
    },
    [applyUser]
  );

  const loginWithGoogle = useCallback(
    async (credential) => {
      const data = await authApi.googleSignIn(credential);
      setStoredToken(data.token);
      applyUser(data.user);
      return data;
    },
    [applyUser]
  );

  const logout = useCallback(async () => {
    try {
      await authApi.logout();
    } catch {
      // Clear local session regardless of network failure
    } finally {
      setStoredToken(null);
      setUser(null);
    }
  }, []);

  const updateLocalUser = useCallback((nextUser) => {
    setUser(nextUser);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        isAuthenticated: Boolean(user),
        currency: user?.preferred_currency || "INR",
        login,
        register,
        loginWithGoogle,
        logout,
        refreshUser: fetchMe,
        updateLocalUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used within AuthProvider");
  }
  return ctx;
}
