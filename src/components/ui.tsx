"use client";

/**
 * shadcn/ui-style primitives, hand-tuned for the dark editorial theme.
 * Kept in one file: they are small and share the same tokens.
 */
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { Check, Copy, Loader2, X } from "lucide-react";
import { forwardRef, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type TextareaHTMLAttributes } from "react";
import { cn } from "@/lib/utils";

// ---- Button -------------------------------------------------------------------
type Variant = "primary" | "secondary" | "ghost" | "outline" | "danger";
type Size = "sm" | "md" | "icon";

const variants: Record<Variant, string> = {
  primary: "bg-accent text-accent-fg hover:bg-accent/90 font-medium",
  secondary: "bg-surface-3 text-fg hover:bg-line-strong",
  ghost: "text-fg-2 hover:text-fg hover:bg-surface-2",
  outline: "border border-line-strong text-fg-2 hover:text-fg hover:border-faint bg-transparent",
  danger: "text-bad hover:bg-bad/10 border border-bad/30",
};
const sizes: Record<Size, string> = {
  sm: "h-7 px-2.5 text-[12px] gap-1.5 rounded-md",
  md: "h-8.5 px-3.5 text-[13px] gap-2 rounded-md",
  icon: "h-8 w-8 rounded-md justify-center",
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  loading?: boolean;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { className, variant = "secondary", size = "md", loading, disabled, children, ...props },
  ref,
) {
  return (
    <button
      ref={ref}
      disabled={disabled || loading}
      className={cn(
        "inline-flex shrink-0 cursor-pointer items-center whitespace-nowrap transition-colors disabled:cursor-not-allowed disabled:opacity-45",
        variants[variant],
        sizes[size],
        className,
      )}
      {...props}
    >
      {loading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
      {children}
    </button>
  );
});

// ---- Inputs -------------------------------------------------------------------
export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function Input({ className, ...props }, ref) {
  return (
    <input
      ref={ref}
      className={cn(
        "h-8.5 w-full rounded-md border border-line bg-surface px-3 text-[13px] text-fg placeholder:text-faint outline-none transition-colors focus:border-faint",
        className,
      )}
      {...props}
    />
  );
});

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(function Textarea(
  { className, ...props },
  ref,
) {
  return (
    <textarea
      ref={ref}
      className={cn(
        "w-full rounded-md border border-line bg-surface px-3 py-2.5 text-[13px] leading-relaxed text-fg placeholder:text-faint outline-none focus:border-faint",
        className,
      )}
      {...props}
    />
  );
});

export function Select({
  value,
  onChange,
  options,
  className,
  "aria-label": ariaLabel,
}: {
  value: string;
  onChange: (v: string) => void;
  options: { value: string; label: string }[];
  className?: string;
  "aria-label"?: string;
}) {
  return (
    <select
      aria-label={ariaLabel}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className={cn(
        "h-8 cursor-pointer rounded-md border border-line bg-surface pl-2.5 pr-7 text-[12.5px] text-fg-2 outline-none hover:border-line-strong focus:border-faint",
        className,
      )}
    >
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
}

export function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label?: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={cn("relative h-4.5 w-8 shrink-0 cursor-pointer rounded-full transition-colors", checked ? "bg-accent" : "bg-line-strong")}
    >
      <span
        className={cn(
          "absolute top-0.5 h-3.5 w-3.5 rounded-full transition-all",
          checked ? "left-4 bg-accent-fg" : "left-0.5 bg-fg-2",
        )}
      />
    </button>
  );
}

// ---- Display ------------------------------------------------------------------
export function Badge({ children, className, tone = "default" }: { children: ReactNode; className?: string; tone?: "default" | "accent" | "ai" | "ok" | "warn" | "bad" }) {
  const tones = {
    default: "border-line-strong text-fg-2",
    accent: "border-accent/40 text-accent",
    ai: "border-ai/40 text-ai",
    ok: "border-ok/40 text-ok",
    warn: "border-warn/40 text-warn",
    bad: "border-bad/40 text-bad",
  };
  return (
    <span className={cn("inline-flex items-center gap-1 rounded border px-1.5 py-px font-mono text-[10.5px] uppercase tracking-wide", tones[tone], className)}>
      {children}
    </span>
  );
}

