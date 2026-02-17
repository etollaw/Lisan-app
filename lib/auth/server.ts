// lib/auth/server.ts
// Server-side auth shim.
// When LISAN_DEV_MODE=1, returns a fixed dev user instead of calling Clerk.
// This lets us run the full learning flow without login.

const DEV_USER_ID = "dev_user_lisan";
const isDevMode = () => process.env.LISAN_DEV_MODE === "1";

export async function getUserId(): Promise<string | null> {
  if (isDevMode()) return DEV_USER_ID;

  // Dynamic import to avoid build errors if Clerk keys are missing
  const { auth } = await import("@clerk/nextjs/server");
  const { userId } = await auth();
  return userId ?? null;
}

export async function requireUserId(): Promise<string> {
  const userId = await getUserId();
  if (!userId) throw new Error("Unauthorized.");
  return userId;
}

export function getDevUserMeta() {
  return {
    firstName: "Lisan Dev",
    imageUrl: "/mascot.svg",
  };
}

export async function getCurrentUser() {
  if (isDevMode()) {
    return {
      id: DEV_USER_ID,
      firstName: "Lisan Dev",
      imageUrl: "/mascot.svg",
      emailAddresses: [{ emailAddress: "dev@lisan.local" }],
    };
  }

  const { currentUser } = await import("@clerk/nextjs/server");
  const user = await currentUser();
  return user ?? null;
}
