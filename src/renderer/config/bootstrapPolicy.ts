import { createContext, useContext } from 'react';

export const SkipInitialFetchContext = createContext(false);

export function useSkipInitialFetch(): boolean {
  return useContext(SkipInitialFetchContext);
}
