import { ActionForm, Input, SubmitButton } from "@/components/form";
import { Alert } from "@/components/ui";
import { requireViewer } from "@/server/session";
import { changePasswordAction } from "./actions";

export const metadata = { title: "Change password" };

export default async function PasswordPage({ searchParams }: { searchParams: Promise<{ first?: string }> }) {
  const v = await requireViewer();
  const { first } = await searchParams;
  return (
    <main className="flex min-h-dvh items-center justify-center p-4" style={{ ["--brand" as string]: v.school?.primaryColor ?? "#0f4c81" }}>
      <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <h1 className="text-lg font-semibold">Change password</h1>
        <p className="mt-1 text-sm text-slate-500">{v.userName}</p>
        {first && (
          <div className="mt-3">
            <Alert tone="amber">Please choose your own password before continuing.</Alert>
          </div>
        )}
        <ActionForm action={changePasswordAction} className="mt-4 space-y-3">
          <Input label={first ? "Temporary password" : "Current password"} name="current" type="password" required autoComplete="current-password" />
          <Input label="New password" name="next" type="password" required autoComplete="new-password" hint="At least 8 characters with letters and numbers." />
          <Input label="Confirm new password" name="confirm" type="password" required autoComplete="new-password" />
          <SubmitButton className="w-full">Save password</SubmitButton>
        </ActionForm>
      </div>
    </main>
  );
}
