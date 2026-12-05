// lib/session.ts
import { SessionOptions } from "iron-session";
import { SESSION_TTL } from "./constants";

export interface SessionData {
  isLoggedIn: boolean;
  loginAt?: string;
}

const sessionSecret =
  process.env.SESSION_SECRET ||
  (process.env.NODE_ENV === "production"
    ? ""
    : "default-dev-secret-please-change-in-production-!!");

export const sessionOptions: SessionOptions = {
  // Production wajib set SESSION_SECRET (>= 32 char); fallback hanya untuk dev lokal
  password: sessionSecret,
  cookieName: "pos_session",
  cookieOptions: {
    secure: process.env.NODE_ENV === "production",
    maxAge: SESSION_TTL,
    httpOnly: true,
    sameSite: "lax",
  },
};
