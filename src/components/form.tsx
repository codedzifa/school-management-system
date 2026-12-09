"use client";

/**
 * Form toolkit: <ActionForm> wires a server action through useActionState and
 * shares field errors with <Field> inputs via context, so every form gets
 * validation messages, a pending state and a success/error banner.
 */
import { createContext, useActionState, useContext, useEffect, useRef, type ComponentProps, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import type { ActionState } from "@/server/actions-util";
import { Alert, buttonClass, cx, type ButtonVariant } from "./ui";

const ErrorsCtx = createContext<Record<string, string>>({});

export function ActionForm({
  action,
  children,
  className,
  resetOnSuccess,
  onSuccess,
  showMessage = true,
}: {
  action: (prev: ActionState, fd: FormData) => Promise<ActionState>;
  children: ReactNode;
  className?: string;
  resetOnSuccess?: boolean;
  onSuccess?: (state: ActionState) => void;
  showMessage?: boolean;
}) {
  const [state, formAction] = useActionState(action, null);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state?.ok) {
      if (resetOnSuccess) ref.current?.reset();
      onSuccess?.(state);
    }
  }, [state, resetOnSuccess, onSuccess]);
  return (
    <ErrorsCtx.Provider value={state?.fieldErrors ?? {}}>
      <form ref={ref} action={formAction} className={className} noValidate={false}>
        {showMessage && state?.error && (
          <div className="mb-3" role="alert">
            <Alert tone="red">{state.error}</Alert>
          </div>
        )}
        {showMessage && state?.ok && state.message && (
          <div className="mb-3" role="status">
            <Alert tone="green">{state.message}</Alert>
          </div>
        )}
        {children}
      </form>
    </ErrorsCtx.Provider>
  );
}

export function SubmitButton({ children, variant = "primary", size = "md", className, pendingText, ...p }: ComponentProps<"button"> & { variant?: ButtonVariant; size?: "sm" | "md"; pendingText?: string }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending || p.disabled} {...p} className={cx(buttonClass(variant, size), className)}>
      {pending ? (pendingText ?? "Saving…") : children}
    </button>
  );
}

const inputCls = "block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm shadow-sm placeholder:text-slate-400 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20 disabled:bg-slate-50";

export function Field({ label, name, hint, children, className, required }: { label: string; name?: string; hint?: ReactNode; children: ReactNode; className?: string; required?: boolean }) {
  const errors = useContext(ErrorsCtx);
  const err = name ? errors[name] : undefined;
  return (
    <label className={cx("block", className)}>
      <span className="mb-1 block text-xs font-medium text-slate-700">
        {label}
        {required && <span className="text-red-600"> *</span>}
      </span>
      {children}
      {err ? <span className="mt-1 block text-xs text-red-600">{err}</span> : hint ? <span className="mt-1 block text-xs text-slate-500">{hint}</span> : null}
    </label>
  );
}

export function Input({ label, hint, className, ...p }: ComponentProps<"input"> & { label: string; hint?: ReactNode }) {
  return (
    <Field label={label} name={p.name} hint={hint} className={className} required={p.required}>
      <input {...p} className={inputCls} />
    </Field>
  );
}

export function Textarea({ label, hint, className, ...p }: ComponentProps<"textarea"> & { label: string; hint?: ReactNode }) {
  return (
    <Field label={label} name={p.name} hint={hint} className={className} required={p.required}>
      <textarea rows={3} {...p} className={inputCls} />
    </Field>
  );
}

export function Select({
  label,
  hint,
  className,
  options,
  placeholder,
  ...p
}: ComponentProps<"select"> & { label: string; hint?: ReactNode; options: { value: string; label: string }[]; placeholder?: string }) {
  return (
    <Field label={label} name={p.name} hint={hint} className={className} required={p.required}>
      <select {...p} className={inputCls}>
        {placeholder !== undefined && <option value="">{placeholder}</option>}
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </Field>
  );
}

export function Checkbox({ label, className, ...p }: ComponentProps<"input"> & { label: ReactNode }) {
  return (
    <label className={cx("inline-flex items-center gap-2 text-sm text-slate-700", className)}>
      <input type="checkbox" {...p} className="h-4 w-4 rounded border-slate-300 accent-[var(--brand)]" />
      {label}
    </label>
  );
}

export const inputClassName = inputCls;

/** A one-button form for simple actions (approve, publish, delete...). */
export function ActionButton({
  action,
  children,
  variant = "secondary",
  size = "sm",
  confirm,
  fields,
}: {
  action: (prev: ActionState, fd: FormData) => Promise<ActionState>;
  children: ReactNode;
  variant?: ButtonVariant;
  size?: "sm" | "md";
  confirm?: string;
  fields?: Record<string, string>;
}) {
  const [state, formAction] = useActionState(action, null);
  return (
    <form
      action={formAction}
      onSubmit={(e) => {
        if (confirm && !window.confirm(confirm)) e.preventDefault();
      }}
      className="inline-flex flex-col items-start gap-1"
    >
      {fields && Object.entries(fields).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      <SubmitButton variant={variant} size={size} pendingText="Working…">
        {children}
      </SubmitButton>
      {state?.error && <span className="text-xs text-red-600">{state.error}</span>}
      {state?.ok && state.message && <span className="text-xs text-emerald-700">{state.message}</span>}
    </form>
  );
}
