import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm, Input, SubmitButton } from "@/components/form";
import { Alert } from "@/components/ui";
import { loginAction } from "./actions";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string; school?: string }> }) {
  const sp = await searchParams;
  return (
    <main className="flex min-h-dvh items-center justify-center bg-gradient-to-br from-[#0f4c81] to-[#1d6fb8] p-4" style={{ ["--brand" as string]: "#0f4c81" }}>
      <div className="w-full max-w-sm">
        <Link href="/" className="mb-6 block text-center text-2xl font-bold text-white">
          Skuul
        </Link>
        <div className="rounded-2xl bg-white p-6 shadow-xl">
          <h1 className="text-lg font-semibold">Sign in</h1>
          <p className="mt-1 text-sm text-slate-500">Staff, parents and administrators.</p>
          {sp.error === "forbidden" && (
            <div className="mt-3">
              <Alert tone="amber">You do not have access to that page.</Alert>
            </div>
          )}
          <ActionForm action={loginAction} className="mt-4 space-y-3">
            <Input label="School code" name="school" defaultValue={sp.school ?? ""} autoCapitalize="none" autoComplete="organization" placeholder="e.g. adom" hint="Leave blank for platform administrators." />
            <Input label="Username or email" name="username" required autoCapitalize="none" autoComplete="username" />
            <Input label="Password" name="password" type="password" required autoComplete="current-password" />
            <SubmitButton className="w-full" pendingText="Signing in…">
              Sign in
            </SubmitButton>
          </ActionForm>
        </div>
        <div className="mt-4 rounded-xl bg-white/10 p-4 text-xs text-blue-50">
          <p className="font-semibold text-white">Demo school</p>
          <p className="mt-1">
            School code <b>adom</b>, password <b>Demo@2026</b>, usernames: <b>head</b>, <b>admin</b>, <b>teacher</b>, <b>parent</b>.
          </p>
        </div>
        <p className="mt-4 text-center text-sm text-blue-100">
          New school?{" "}
          <Link href="/register" className="font-semibold text-white underline">
            Register here
          </Link>
        </p>
      </div>
    </main>
  );
}
