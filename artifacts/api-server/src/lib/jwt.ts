import jwt from "jsonwebtoken";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const SESSION_SECRET = process.env["SESSION_SECRET"] ?? "kin-dev-secret-please-change";
const SUPABASE_JWT_SECRET =
  process.env["SUPABASE_JWT_SECRET"] ??
  "1FPSMZJruq4dTuQvqwMamp/UwMC9G8k89C/EuxEkzJndV/0nZrKBR3yWd9vOMg4wFW6MYW3p7DPEINAStv0/cg==";

const DEFAULT_ANON_KEY =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImFxeGpseHhpZ3dsZmdwZWl0eWh6Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODE5MTEzNjYsImV4cCI6MjA5NzQ4NzM2Nn0.svKanL9cQ2R8cGQ1Zoajf-jdrAWY1owh5J6bdT1BH10";

let authClient: SupabaseClient | null = null;

function getSupabaseAuthClient(): SupabaseClient {
  if (!authClient) {
    const url = process.env["SUPABASE_URL"] || "https://aqxjlxxigwlfgpeityhz.supabase.co";
    const key =
      process.env["SUPABASE_SERVICE_ROLE_KEY"] ||
      process.env["SUPABASE_ANON_KEY"] ||
      DEFAULT_ANON_KEY;
    authClient = createClient(url, key, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });
  }
  return authClient;
}

export function signToken(payload: { userId: string }): string {
  return jwt.sign(payload, SESSION_SECRET, { expiresIn: "30d" });
}

export interface VerifiedUser {
  userId: string;
  email?: string | null;
  phone?: string | null;
  fullName?: string | null;
}

function extractUserFromDecoded(decoded: any): VerifiedUser | null {
  const userId = decoded?.sub || decoded?.userId;
  if (!userId) return null;
  const email = decoded?.email || null;
  const phone = decoded?.phone || null;
  const fullName =
    decoded?.user_metadata?.full_name ||
    decoded?.user_metadata?.name ||
    null;
  return { userId, email, phone, fullName };
}

function isSupabaseUserClaims(decoded: any): boolean {
  const supabaseUrl = (process.env["SUPABASE_URL"] || "https://aqxjlxxigwlfgpeityhz.supabase.co").replace(/\/+$/, "");
  const expectedIssuer = `${supabaseUrl}/auth/v1`;
  const audience = Array.isArray(decoded?.aud) ? decoded.aud : [decoded?.aud];

  return (
    decoded?.iss === expectedIssuer &&
    audience.includes("authenticated") &&
    decoded?.role === "authenticated" &&
    typeof decoded?.exp === "number" &&
    decoded.exp > Math.floor(Date.now() / 1000)
  );
}

export function verifyToken(token: string): VerifiedUser {
  // 1. Verify with the legacy Supabase JWT secret while legacy HS256 tokens remain in use.
  try {
    const decoded = jwt.verify(token, SUPABASE_JWT_SECRET) as any;
    const user = extractUserFromDecoded(decoded);
    if (user) return user;
  } catch {
    // Continue to the base64-decoded legacy secret and local session secret.
  }

  // 1b. Some deployments store the legacy secret in base64 form.
  try {
    const decoded = jwt.verify(token, Buffer.from(SUPABASE_JWT_SECRET, "base64")) as any;
    const user = extractUserFromDecoded(decoded);
    if (user) return user;
  } catch {
    // Continue to local session verification.
  }

  // 2. Verify KINN-issued session tokens.
  try {
    const decoded = jwt.verify(token, SESSION_SECRET) as any;
    const user = extractUserFromDecoded(decoded);
    if (user) return user;
  } catch {
    // Continue to Supabase's signing-key-aware verification.
  }

  throw new Error("Invalid or unverified token");
}

export async function verifyTokenAsync(token: string): Promise<VerifiedUser> {
  // Preserve fast verification for existing legacy Supabase and KINN session tokens.
  try {
    return verifyToken(token);
  } catch {
    // Supabase's asymmetric signing keys cannot be verified with the retired JWT secret.
  }

  // getClaims verifies the JWT against Supabase's JWKS endpoint when asymmetric
  // signing keys are enabled, and uses the Auth service for symmetric keys.
  try {
    const client = getSupabaseAuthClient();
    const { data, error } = await client.auth.getClaims(token);
    const claims = data?.claims as Record<string, unknown> | undefined;
    if (!error && claims && isSupabaseUserClaims(claims)) {
      const user = extractUserFromDecoded(claims);
      if (user) return user;
    }
  } catch {
    // Fall through to the online user lookup for compatibility with older SDK responses.
  }

  // Final compatibility fallback: ask Supabase Auth to resolve the current user.
  try {
    const client = getSupabaseAuthClient();
    const { data, error } = await client.auth.getUser(token);
    if (!error && data?.user?.id) {
      const u = data.user;
      return {
        userId: u.id,
        email: u.email || null,
        phone: u.phone || null,
        fullName:
          u.user_metadata?.full_name ||
          u.user_metadata?.name ||
          null,
      };
    }
  } catch {
    // Reject invalid tokens; never trust unverified JWT payloads.
  }

  throw new Error("Invalid or unverified token");
}
