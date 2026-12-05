import { apiKey } from './lib/query';

export const goalsPath = '/api/goals';
export const goalsKey = apiKey(goalsPath);
export const dayKey = (date: string) => apiKey(`${goalsPath}/days`, date);
