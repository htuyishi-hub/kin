import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { Platform } from 'react-native';
import { supabase } from '@/lib/supabase';
import { getCurrentLanguage } from '@workspace/i18n';
import type { Session, User } from '@supabase/supabase-js';

// Complete any pending auth session if on web or resumed
if (Platform.OS === 'web') {
  try {
    WebBrowser.maybeCompleteAuthSession();
  } catch {
    // ignore
  }
}

export interface AuthResult {
  success: boolean;
  user?: User | null;
  session?: Session | null;
  error?: string;
  isNotFound?: boolean;
}

export interface SendOtpResult {
  success: boolean;
  message?: string;
  error?: string;
  isNotFound?: boolean;
}

/**
 * Validates that an email is in standard format (e.g. user@gmail.com).
 */
export function isValidEmail(email: string): boolean {
  if (!email || typeof email !== 'string') return false;
  const normalized = email.trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized);
}

/**
 * Normalizes international phone numbers to E.164.
 * Explicit country codes are accepted for every supported country; legacy
 * Rwandan local mobile numbers remain accepted for existing members.
 */
export function formatInternationalPhone(phone: string): { formatted: string; isValid: boolean } {
  if (!phone || typeof phone !== 'string') return { formatted: '', isValid: false };
  let cleaned = phone.trim().replace(/[\s().-]/g, '');
  if (cleaned.startsWith('00')) cleaned = '+' + cleaned.slice(2);

  if (/^07[2389]\d{7}$/.test(cleaned)) {
    cleaned = '+250' + cleaned.slice(1);
  } else if (/^[1-9]\d{7,14}$/.test(cleaned)) {
    cleaned = '+' + cleaned;
  }

  const isValid = /^\+[1-9]\d{7,14}$/.test(cleaned);
  return { formatted: isValid ? cleaned : '', isValid };
}

// Backwards-compatible export name; normalization is now international.
export const formatRwandanPhone = formatInternationalPhone;

/**
 * Initiates Google OAuth Sign-In with Expo deep-linking redirect (kin://callback).
 */
export async function signInWithGoogle(): Promise<AuthResult> {
  try {
    // The installed PWA must return to its own deployed origin.
    // Linking.createURL() can produce an Expo/deep-link URL on web, which
    // sends browser OAuth back to the wrong application or Supabase Site URL.
    // Keep the native deep-link unchanged for Android/iOS.
    const redirectUrl =
      Platform.OS === 'web' && typeof window !== 'undefined'
        ? new URL('/callback', window.location.origin).toString()
        : Linking.createURL('callback');

    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: redirectUrl,
        skipBrowserRedirect: Platform.OS !== 'web',
      },
    });

    if (error) {
      return {
        success: false,
        error: error.message || 'Ntibyashobotse gutangiza Google Sign-In.',
      };
    }

    if (!data?.url) {
      return {
        success: false,
        error: 'Nta murongo wa Google wagarutse.',
      };
    }

    // On Web, the browser redirects automatically
    if (Platform.OS === 'web') {
      window.location.href = data.url;
      return { success: true };
    }

    // On Native (Android / iOS), launch in-app browser session
    const res = await WebBrowser.openAuthSessionAsync(data.url, redirectUrl);

    if (res.type === 'success' && res.url) {
      const url = res.url;
      const hashIndex = url.indexOf('#');
      const queryIndex = url.indexOf('?');

      let paramsString = '';
      if (hashIndex !== -1) {
        paramsString = url.substring(hashIndex + 1);
      } else if (queryIndex !== -1) {
        paramsString = url.substring(queryIndex + 1);
      }

      const params = new URLSearchParams(paramsString);
      const accessToken = params.get('access_token');
      const refreshToken = params.get('refresh_token');

      if (accessToken && refreshToken) {
        const { data: sessionData, error: sessionErr } = await supabase.auth.setSession({
          access_token: accessToken,
          refresh_token: refreshToken,
        });

        if (sessionErr) {
          return { success: false, error: sessionErr.message };
        }

        return {
          success: true,
          user: sessionData.user,
          session: sessionData.session,
        };
      }

      // Check PKCE authorization code exchange
      const code = params.get('code');
      if (code) {
        const { data: sessionData, error: sessionErr } =
          await supabase.auth.exchangeCodeForSession(code);

        if (sessionErr) {
          return { success: false, error: sessionErr.message };
        }

        return {
          success: true,
          user: sessionData.user,
          session: sessionData.session,
        };
      }

      const errorDescription = params.get('error_description') || params.get('error');
      if (errorDescription) {
        return { success: false, error: errorDescription };
      }
    } else if (res.type === 'cancel' || res.type === 'dismiss') {
      return {
        success: false,
        error: 'Canceled',
      };
    }

    return {
      success: false,
      error: 'No account information returned. Please try again.',
    };
  } catch (err: any) {
    return {
      success: false,
      error: err?.message || 'Failed to sign in with Google.',
    };
  }
}

