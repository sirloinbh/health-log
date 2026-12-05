import { apiKey } from './lib/query';

export const pathOf = (date: string) => `/api/meals/${date}`;
export const keyOf = (date: string) => apiKey(pathOf(date));
