import { createContext } from 'react';
export type Target = { id: string; panel: 'Temperature' | 'Network' };
export const Selection = createContext<Target | undefined>(undefined);