/**
 * Sign up a new user with Email and Password.
 * Since auto-confirm is enabled, session and user are returned immediately.
 */
export async function signUpWithPassword(
  email: string,
  password: string,
  _role?: string
): Promise<AuthResult> {
  const normalized = email.trim().toLowerCase();

  if (!isValidEmail(normalized)) {
    return {
      success: false,
      error: 'Invalid email format',
    };
  }

  if (!password || password.length < 6) {
    return {
      success: false,
      error: 'Password must be at least 6 characters',
    };
  }

  try {
    const lang = getCurrentLanguage();
    const { data, error } = await supabase.auth.signUp({
      email: normalized,
      password,
      options: {
        data: {
          lang,
        },
      },
    });

    if (error) {
      return {
        success: false,
        error: error.message,
      };
    }

    if (data.user) {
      try {
        await supabase.from('profiles').upsert(
          {
            id: data.user.id,
            language: lang,
          },
          { onConflict: 'id' }
        );
      } catch {
        // non-fatal
      }
    }

    return {
      success: true,
      user: data.user,
      session: data.session,
    };
  } catch (err: any) {
    return {
      success: false,
      error: err?.message || 'Failed to sign up.',
    };
  }
}

/**
 * Sign in an existing user with Email and Password.
 */
export async function signInWithPassword(
  email: string,
  password: string
): Promise<AuthResult> {
  const normalized = email.trim().toLowerCase();

  if (!isValidEmail(normalized)) {
    return {
      success: false,
      error: 'Invalid email format',
    };
  }

  if (!password) {
    return {
      success: false,
      error: 'Enter your password',
    };
  }

  try {
    const { data, error } = await supabase.auth.signInWithPassword({
      email: normalized,
      password,
    });

    if (error) {
      const msg = error.message?.toLowerCase() || '';
      const isInvalid =
        msg.includes('invalid login credentials') ||
        msg.includes('invalid_grant') ||
        error.status === 400;

      return {
        success: false,
        error: isInvalid ? 'Invalid login credentials' : error.message,
      };
    }

    return {
      success: true,
      user: data.user,
      session: data.session,
    };
  } catch (err: any) {
    return {
      success: false,
      error: err?.message || 'Failed to sign in.',
    };
  }
}

/**
 * Task 2.1: Send 6-digit OTP for new Account Creation (shouldCreateUser: true).
 */
export async function sendOtpForSignUp(email: string): Promise<SendOtpResult> {
  const normalized = email.trim().toLowerCase();

  if (!isValidEmail(normalized)) {
    return {
      success: false,
      error: 'Invalid email format',
    };
  }

  try {
    const { error } = await supabase.auth.signInWithOtp({
      email: normalized,
      options: {
        shouldCreateUser: true,
        data: {
          lang: getCurrentLanguage(),
        },
      },
    });

    if (error) {
      if (error.message?.toLowerCase().includes('rate limit')) {
        return {
          success: false,
          error: 'Too many attempts. Please wait.',
        };
      }
      return {
        success: false,
        error: error.message || 'Failed to send code. Please try again.',
      };
    }

    return {
      success: true,
      message: `6-digit code sent to ${normalized}`,
    };
  } catch (err: any) {
    return {
      success: false,
      error: err?.message || 'Network error.',
    };
  }
}

/**
 * Task 2.2: Send 6-digit OTP for existing User Sign In (shouldCreateUser: false).
 * If email does not exist, returns clear error instead of creating an account.
 */
export async function sendOtpForSignIn(email: string): Promise<SendOtpResult> {
  const normalized = email.trim().toLowerCase();

  if (!isValidEmail(normalized)) {
    return {
      success: false,
      error: 'Invalid email format',
    };
  }

  try {
    const { error } = await supabase.auth.signInWithOtp({
      email: normalized,
      options: {
        shouldCreateUser: false,
        data: {
          lang: getCurrentLanguage(),
        },
      },
    });

    if (error) {
      const msg = error.message?.toLowerCase() || '';
      // Supabase returns 422 with otp_disabled or "Signups not allowed for otp" or "User not found"
      if (
        error.status === 422 ||
        (error as any).code === 'otp_disabled' ||
        msg.includes('signups not allowed') ||
        msg.includes('user not found')
      ) {
        return {
          success: false,
          isNotFound: true,
          error: 'Account not found. Please create an account.',
        };
      }

      if (msg.includes('rate limit')) {
        return {
          success: false,
          error: 'Too many attempts. Please wait.',
        };
      }

      return {
        success: false,
        error: error.message || 'Failed to send login code.',
      };
    }

    return {
      success: true,
      message: `Login code sent to ${normalized}`,
    };
  } catch (err: any) {
    return {
      success: false,
      error: err?.message || 'Network error.',
    };
  }
}

