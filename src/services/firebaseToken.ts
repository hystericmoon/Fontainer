// Strictly in-memory OAuth access token cache (never stored in localStorage/sessionStorage)
let cachedDriveAccessToken: string | null = null;

export function getGoogleDriveAccessToken(): string | null {
  return cachedDriveAccessToken;
}

export function setGoogleDriveAccessToken(token: string | null): void {
  cachedDriveAccessToken = token;
}

export function clearGoogleDriveAccessToken(): void {
  cachedDriveAccessToken = null;
}
