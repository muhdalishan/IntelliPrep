export const askNova = (message: string) => window.dispatchEvent(new CustomEvent('open-tutor', { detail: { message } }));
