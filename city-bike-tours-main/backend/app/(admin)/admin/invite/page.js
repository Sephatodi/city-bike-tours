import InviteForm from "./InviteForm";

export default async function InvitePage({ searchParams }) {
  const token = searchParams?.token || "";
  const email = searchParams?.email || "";
  return <InviteForm initialToken={token} initialEmail={email} />;
}
