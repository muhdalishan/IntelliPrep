export const pct = (share: number) => `${Math.round(share * 100)}%`;

export const askNova = (message: string) => window.dispatchEvent(new CustomEvent('open-tutor', { detail: { message } }));
