import jwt from "jsonwebtoken";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

function getSessionSecret(): string {
  const secret = process.env["SESSION_SECRET"];
  if (!secret || secret.length < 32) {
    throw new Error("SESSION_SECRET must be configured with at least 32 characters");
  }
  return secret;
}

const DEFAULT_ANON_KEY =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImFxeGpseHhpZ3dsZmdwZWl0eWh6Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODE5MTEzNjYsImV4cCI6MjA5NzQ4NzM2Nn0.svKanL9cQ2R8cGQ1Zoajf-jdrAWY1owh5J6bdT1BH10";

let authClient: SupabaseClient | null = null;

function getSupabaseAuthClient(): SupabaseClient {
  if (!authClient) {
    const url = process.env["SUPABASE_URL"] || "https://aqxjlxxigwlfgpeityhz.supabase.co";
    const key =
      process.env["SUPABASE_SERVICE_ROLE_KEY"] ||
      process.env["SUPABASE_ANON_KEY"] ||
      process.env["EXPO_PUBLIC_SUPABASE_ANON_KEY"] ||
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
  return jwt.sign(payload, getSessionSecret(), { expiresIn: "30d" });
}

export interface VerifiedUser {
  userId: string;
  email?: string | null;
  phone?: string | null;
  fullName?: string | null;
}

function extractUserFromDecoded(decoded: any): VerifiedUser | null {
  const userId = decoded?.sub || decoded?.userId;
  if (!userId || typeof userId !== "string") return null;
  const email = decoded?.email || null;
  const phone = decoded?.phone || null;
  const fullName =
    decoded?.user_metadata?.full_name ||
    decoded?.user_metadata?.name ||
    null;
  return { userId, email, phone, fullName };
}

export function verifyToken(token: string): VerifiedUser {
  const decoded = jwt.verify(token, getSessionSecret(), {
    algorithms: ["HS256"],
  }) as any;
  const user = extractUserFromDecoded(decoded);
  if (!user) throw new Error("Invalid session token");
  return user;
}

export async function verifyTokenAsync(token: string): Promise<VerifiedUser> {
  // First accept only KINN's own session tokens signed with the server-only secret.
  try {
    return verifyToken(token);
  } catch {
    // Supabase access tokens are verified online below; no hard-coded JWT secret fallback.
  }

  try {
    const { data, error } = await getSupabaseAuthClient().auth.getUser(token);
    if (!error && data?.user?.id) {
      const user = data.user;
      return {
        userId: user.id,
        email: user.email || null,
        phone: user.phone || null,
        fullName:
          user.user_metadata?.full_name ||
          user.user_metadata?.name ||
          null,
      };
    }
  } catch {
    // Fail closed when Supabase cannot verify the supplied token.
  }

  throw new Error("Invalid or unverified token");
}
