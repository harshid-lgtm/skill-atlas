import { createContext, useContext, type ReactNode } from 'react';
import { useFavorites } from './lib/useFavorites';
import { useTheme, type Theme } from './lib/useTheme';

interface AppContextValue {
  favorites: ReadonlySet<string>;
  toggleFavorite: (id: string) => void;
  theme: Theme;
  toggleTheme: () => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  const { favorites, toggleFavorite } = useFavorites();
  const { theme, toggleTheme } = useTheme();
  return (
    <AppContext.Provider value={{ favorites, toggleFavorite, theme, toggleTheme }}>
      {children}
    </AppContext.Provider>
  );
}

export function useApp(): AppContextValue {
  const value = useContext(AppContext);
  if (!value) throw new Error('useApp must be used inside AppProvider');
  return value;
}
