import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { SongClient } from "@/components/SongClient";

export default async function SongPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const { id } = await params;
  return <SongClient email={user.email} songId={id} />;
}
