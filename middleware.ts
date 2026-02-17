import { NextResponse } from "next/server";
import type { NextRequest, NextFetchEvent } from "next/server";

export default async function middleware(req: NextRequest) {
  // In dev mode, skip Clerk middleware entirely
  if (process.env.LISAN_DEV_MODE === "1") {
    return NextResponse.next();
  }

  const { clerkMiddleware } = await import("@clerk/nextjs/server");
  const handler = clerkMiddleware(async () => {});
  // eslint-disable-next-line @typescript-eslint/no-unsafe-argument
  return handler(req, {} as unknown as NextFetchEvent);
}

export const config = {
  matcher: [
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    "/(api|trpc)(.*)",
  ],
};
