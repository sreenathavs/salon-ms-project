import { type NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/middleware";

export async function middleware(request: NextRequest) {
  const response = await updateSession(request);

  // Capture a referral code from ?ref=CODE so it survives login + the booking
  // flow; the confirm action reads it to attribute + reward the referral.
  const ref = request.nextUrl.searchParams.get("ref");
  if (ref) {
    response.cookies.set("salonms_ref", ref.trim().toUpperCase().slice(0, 16), {
      maxAge: 60 * 60 * 24 * 30, // 30 days
      httpOnly: true,
      sameSite: "lax",
      path: "/",
    });
  }

  return response;
}

export const config = {
  // Run on all paths except static assets and image files.
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)"],
};
