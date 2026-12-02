export const DEFAULT_API_BASE_URL = 'http://3.24.13.80:4000';
export const DEFAULT_API_URL = `${DEFAULT_API_BASE_URL}/api/v1`;

export function getApiBaseUrl(): string {
  const envUrl = process.env.EXPO_PUBLIC_API_URL;
  if (envUrl) {
    return envUrl.replace(/\/api\/v1\/?$/, '').replace(/\/$/, '');
  }
  return DEFAULT_API_BASE_URL;
}

export function getApiV1Url(): string {
  const envUrl = process.env.EXPO_PUBLIC_API_URL;
  if (envUrl) {
    return envUrl.replace(/\/$/, '');
  }
  return DEFAULT_API_URL;
}
