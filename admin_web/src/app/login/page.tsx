import { redirect } from "next/navigation";
import { adminLoginMessage, adminReturnPath } from "@/lib/admin-login";
import { loginAdmin } from "./actions";
import LoginView from "./login-view";

type LoginSearch = { error?: string; callbackUrl?: string; email?: string; password?: string };

export default async function LoginPage({ searchParams }: { searchParams: Promise<LoginSearch> }) {
  const params = await searchParams;
  // Bersihkan URL peninggalan submit GET sebelum merender form atau data RSC.
  if (params.password !== undefined || params.email !== undefined) redirect("/login?error=UnsafeLoginRequest");
  return <LoginView initialError={adminLoginMessage(params.error)} callbackUrl={adminReturnPath(params.callbackUrl)} loginAction={loginAdmin} />;
}
