import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export interface User {
  id: string;
  nome: string;
  sobrenome?: string;
  role: string;      // operador | gerencia | master
  perfil?: string;   // ADMIN | GERENCIA | OPERADOR
  schema: string;    // tenant
  cnpj?: string;
  empresa?: string;
}

interface AuthState {
  user: User | null;
  token: string | null;
  isAuthenticated: boolean;
  login: (d: { user: User; token: string }) => void;
  logout: () => void;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      user: null,
      token: null,
      isAuthenticated: false,
      login: ({ user, token }) => {
        localStorage.setItem('ae_token', token);
        set({ user, token, isAuthenticated: true });
      },
      logout: () => {
        localStorage.removeItem('ae_token');
        set({ user: null, token: null, isAuthenticated: false });
      },
    }),
    { name: 'ae_auth' },
  ),
);
