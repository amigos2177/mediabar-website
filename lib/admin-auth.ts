import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";

const ADMIN_SESSION_COOKIE = "mbp_admin_session";
const SESSION_PAYLOAD = "mediabar-admin-v1";

function getAdminSecret(): string {
  return (process.env.MEDIABAR_ADMIN_PASSWORD || "").trim();
}

function computeToken(secret: string): string {
  return createHmac("sha256", secret).update(SESSION_PAYLOAD).digest("hex");
}

function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

export function isAdminPasswordConfigured(): boolean {
  return getAdminSecret().length > 0;
}

export function verifyAdminPasscode(provided: string): boolean {
  const expected = getAdminSecret();
  if (!expected) return false;
  const candidate = (provided || "").trim();
  if (!candidate) return false;
  return safeEqual(candidate, expected);
}

export async function hasValidAdminSession(): Promise<boolean> {
  const secret = getAdminSecret();
  if (!secret) return false;
  const cookieStore = await cookies();
  const token = cookieStore.get(ADMIN_SESSION_COOKIE)?.value;
  if (!token) return false;
  return safeEqual(token, computeToken(secret));
}

export async function createAdminSessionCookie(): Promise<void> {
  const secret = getAdminSecret();
  if (!secret) {
    throw new Error("MEDIABAR_ADMIN_PASSWORD is not configured.");
  }
  const cookieStore = await cookies();
  cookieStore.set(ADMIN_SESSION_COOKIE, computeToken(secret), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/admin",
    maxAge: 60 * 60 * 24 * 7, // 7 days
  });
}

export async function clearAdminSessionCookie(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.delete({
    name: ADMIN_SESSION_COOKIE,
    path: "/admin",
  });
}

export async function requireAdminSession(): Promise<void> {
  const valid = await hasValidAdminSession();
  if (!valid) {
    throw new Error("Unauthorized: please unlock the Media Bar Admin Console.");
  }
}