/**
 * Task 4: Send recovery OTP code for account recovery flow.
 */
export async function sendOtpForRecovery(email: string): Promise<SendOtpResult> {
  const normalized = email.trim().toLowerCase();

  if (!isValidEmail(normalized)) {
    return {
      success: false,
      error: 'Invalid email format',
    };
  }

  try {
    // First try password reset flow which delivers recovery token
    const { error: resetErr } = await supabase.auth.resetPasswordForEmail(normalized);

    if (resetErr) {
      // If password reset not enabled or fails, fall back to non-signup OTP
      const { error: otpErr } = await supabase.auth.signInWithOtp({
        email: normalized,
        options: {
          shouldCreateUser: false,
          data: {
            lang: getCurrentLanguage(),
          },
        },
      });

      if (otpErr) {
        const msg = otpErr.message?.toLowerCase() || '';
        if (
          otpErr.status === 422 ||
          msg.includes('signups not allowed') ||
          msg.includes('user not found')
        ) {
          return {
            success: false,
            isNotFound: true,
            error: 'No account associated with this email address.',
          };
        }
        return {
          success: false,
          error: otpErr.message || 'Failed to send recovery code.',
        };
      }
    }

    return {
      success: true,
      message: `Recovery code sent to ${normalized}`,
    };
  } catch (err: any) {
    return {
      success: false,
      error: err?.message || 'Network error.',
    };
  }
}

/**
 * Task 3: Dedicated 6-Digit OTP Verification.
 * Supports 'email', 'signup', and 'recovery'.
 */
export async function verifyEmailOtp(
  email: string,
  token: string,
  type: 'email' | 'signup' | 'recovery' = 'email'
): Promise<AuthResult> {
  const normalized = email.trim().toLowerCase();
  const cleanToken = token.trim();

  if (!isValidEmail(normalized)) {
    return { success: false, error: 'Enter a valid email address.' };
  }
  if (!cleanToken || cleanToken.length !== 6) {
    return {
      success: false,
      error: 'Enter complete 6-digit code',
    };
  }

  try {
    // Attempt verification with the primary type
    let { data, error } = await supabase.auth.verifyOtp({
      email: normalized,
      token: cleanToken,
      type,
    });

    // If type was 'email' and failed, try 'signup' in case signUp() created the code
    if (error && type === 'email') {
      const fallback = await supabase.auth.verifyOtp({
        email: normalized,
        token: cleanToken,
        type: 'signup',
      });
      if (!fallback.error) {
        data = fallback.data;
        error = null;
      }
    }

    if (error) {
      const msg = error.message?.toLowerCase() || '';
      if (msg.includes('expired') || msg.includes('invalid') || msg.includes('wrong')) {
        return {
          success: false,
          error: 'Code is invalid or has expired',
        };
      }
      if (msg.includes('rate limit')) {
        return {
          success: false,
          error: 'Too many attempts. Please wait.',
        };
      }
      return {
        success: false,
        error: error.message || 'Failed to verify code.',
      };
    }

    if (data.user) {
      try {
        const lang = getCurrentLanguage();
        await supabase.auth.updateUser({ data: { lang } });
        await supabase.from('profiles').update({ language: lang }).eq('id', data.user.id);
      } catch {
        // non-fatal
      }
    }

    return {
      success: true,
      user: data.user,
      session: data.session,
    };
  } catch (err: any) {
    return {
      success: false,
      error: err?.message || 'Failed to verify code. Please try again.',
    };
  }
}

/**
 * Legacy aliases for backwards compatibility with existing screens.
 */
export const sendEmailOtp = sendOtpForSignUp;
export const sendStudentEmailOtp = sendOtpForSignUp;
export const verifyStudentEmailOtp = verifyEmailOtp;

/**
 * Send SMS OTP to an international mobile number.
 */
