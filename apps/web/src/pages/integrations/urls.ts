/** Quick client-side shape checks so obvious typos are caught before a request. The backend decides what is allowed. */
export const isHttpsUrl = (v: string): boolean => /^https:\/\/\S+$/i.test(v.trim()) && v.trim().length <= 1000;
export const isFeedUrl = (v: string): boolean => /^(https|webcal):\/\/\S+$/i.test(v.trim()) && v.trim().length <= 1000;
