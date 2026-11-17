import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { CasaHome } from "@/components/casa-home";

export default async function HomePage() {
  const token = process.env.APP_TOKEN || "";
  const session = (await cookies()).get("casa_session")?.value || "";
  if (!token || session !== token) redirect("/accedi");
  return <CasaHome />;
}
