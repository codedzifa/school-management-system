import { ActionForm, Input, SubmitButton } from "@/components/form";
import { Card, PageHeader, fileUrl } from "@/components/ui";
import { requireSchool } from "@/server/session";
import { profileAction, settingsAction } from "./actions";
import { SettingsEditor } from "./settings-editor";

export const metadata = { title: "School settings" };

export default async function SettingsPage() {
  const v = await requireSchool({ permission: "school.settings" });
  const s = v.school;
  return (
    <>
      <PageHeader title="School settings" subtitle={`School code: ${s.code} (used to sign in, and reserved for your own web address in future).`} />
      <div className="grid gap-4 xl:grid-cols-[1fr_1.4fr]">
        <Card title="Profile & branding">
          <ActionForm action={profileAction} className="grid gap-3 sm:grid-cols-2">
            <Input label="School name" name="name" defaultValue={s.name} required className="sm:col-span-2" />
            <Input label="Motto" name="motto" defaultValue={s.motto ?? ""} className="sm:col-span-2" />
            <Input label="Address" name="address" defaultValue={s.address ?? ""} className="sm:col-span-2" />
            <Input label="Phone" name="phone" defaultValue={s.phone ?? ""} />
            <Input label="Email" name="email" type="email" defaultValue={s.email ?? ""} />
            <Input label="Website" name="website" defaultValue={s.website ?? ""} />
            <Input label="Currency" name="currency" defaultValue={s.currency} maxLength={3} hint="e.g. GHS" />
            <Input label="City" name="city" defaultValue={s.city ?? ""} />
            <Input label="Region" name="region" defaultValue={s.region ?? ""} />
            <Input label="Main colour" name="primaryColor" type="color" defaultValue={s.primaryColor} />
            <Input label="Accent colour" name="secondaryColor" type="color" defaultValue={s.secondaryColor} />
            <div className="flex items-center gap-3 sm:col-span-2">
              { }
              {s.logoKey && <img src={fileUrl(s.logoKey)!} alt="Current logo" className="h-14 w-14 rounded border object-contain" />}
              <Input label="Logo" name="logo" type="file" accept="image/png,image/jpeg,image/webp" hint="PNG or JPEG works best on PDF reports. Up to 2 MB." className="flex-1" />
            </div>
            <div className="sm:col-span-2">
              <SubmitButton>Save profile</SubmitButton>
            </div>
          </ActionForm>
        </Card>
        <SettingsEditor action={settingsAction} initial={s.settings} code={s.code} />
      </div>
    </>
  );
}