export async function sendPhoneOtp(phone: string): Promise<SendOtpResult> {
  const { formatted, isValid } = formatInternationalPhone(phone);

  if (!isValid) {
    return {
      success: false,
      error: 'Enter a valid international phone number, including its country code (for example, +250 78 123 4567).',
    };
  }

  try {
    const { error } = await supabase.auth.signInWithOtp({
      phone: formatted,
      options: {
        shouldCreateUser: true,
        data: {
          lang: getCurrentLanguage(),
        },
      },
    });

    if (error) {
      return {
        success: false,
        error: error.message || 'Failed to send SMS code.',
      };
    }

    return {
      success: true,
      message: `Code sent to ${formatted}`,
    };
  } catch (err: any) {
    return {
      success: false,
      error: err?.message || 'Network error.',
    };
  }
}

/**
 * Verify SMS OTP.
 */
export async function verifyPhoneOtp(phone: string, token: string): Promise<AuthResult> {
  const { formatted, isValid } = formatInternationalPhone(phone);
  const cleanToken = token.trim();

  if (!cleanToken || cleanToken.length !== 6) {
    return {
      success: false,
      error: 'Please enter the full 6-digit code.',
    };
  }

  try {
    const { data, error } = await supabase.auth.verifyOtp({
      phone: formatted,
      token: cleanToken,
      type: 'sms',
    });

    if (error) {
      return {
        success: false,
        error: error.message || 'Code is invalid or has expired.',
      };
    }

    return {
      success: true,
      user: data.user,
      session: data.session,
    };
  } catch (err: any) {
    return {
      success: false,
      error: err?.message || 'Failed to verify code. Please try again.',
    };
  }
}

/**
 * Signs out current user and clears session from SecureStore.
 */
export async function signOut(): Promise<{ error?: string }> {
  try {
    const { error } = await supabase.auth.signOut();
    if (error) return { error: error.message };
    return {};
  } catch (err: any) {
    return { error: err?.message };
  }
}

export interface ProfileRoutingResult {
  onboardingComplete: boolean;
  hasName: boolean;
  hasPersonal: boolean;
  hasOccupation: boolean;
  isUrStudent: boolean;
  isVerified: boolean;
  accountStatus: string;
  nextRoute: string;
}

/**
 * Resume onboarding without legacy vouch, institution, or waitlist gates.
 * Education and occupation are optional; two photos and an intent are required.
 */
export async function fetchProfileRouting(userId: string): Promise<ProfileRoutingResult> {
  const { data, error } = await supabase
    .from('profiles')
    .select('id, full_name, date_of_birth, gender, faculty, primary_intent, onboarding_complete, selfie_status, account_status')
    .eq('id', userId)
    .maybeSingle();

  // A genuinely missing profile is a normal first-time onboarding state.
  // A query error is not: surface it so the caller can show a retryable error
  // instead of misrouting a returning member into onboarding.
  if (error) {
    throw new Error(`Could not load your KINN profile: ${error.message}`);
  }

  if (!data) {
    return {
      onboardingComplete: false,
      hasName: false,
      hasPersonal: false,
      hasOccupation: false,
      isUrStudent: false,
      isVerified: false,
      accountStatus: 'active',
      nextRoute: '/(onboarding)/personal',
    };
  }

  const hasPersonal = Boolean(
    data.full_name?.trim() && data.date_of_birth && data.gender?.trim()
  );
  const hasIntent = Boolean(data.primary_intent?.trim());

  const { count: photoCount, error: photosError } = await supabase
    .from('profile_photos')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', userId);

  if (photosError) {
    throw new Error(`Could not verify your KINN profile photos: ${photosError.message}`);
  }

  const savedPhotoCount = photoCount ?? 0;
  const onboardingComplete = Boolean(
    data.onboarding_complete && hasPersonal && hasIntent && savedPhotoCount >= 2
  );
  const accountStatus = data.account_status || 'active';
  const isVerified = data.selfie_status === 'verified';

  let nextRoute = '/(tabs)';
  if (accountStatus === 'banned' || accountStatus === 'suspended') {
    nextRoute = '/(onboarding)/appeal';
  } else if (!hasPersonal) {
    nextRoute = '/(onboarding)/personal';
  } else if (!hasIntent || savedPhotoCount < 2 || !data.onboarding_complete) {
    nextRoute = '/(onboarding)/occupation';
  }

  return {
    onboardingComplete,
    hasName: Boolean(data.full_name?.trim()),
    hasPersonal,
    hasOccupation: Boolean(data.faculty),
    isUrStudent: false,
    isVerified,
    accountStatus,
    nextRoute,
  };
}
