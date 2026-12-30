// "I speak Bambara": picked once, the app then opens on the assistant.
const KEY = 'yobou:voice-first';
export const isVoiceFirst = () => { try { return localStorage.getItem(KEY) === '1'; } catch { return false; } };
export const setVoiceFirst = (on) => { try { if (on) localStorage.setItem(KEY, '1'); else localStorage.removeItem(KEY); } catch { /* private mode */ } };

// Which seller speaks: 'woman' (Kan) or 'man'.
const WHO = 'yobou:seller';
export const sellerVoice = () => { try { return localStorage.getItem(WHO) === 'man' ? 'man' : 'woman'; } catch { return 'woman'; } };
export const setSellerVoice = (who) => { try { localStorage.setItem(WHO, who); } catch { /* private mode */ } };
