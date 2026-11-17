import { LoginForm } from "@/components/login-form";

export const dynamic = "force-dynamic";

export default function AccessPage() {
  return <LoginForm missingToken={!process.env.APP_TOKEN} />;
}
