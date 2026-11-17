import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { AlexandraHome } from "@/components/casa-home";

export default async function HomePage() {
  const token = process.env.APP_TOKEN || "";
  const session = (await cookies()).get("alexandra_session")?.value || "";
  if (!token || session !== token) redirect("/accedi");
  return <AlexandraHome />;
}
