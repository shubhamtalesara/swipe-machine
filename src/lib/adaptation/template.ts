/**
 * Brand-adaptation prompt templating (pure, unit-tested).
 *
 * The adaptation framework itself is YOUR prompt, configured in Settings →
 * Brand adaptation. This module only fills in placeholders:
 *   {{transcript}}  original verbatim transcript
 *   {{post_text}}   the X post copy
 *   {{analysis}}    AI breakdown JSON (if available)
 *   {{creator}}     @handle of the original creator
 *   {{post_url}}    link to the original post
 */

export const TEMPLATE_VARIABLES = ["transcript", "post_text", "analysis", "creator", "post_url"] as const;
export type TemplateVars = Partial<Record<(typeof TEMPLATE_VARIABLES)[number], string>>;

export function renderTemplate(template: string, vars: TemplateVars): string {
  return template.replace(/\{\{\s*(\w+)\s*\}\}/g, (match, name: string) => {
    const v = vars[name as keyof TemplateVars];
    return v === undefined ? match : v;
  });
}

/**
 * Build chat messages. If the template contains {{transcript}} it becomes a
 * single user message; otherwise the template is the system prompt and the
 * transcript is sent as the user message.
 */
export function buildAdaptationMessages(template: string, vars: TemplateVars) {
  if (/\{\{\s*transcript\s*\}\}/.test(template)) {
    return [{ role: "user" as const, content: renderTemplate(template, vars) }];
  }
  return [
    { role: "system" as const, content: renderTemplate(template, vars) },
    { role: "user" as const, content: `Original script:\n"""\n${vars.transcript ?? ""}\n"""` },
  ];
}

export async function hashPrompt(template: string): Promise<string> {
  const data = new TextEncoder().encode(template);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(digest))
    .slice(0, 8)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}
