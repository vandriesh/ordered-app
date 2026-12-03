// The email is the customer's identity for this POC (ADR-0008). Browser storage can be
// unavailable (private mode, blocked storage), so every access is guarded.
const KEY = "fena.customerEmail"

export function getEmail(): string | null {
  try {
    return localStorage.getItem(KEY)
  } catch {
    return null
  }
}

export function setEmail(email: string | null): void {
  try {
    if (email) localStorage.setItem(KEY, email)
    else localStorage.removeItem(KEY)
  } catch {
    // ignore: the session just won't survive a reload
  }
}
