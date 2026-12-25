/** Curated, locally bundled emoji set (Unicode text, rendered by the system font). */
export const EMOJI_GROUPS: { id: string; label: string; emojis: string[] }[] = [
  { id: 'smileys', label: 'Smileys', emojis: ['😀', '😄', '😁', '😊', '🙂', '😉', '😍', '🥰', '😘', '😎', '🤩', '🥳', '😇', '🤗', '🤔', '🤨', '😐', '😶', '🙄', '😏', '😌', '😴', '🥱', '😮', '😯', '😲', '🥲', '😅', '😂', '🤣', '😭', '😢', '😤', '😬', '🫠', '🤭', '🫡', '🤫', '😳', '🥺'] },
  { id: 'gestures', label: 'Gesten', emojis: ['👋', '🤝', '👍', '👎', '👏', '🙌', '🙏', '💪', '✌️', '🤞', '🫶', '👌', '🤌', '👀', '🫂', '✍️', '🤙', '👊', '🫰', '☝️'] },
  { id: 'hearts', label: 'Herzen', emojis: ['🤍', '❤️', '🧡', '💛', '💚', '💙', '💜', '🖤', '🤎', '💖', '💫', '✨', '⭐', '🌟', '🔥', '💯', '🎉', '🎊', '🏆', '🥂'] },
  { id: 'nature', label: 'Natur', emojis: ['🌙', '☀️', '🌤️', '🌧️', '⛈️', '❄️', '🌬️', '🌊', '🌅', '🌃', '🌲', '🍂', '🌸', '🌻', '🐶', '🐱', '🦊', '🦉', '🐟', '🐚'] },
  { id: 'food', label: 'Essen', emojis: ['☕', '🍵', '🍰', '🍪', '🍞', '🥐', '🍕', '🍝', '🍛', '🍜', '🥗', '🍓', '🍎', '🍫', '🍷', '🍺', '🥤', '🧃', '🍳', '🥨'] },
  { id: 'activity', label: 'Aktivität', emojis: ['🎵', '🎶', '🎸', '🎹', '🎧', '🎮', '🎲', '♟️', '📚', '🎨', '📷', '🎬', '⚽', '🏀', '🚲', '🏃', '🧘', '🛶', '⛵', '🎭'] },
  { id: 'travel', label: 'Orte', emojis: ['🏙️', '🏘️', '🏠', '🗼', '⚓', '🚢', '🚆', '🚗', '🚕', '✈️', '🗺️', '🧭', '🏖️', '⛰️', '🌉', '🎡', '🏛️', '⛪', '🏟️', '🛒'] },
  { id: 'objects', label: 'Objekte', emojis: ['💡', '📱', '💻', '⌚', '📌', '📎', '🔑', '🕯️', '🎁', '📦', '✉️', '📝', '📅', '⏰', '🔔', '🔇', '🧩', '🪴', '🛠️', '🧳'] },
  { id: 'symbols', label: 'Symbole', emojis: ['✅', '☑️', '❌', '❗', '❓', '➡️', '⬅️', '🔁', '♻️', '⚠️', '💬', '💭', '🗯️', '🆗', '🆒', '🔜', '➕', '➖', '♾️', '〰️'] },
];

const RECENT_KEY = 'onyviq.emoji.recent';
export function recentEmojis(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]') as unknown;
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').slice(0, 16) : [];
  } catch {
    return [];
  }
}
export function pushRecentEmoji(e: string) {
  try {
    const next = [e, ...recentEmojis().filter((x) => x !== e)].slice(0, 16);
    localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch {
    /* storage unavailable */
  }
}
window.addEventListener('onyviq:forget', () => {
  try {
    localStorage.removeItem(RECENT_KEY);
  } catch {
    /* storage unavailable */
  }
});
