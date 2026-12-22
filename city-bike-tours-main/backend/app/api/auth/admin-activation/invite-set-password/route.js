import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import bcrypt from "bcryptjs";
import { db } from "@/db/client";
import { users } from "@/db/schema";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { verifyInviteToken } from "@/lib/admin-activation";

export const dynamic = "force-dynamic";

export async function POST(request) {
  try {
    if (!rateLimit(`admin-invite-set-password:${clientIp(request)}`, 30, 60 * 60 * 1000)) {
      return NextResponse.json({ error: "Too many attempts. Please try again later." }, { status: 429 });
    }
    const body = await request.json().catch(() => null);
    const token = String(body?.token || "");
    const email = String(body?.email || "").trim().toLowerCase();
    const password = String(body?.password || "");
    const confirm = String(body?.confirm || "");

    if (!token || !email) return NextResponse.json({ error: "Invalid invite link." }, { status: 400 });
    if (password !== confirm) return NextResponse.json({ error: "Passwords do not match." }, { status: 400 });
    if (password.length < 12) return NextResponse.json({ error: "Use at least 12 characters." }, { status: 400 });

    const [user] = await db.select().from(users).where(eq(users.email, email));
    if (!user) return NextResponse.json({ error: "Invalid invite link." }, { status: 400 });
    if (!user.inviteTokenHash || !user.inviteTokenExpiresAt) return NextResponse.json({ error: "This invite is no longer valid." }, { status: 400 });
    if (user.status !== "active") return NextResponse.json({ error: "This account is not active." }, { status: 400 });
    if (new Date(user.inviteTokenExpiresAt) < new Date()) return NextResponse.json({ error: "This invite link has expired." }, { status: 400 });
    if (!(await verifyInviteToken(token, user.inviteTokenHash))) return NextResponse.json({ error: "Invalid invite link." }, { status: 400 });

    const passwordHash = await bcrypt.hash(password, 10);
    await db.update(users)
      .set({
        passwordHash,
        passwordChangedAt: new Date(),
        activationRequired: false,
        inviteTokenHash: null,
        inviteTokenExpiresAt: null,
        activationAttempts: 0,
      })
      .where(eq(users.id, user.id));

    return NextResponse.json({ ok: true, email: user.email });
  } catch (error) {
    console.error("admin-activation/invite-set-password failed:", error);
    return NextResponse.json({ error: "Unable to set password right now. Please try again." }, { status: 500 });
  }
}
