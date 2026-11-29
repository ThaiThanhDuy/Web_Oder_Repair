// Form controls of the booking form. Only booking-form.tsx imports this file, so
// it ships with that client component and needs no directive of its own.
import type {
  ComponentType,
  InputHTMLAttributes,
  ReactNode,
  SVGProps,
  TextareaHTMLAttributes,
} from "react";
import { AlertIcon } from "../icons";
import type { BookingField } from "@/lib/booking";
import { siteConfig } from "@/config/site";

// 16px text, so iOS does not zoom in on focus.
const CONTROL =
  "mt-1.5 block w-full rounded-xl border border-slate-500 bg-white px-4 text-base text-ink aria-invalid:border-2 aria-invalid:border-danger";

const CHOICE =
  "flex h-full min-h-12 cursor-pointer rounded-xl border-2 bg-white p-3 transition-colors duration-150 hover:border-brand/60 has-checked:border-brand has-checked:bg-sky-50 has-checked:text-brand-dark";

function Requirement({ required }: { required?: boolean }) {
  return (
    <span className="text-sm font-normal text-muted">
      {required ? "(bắt buộc)" : "(không bắt buộc)"}
    </span>
  );
}

function FieldError({ name, error }: { name: BookingField; error?: string }) {
  if (!error) return null;

  return (
    <p
      id={`field-${name}-error`}
      className="mt-1.5 flex items-start gap-1.5 text-sm font-semibold text-danger"
    >
      <AlertIcon className="mt-0.5 size-4 shrink-0" />
      {error}
    </p>
  );
}

/** Space-separated ids of the hint and error that exist, for aria-describedby. */
function describedBy(name: BookingField, hint?: string, error?: string) {
  const ids = [
    hint && `field-${name}-hint`,
    error && `field-${name}-error`,
  ].filter(Boolean);
  return ids.length > 0 ? ids.join(" ") : undefined;
}

interface FieldProps {
  name: BookingField;
  label: string;
  hint?: string;
  error?: string;
}

function FieldShell({
  name,
  label,
  hint,
  error,
  required,
  children,
}: FieldProps & { required?: boolean; children: ReactNode }) {
  return (
    <div>
      <label htmlFor={`field-${name}`} className="font-bold">
        {label} <Requirement required={required} />
      </label>
      {hint && (
        <p id={`field-${name}-hint`} className="text-sm text-muted">
          {hint}
        </p>
      )}
      {children}
      <FieldError name={name} error={error} />
    </div>
  );
}

/** Attributes that tie a control to its label, hint and error. */
function controlProps(name: BookingField, hint?: string, error?: string) {
  return {
    id: `field-${name}`,
    name,
    "aria-invalid": error ? true : undefined,
    "aria-describedby": describedBy(name, hint, error),
  } as const;
}

export function TextField({
  name,
  label,
  hint,
  error,
  ...input
}: FieldProps & Omit<InputHTMLAttributes<HTMLInputElement>, "name">) {
  return (
    <FieldShell {...{ name, label, hint, error }} required={input.required}>
      <input
        type="text"
        {...input}
        {...controlProps(name, hint, error)}
        className={`${CONTROL} min-h-12`}
      />
    </FieldShell>
  );
}

export function TextAreaField({
  name,
  label,
  hint,
  error,
  ...textarea
}: FieldProps & Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, "name">) {
  return (
    <FieldShell {...{ name, label, hint, error }} required={textarea.required}>
      <textarea
        rows={4}
        {...textarea}
        {...controlProps(name, hint, error)}
        className={`${CONTROL} py-3`}
      />
    </FieldShell>
  );
}

export interface Choice {
  value: string;
  label: string;
  Icon?: ComponentType<SVGProps<SVGSVGElement>>;
  iconClassName?: string;
}

/** Radio buttons drawn as cards. The native radio stays visible. */
export function ChoiceGroup({
  name,
  legend,
  choices,
  selected,
  error,
  className,
}: {
  name: BookingField;
  legend: string;
  choices: readonly Choice[];
  selected?: string;
  error?: string;
  /** Grid column classes. */
  className: string;
}) {
  return (
    // The id sits on the group so the error summary can link to it.
    <fieldset
      id={`field-${name}`}
      tabIndex={-1}
      role="radiogroup"
      aria-labelledby={`field-${name}-legend`}
      aria-required="true"
      aria-invalid={error ? true : undefined}
      aria-describedby={describedBy(name, undefined, error)}
      className="min-w-0 scroll-mt-24 rounded-xl"
    >
      <legend id={`field-${name}-legend`} className="font-bold">
        {legend} <Requirement required />
      </legend>
      <div className={`mt-1.5 grid gap-2 ${className}`}>
        {choices.map(({ value, label, Icon, iconClassName }) => (
          <label
            key={value}
            className={`${CHOICE} font-semibold ${Icon ? "flex-col items-center gap-2" : "items-center gap-3"} ${error ? "border-danger/60" : "border-line"}`}
          >
            {Icon && <Icon className={`size-7 shrink-0 ${iconClassName}`} />}
            <span
              className={`flex items-center gap-2 ${Icon ? "justify-center" : ""}`}
            >
              <input
                type="radio"
                name={name}
                value={value}
                required
                defaultChecked={selected === value}
                className="size-5 shrink-0 accent-brand"
              />
              {label}
            </span>
          </label>
        ))}
      </div>
      <FieldError name={name} error={error} />
    </fieldset>
  );
}

export function ConsentField({
  checked,
  error,
}: {
  checked?: boolean;
  error?: string;
}) {
  return (
    <div>
      <label
        className={`${CHOICE} items-start gap-3 ${error ? "border-danger/60" : "border-line"}`}
      >
        <input
          type="checkbox"
          {...controlProps("consent", undefined, error)}
          value="on"
          required
          defaultChecked={checked}
          className="mt-0.5 size-6 shrink-0 accent-brand"
        />
        <span>
          Tôi đồng ý để {siteConfig.name} dùng thông tin trên để liên hệ và xử
          lý yêu cầu, theo{" "}
          {/* New tab: leaving this page would lose what has been typed. */}
          <a
            href="/chinh-sach-bao-mat"
            target="_blank"
            rel="noopener"
            className="font-semibold text-brand underline underline-offset-2"
          >
            Chính sách bảo mật
            <span className="sr-only"> (mở trong tab mới)</span>
          </a>
          . <Requirement required />
        </span>
      </label>
      <FieldError name="consent" error={error} />
    </div>
  );
}
