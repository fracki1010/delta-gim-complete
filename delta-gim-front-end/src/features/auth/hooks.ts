import { useContext } from 'react';
import { AuthContext } from './context';
import type { AuthContextValue } from './types';

export function useAuth(): AuthContextValue {
  return useContext(AuthContext);
}
