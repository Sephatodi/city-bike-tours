"use client";

import { useState } from "react";
import { signIn } from "next-auth/react";
import { useRouter } from "next/navigation";

export default function InviteForm({ initialToken, initialEmail }) {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const token = initialToken || "";
  const email = initialEmail || "";

  if (!token || !email) {
    setError("Invalid invite link. Please ask your admin to send a new invitation.");
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");
    if (password !== confirm) { setError("Passwords do not match."); return; }
    if (password.length < 12) { setError("Use at least 12 characters."); return; }
    setBusy(true);
    try {
      const response = await fetch("/api/auth/admin-activation/invite-set-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ token, email, password, confirm }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "Could not set your password.");
      setDone(true);
      const result = await signIn("credentials", { email, password, redirect: false, callbackUrl: "/admin" });
      if (!result?.ok || result.error) throw new Error("Password saved, but sign-in failed. Please sign in with your new password.");
      router.replace("/admin");
      router.refresh();
    } catch (reason) {
      setError(reason.message || "Unable to complete invitation.");
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <main className="adm-login">
        <section className="adm-card adm-login-card">
          <div className="adm-brand" style={{ padding: 0 }}>
            <span className="adm-brand-mark"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5.5 21a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM18.5 21a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM15 6h3l-3.5 8H8l3-8h4z" /></svg></span>
            <span>City Bike Tours<small>Control desk</small></span>
          </div>
          <h1>Password created</h1>
          <p>Your password has been set. You’re being signed in to the dashboard.</p>
        </section>
      </main>
    );
  }

  return (
    <main className="adm-login">
      <section className="adm-card adm-login-card">
        <div className="adm-brand" style={{ padding: 0 }}>
          <span className="adm-brand-mark"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5.5 21a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM18.5 21a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM15 6h3l-3.5 8H8l3-8h4z" /></svg></span>
          <span>City Bike Tours<small>Control desk</small></span>
        </div>
        <h1>Create your password</h1>
        <p>Set a password for your admin account (at least 12 characters).</p>
        {error && <div className="adm-alert bad" role="alert" style={{ marginBottom: 0 }}>{error}</div>}
        <form onSubmit={handleSubmit} style={{ display: "grid", gap: 14, maxWidth: 420 }}>
          <label className="field" htmlFor="invite-email">Email
            <input id="invite-email" className="input" type="email" value={email} readOnly />
          </label>
          <label className="field" htmlFor="invite-password">New password
            <input id="invite-password" className="input" type="password" autoComplete="new-password" minLength={12} required autoFocus value={password} onChange={(e) => setPassword(e.target.value)} />
          </label>
          <label className="field" htmlFor="invite-confirm">Confirm password
            <input id="invite-confirm" className="input" type="password" autoComplete="new-password" minLength={12} required value={confirm} onChange={(e) => setConfirm(e.target.value)} />
          </label>
          <button className="btn btn-primary" type="submit" disabled={busy}>{busy ? "Saving…" : "Create password & sign in"}</button>
        </form>
      </section>
    </main>
  );
}
