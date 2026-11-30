// Remembered-device token for one-tap repeat applies. Raw token only; the server stores a hash.
export const APPLY_DEVICE_KEY = "frg_apply_device";
export interface StoredDevice { token: string; label: string }

export function readStoredDevice(): StoredDevice | null {
  try {
    const v = JSON.parse(localStorage.getItem(APPLY_DEVICE_KEY) || "null");
    return v && typeof v.token === "string" && v.token.length >= 16 && typeof v.label === "string" ? { token: v.token, label: v.label.slice(0, 40) } : null;
  } catch { return null; }
}
export function writeStoredDevice(d: StoredDevice) {
  try { localStorage.setItem(APPLY_DEVICE_KEY, JSON.stringify(d)); } catch { /* storage unavailable */ }
}
export function clearStoredDevice() {
  try { localStorage.removeItem(APPLY_DEVICE_KEY); } catch { /* storage unavailable */ }
}
