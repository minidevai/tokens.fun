import { NextRequest, NextResponse } from "next/server";
import {
  BUILDER_LAUNCH_MS,
  BUILDER_PREVIEW_COOKIE,
  BUILDER_PREVIEW_COOKIE_VALUE,
  isBuilderLaunched,
  isCorrectPreviewPassword,
} from "@/lib/builder-launch";

export const dynamic = "force-dynamic";

/**
 * POST /api/builder-preview — unlock the Builder agent page before launch.
 *
 * The password is verified SERVER-SIDE (never trust the client); success sets
 * an httpOnly cookie that expires at the launch instant — after which the gate
 * is open for everyone and the cookie is irrelevant anyway.
 */
export async function POST(request: NextRequest) {
  if (isBuilderLaunched()) {
    // Post-launch the gate no longer exists; nothing to unlock.
    return NextResponse.json({ ok: true, launched: true });
  }

  let password = "";
  try {
    const body = (await request.json()) as { password?: unknown };
    password = typeof body.password === "string" ? body.password : "";
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid request" }, { status: 400 });
  }

  if (!isCorrectPreviewPassword(password)) {
    console.warn(`[builder-preview] wrong password attempt (ip=${request.headers.get("x-forwarded-for") ?? "unknown"})`);
    return NextResponse.json({ ok: false, error: "Wrong password" }, { status: 401 });
  }

  const res = NextResponse.json({ ok: true });
  res.cookies.set(BUILDER_PREVIEW_COOKIE, BUILDER_PREVIEW_COOKIE_VALUE, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: new Date(BUILDER_LAUNCH_MS),
  });
  return res;
}
