"use server";

import { AuthError } from "next-auth";
import { redirect } from "next/navigation";
import { signIn } from "@/auth";
import { adminCredentialsSchema, adminReturnPath } from "@/lib/admin-login";

export async function loginAdmin(formData: FormData): Promise<void> {
  const parsed = adminCredentialsSchema.safeParse({ email: formData.get("email"), password: formData.get("password") });
  const returnTo = adminReturnPath(formData.get("callbackUrl"));
  let failure: string | null = parsed.success ? null : "CredentialsSignin";
  if (parsed.success) {
    try {
      // Kredensial hanya masuk body POST. redirect:false menjaga redirect Next.js
      // di luar catch; cookie Auth.js tetap ditulis oleh fungsi signIn server.
      const result = await signIn("credentials", { ...parsed.data, redirect: false, redirectTo: returnTo });
      if (typeof result !== "string") failure = "LoginFailed";
      else {
        const code = new URL(result, "http://login.invalid").searchParams.get("error");
        if (code) failure = code === "CredentialsSignin" ? "CredentialsSignin" : "LoginFailed";
      }
    } catch (error) {
      failure = error instanceof AuthError && error.type === "CredentialsSignin" ? "CredentialsSignin" : "LoginFailed";
    }
  }
  if (failure) redirect(`/login?error=${failure}&callbackUrl=${encodeURIComponent(returnTo)}`);
  // GET berikutnya membuktikan browser mengirim cookie sesi yang baru diberikan.
  redirect(`/login/complete?callbackUrl=${encodeURIComponent(returnTo)}`);
}
