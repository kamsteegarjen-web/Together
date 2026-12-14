export const PILLARS = ['home', 'love', 'money', 'body', 'mind'] as const;
export type Pillar = (typeof PILLARS)[number];
export const PILLAR_GLYPH: Record<Pillar, string> = { home: '⌂', love: '♡', money: '€', body: '✦', mind: '☼' };
export const ROUTES = ['today', 'roadmap', 'goals', 'calendar', 'decisions', 'money', 'together', 'health', 'journal', 'settings'] as const;
export type Route = (typeof ROUTES)[number];
export const go = (r: Route) => { window.location.hash = `#/${r}`; };
export const daysUntil = (iso: string) => Math.ceil((new Date(iso + 'T00:00:00').getTime() - new Date(new Date().toDateString()).getTime()) / 86_400_000);