export function Avatar({ src, alt, size = 24 }: { src: string | null | undefined; alt: string; size?: number }) {
  return src ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt={alt} width={size} height={size} className="shrink-0 rounded-full bg-surface-3 object-cover" style={{ width: size, height: size }} loading="lazy" />
  ) : (
    <span
      className="flex shrink-0 items-center justify-center rounded-full bg-surface-3 font-mono text-[10px] uppercase text-muted"
      style={{ width: size, height: size }}
    >
      {alt.replace("@", "").slice(0, 2)}
    </span>
  );
}

export function CopyButton({ text, label = "Copy", className, size = "sm" }: { text: string; label?: string; className?: string; size?: Size }) {
  const [done, setDone] = useState(false);
  return (
    <Button
      variant="outline"
      size={size}
      className={className}
      onClick={async (e) => {
        e.stopPropagation();
        await navigator.clipboard.writeText(text);
        setDone(true);
        setTimeout(() => setDone(false), 1400);
      }}
    >
      {done ? <Check className="h-3.5 w-3.5 text-ok" /> : <Copy className="h-3.5 w-3.5" />}
      {size !== "icon" && (done ? "Copied" : label)}
    </Button>
  );
}

export function Empty({ title, children, icon }: { title: string; children?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-line px-6 py-16 text-center">
      {icon && <div className="mb-3 text-faint">{icon}</div>}
      <p className="text-[14px] font-medium text-fg">{title}</p>
      {children && <div className="mt-1.5 max-w-md text-[13px] leading-relaxed text-muted">{children}</div>}
    </div>
  );
}

export function Spinner({ className }: { className?: string }) {
  return <Loader2 className={cn("h-4 w-4 animate-spin text-muted", className)} />;
}

export function Tabs<T extends string>({
  value,
  onChange,
  tabs,
  className,
}: {
  value: T;
  onChange: (v: T) => void;
  tabs: { value: T; label: ReactNode }[];
  className?: string;
}) {
  return (
    <div className={cn("flex items-center gap-1 border-b border-line", className)} role="tablist">
      {tabs.map((t) => (
        <button
          key={t.value}
          role="tab"
          aria-selected={value === t.value}
          onClick={() => onChange(t.value)}
          className={cn(
            "-mb-px flex cursor-pointer items-center gap-1.5 border-b-2 px-3 py-2 text-[12.5px] transition-colors",
            value === t.value ? "border-accent text-fg" : "border-transparent text-muted hover:text-fg-2",
          )}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}

// ---- Dialog -------------------------------------------------------------------
export function Dialog({
  open,
  onOpenChange,
  title,
  description,
  children,
  className,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  title: string;
  description?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-40 bg-black/70" />
        <DialogPrimitive.Content
          className={cn(
            "fixed left-1/2 top-[12vh] z-50 w-[min(92vw,520px)] -translate-x-1/2 rounded-xl border border-line-strong bg-surface p-5 shadow-2xl outline-none",
            className,
          )}
        >
          <div className="mb-4 flex items-start justify-between gap-4">
            <div>
              <DialogPrimitive.Title className="text-[15px] font-medium">{title}</DialogPrimitive.Title>
              {description ? (
                <DialogPrimitive.Description className="mt-1 text-[12.5px] text-muted">{description}</DialogPrimitive.Description>
              ) : (
                <DialogPrimitive.Description className="sr-only">{title}</DialogPrimitive.Description>
              )}
            </div>
            <DialogPrimitive.Close className="cursor-pointer text-muted hover:text-fg" aria-label="Close">
              <X className="h-4 w-4" />
            </DialogPrimitive.Close>
          </div>
          {children}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

export function Field({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-[12px] text-fg-2">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-[11.5px] leading-snug text-muted">{hint}</span>}
    </label>
  );
}
