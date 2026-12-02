import { DEFAULT_API_URL } from '../constants/api';
export { DEFAULT_API_URL };
const apiUrl = (process.env.EXPO_PUBLIC_API_URL || DEFAULT_API_URL).replace(/\/$/, '');

export function hasCitizenAuthServer() {
  return Boolean(apiUrl);
}

export interface CitizenProfile {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  state: string | null;
  district: string | null;
  locality: string | null;
}

export interface CitizenRegistration {
  name: string;
  phone: string;
  email?: string;
  state?: string;
  district?: string;
  locality?: string;
  password: string;
}

export interface CitizenAuthResult {
  user: CitizenProfile;
  accessToken: string;
  refreshToken: string;
}

export const DEVELOPMENT_CITIZEN = {
  mobile: '9999999999',
  password: 'Citizen@123',
} as const;

const developmentProfile: CitizenProfile = {
  id: 'development-citizen',
  name: 'Bhargav Test',
  phone: DEVELOPMENT_CITIZEN.mobile,
  email: null,
  state: 'Andhra Pradesh',
  district: 'Guntur',
  locality: 'Guntur',
};

function mobileDigits(value: string) {
  const digits = value.replace(/\D/g, '');
  return digits.length === 12 && digits.startsWith('91') ? digits.slice(2) : digits;
}

async function apiRequest<T>(path: string, options: RequestInit): Promise<T> {
  const response = await fetch(`${apiUrl}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      'X-Client-Platform': 'mobile',
      ...(options.headers || {}),
    },
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    if (body.details && typeof body.details === 'object') {
      const fieldMsgs = Object.entries(body.details)
        .map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(', ') : v}`)
        .join('\n');
      throw new Error(fieldMsgs || body.error || 'Validation error');
    }
    throw new Error(body.error || 'Could not connect to the server.');
  }
  return body as T;
}

export async function loginCitizen(mobile: string, password: string): Promise<CitizenAuthResult> {
  if (!apiUrl) {
    if (mobileDigits(mobile) !== DEVELOPMENT_CITIZEN.mobile || password !== DEVELOPMENT_CITIZEN.password) {
      throw new Error('Server is not configured. Use the development login shown on this screen.');
    }
    return {
      user: developmentProfile,
      accessToken: 'development-local-access-token',
      refreshToken: 'development-local-refresh-token',
    };
  }

  const isEmail = mobile.includes('@');
  const digits = mobileDigits(mobile);
  const email = isEmail ? mobile.trim() : `citizen_${digits}@pothole.gov.in`;

  return apiRequest<CitizenAuthResult>('/auth/login', {
    method: 'POST',
    body: JSON.stringify({
      email,
      identifier: isEmail ? mobile.trim() : digits,
      password,
    }),
  });
}

export async function registerCitizen(input: CitizenRegistration): Promise<CitizenAuthResult> {
  if (!apiUrl) {
    throw new Error('Connect the app to the backend server before creating an account.');
  }
  return apiRequest<CitizenAuthResult>('/auth/register', {
    method: 'POST',
    body: JSON.stringify({ ...input, phone: mobileDigits(input.phone) }),
  });
}

export async function refreshCitizenSession(refreshToken: string): Promise<CitizenAuthResult | null> {
  if (!apiUrl || !refreshToken || refreshToken.startsWith('development-')) return null;
  const tokens = await apiRequest<{ accessToken: string; refreshToken: string }>('/auth/refresh', {
    method: 'POST',
    body: JSON.stringify({ refreshToken }),
  });
  const profile = await apiRequest<{ user: CitizenProfile }>('/auth/me', {
    method: 'GET',
    headers: { Authorization: `Bearer ${tokens.accessToken}` },
  });
  return { user: profile.user, ...tokens };
}

export async function updateCitizenProfile(
  accessToken: string | undefined,
  input: Partial<Omit<CitizenProfile, 'id'>>
): Promise<CitizenProfile> {
  if (!apiUrl) return { ...developmentProfile, ...input };
  const body = await apiRequest<{ user: CitizenProfile }>('/auth/me', {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${accessToken}` },
    body: JSON.stringify(input),
  });
  return body.user;
}

export async function changeCitizenPassword(
  accessToken: string | undefined,
  currentPassword: string,
  newPassword: string
) {
  if (!apiUrl) throw new Error('Password changes require the backend server.');
  return apiRequest<{ message: string }>('/auth/change-password', {
    method: 'POST',
    headers: { Authorization: `Bearer ${accessToken}` },
    body: JSON.stringify({ current_password: currentPassword, new_password: newPassword }),
  });
}

export async function endCitizenSession(accessToken?: string) {
  if (!apiUrl || !accessToken) return;
  await apiRequest('/auth/logout', {
    method: 'POST',
    headers: { Authorization: `Bearer ${accessToken}` },
  });
}
