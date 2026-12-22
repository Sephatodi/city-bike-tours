import { NextResponse } from "next/server";
import { desc, eq, sql } from "drizzle-orm";
import bcrypt from "bcryptjs";
import { randomBytes } from "node:crypto";
import { db } from "@/db/client";
import { bookings, users } from "@/db/schema";
import { requirePermission } from "@/lib/rbac";
import { logAudit } from "@/lib/audit";
import { userCreateSchema } from "@/lib/validators";
import { normalizePhone } from "@/lib/phone";
import { newId } from "@/lib/id";
import { sendEmail } from "@/lib/email";
import { getSettings } from "@/lib/settings";
import {
  activationExpiry,
  generateActivationCode,
  hashActivationCode,
  generateInviteToken,
  hashInviteToken,
  inviteTokenExpiry,
} from "@/lib/admin-activation";

export const dynamic = "force-dynamic";

export async function GET() {
  const guard = await requirePermission("users:read");
  if (guard.error) return guard.error;

  const rows = await db
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      phone: users.phone,
      role: users.role,
      status: users.status,
      team: users.team,
      mfaEnabled: users.mfaEnabled,
      provider: users.provider,
      createdAt: users.createdAt,
      activationRequired: users.activationRequired,
      linkedGoogleEmail: users.linkedGoogleEmail,
      bookingCount: sql`(SELECT COUNT(*)::int FROM ${bookings} WHERE ${bookings.userId} = ${users.id})`,
    })
    .from(users)
    .orderBy(desc(users.createdAt));

  return NextResponse.json({ users: rows });
}

export async function POST(request) {
  const guard = await requirePermission("users:write");
  if (guard.error) return guard.error;

  const parsed = userCreateSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message || "Invalid user." }, { status: 400 });

  const { name, email, phone, role, password, team, invite } = parsed.data;
  const [existing] = await db.select({ id: users.id }).from(users).where(eq(users.email, email));
  if (existing) return NextResponse.json({ error: "An account with this email already exists." }, { status: 409 });

  let normalizedPhone = null;
  if (phone) {
    normalizedPhone = normalizePhone(phone);
    if (!normalizedPhone) return NextResponse.json({ error: "Enter a valid phone number, including its country code if outside Botswana." }, { status: 400 });
  }

  const isStaff = ["viewer", "editor", "admin"].includes(role);
  let plain = null;
  let activationCode = null;
  let inviteToken = null;
  let activationFields = {};
  let inviteFields = {};
  let passwordHash;

  if (isStaff) {
    if (invite) {
      // Invite flow: email a one-time link the recipient uses to set their own password.
      inviteToken = generateInviteToken();
      inviteFields = {
        activationRequired: true,
        inviteTokenHash: await hashInviteToken(inviteToken),
        inviteTokenExpiresAt: inviteTokenExpiry(),
      };
    } else {
      // Staff accounts use first-login activation: creator shares 6-digit code, new admin sets password on first sign-in.
      activationCode = generateActivationCode();
      activationFields = {
        activationRequired: true,
        activationCodeHash: await hashActivationCode(activationCode),
        activationCodeExpiresAt: activationExpiry(),
        activationAttempts: 0,
      };
    }
    // Placeholder hash; replaced when admin sets their password after code verification or invite link.
    passwordHash = await bcrypt.hash(randomBytes(24).toString("base64url"), 10);
  } else {
    plain = password || randomBytes(9).toString("base64url");
    passwordHash = await bcrypt.hash(plain, 10);
  }

  const [created] = await db.insert(users).values({
    id: newId(),
    name,
    email,
    phone: normalizedPhone,
    passwordHash,
    provider: "credentials",
    role,
    team: team || null,
    ...activationFields,
    ...inviteFields,
  }).returning({ id: users.id, name: users.name, email: users.email, role: users.role, status: users.status, activationRequired: users.activationRequired, inviteTokenExpiresAt: users.inviteTokenExpiresAt });

  let inviteSent = false;
  if (invite && inviteToken) {
    const settings = await getSettings();
    const origin = settings.siteUrl?.trim() || new URL(request.url).origin;
    const link = `${origin}/admin/invite?token=${encodeURIComponent(inviteToken)}&email=${encodeURIComponent(email)}`;
    await sendEmail({
      to: email,
      subject: "Create your City Bike Tours admin password",
      html: `<p>Hello ${name},</p><p>An account has been created for you at City Bike Tours.</p><p><a href="${link}" style="background:#D4A017;color:#102A1C;padding:10px 16px;border-radius:4px;text-decoration:none;font-weight:bold">Set your password</a></p><p>This link expires in 14 days. Open it to create your password, then sign in to the dashboard.</p><p>If you didn't request this, you can ignore this email.</p>`,
      text: `Hello ${name},\nAn account has been created for you at City Bike Tours.\nSet your password: ${link}\nThis link expires in 14 days.\n`,
      template: "adminInvite",
      relatedType: "user",
      relatedId: created.id,
    });
    inviteSent = true;
  }

  await logAudit(guard.staff, "user.create", `Created ${role} account for ${name} (${email})${invite ? " with email invite" : activationCode ? " with activation code" : ""}`, { targetType: "user", targetId: created.id });
  return NextResponse.json({ user: created, tempPassword: plain, activationCode, inviteSent }, { status: 201 });
}
