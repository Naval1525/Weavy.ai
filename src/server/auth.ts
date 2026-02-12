import "server-only";

import { auth, currentUser } from "@clerk/nextjs/server";
import { prisma } from "@/lib/db";

export async function requireClerkUserId(): Promise<string> {
  const { userId } = await auth();
  if (!userId) {
    // Should be unreachable when middleware protects routes,
    // but keeping this makes server actions/route handlers robust.
    throw new Error("Unauthenticated.");
  }
  return userId;
}

/**
 * Ensures there is a corresponding DB user row for the current Clerk user.
 * This is the single place to "bridge" Clerk -> DB user identity.
 */
export async function requireDbUser() {
  const userId = await requireClerkUserId();

  const dbUser = await prisma.user.upsert({
    where: { clerkId: userId },
    update: {},
    create: { clerkId: userId },
  });

  return dbUser;
}

export async function getCurrentClerkUser() {
  return currentUser();
}

