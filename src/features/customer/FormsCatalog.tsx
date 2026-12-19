import type { FormDefinitionRecord } from "../../data/types";
import type { Lang } from "../../types";
import { Icon } from "../../components/Icon";

export interface FormsCatalogProps {
  forms: FormDefinitionRecord[];
  lang: Lang;
  onSelectDirect: (form: FormDefinitionRecord) => void;
  onRequestApproval: (form: FormDefinitionRecord) => void;
}

function localizedTitle(form: FormDefinitionRecord, lang: Lang): string {
  if (lang === "hi") return form.titleHi;
  if (lang === "te") return form.titleTe;
  return form.titleEn;
}

function localizedDesc(form: FormDefinitionRecord, lang: Lang): string {
  if (lang === "hi") return form.descriptionHi;
  if (lang === "te") return form.descriptionTe;
  return form.descriptionEn;
}

function iconForForm(code: FormDefinitionRecord["code"]) {
  if (code === "deposit" || code === "cheque_deposit") return "deposit" as const;
  if (code === "withdraw" || code === "withdraw_high") return "withdraw" as const;
  if (code === "fd") return "fd" as const;
  if (code === "address") return "address" as const;
  if (code === "new_account" || code === "nominee") return "name" as const;
  return "other" as const;
}

export function FormsCatalog({
  forms,
  lang,
  onSelectDirect,
  onRequestApproval,
}: FormsCatalogProps) {
  const directForms = forms.filter((f) => f.tier === "DIRECT");
  const approvalForms = forms.filter((f) => f.tier === "APPROVAL_REQUIRED");

  return (
    <div className="mx-auto w-full max-w-5xl space-y-6">
      <section aria-label="Tier 1 Direct Forms" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-[20px] font-black text-[#15803D]">
            <Icon name="check" size={22} />
            <span>Tier 1 — Direct Forms (Fill Immediately)</span>
          </h2>
          <span className="rounded-full bg-[#DCFCE7] px-3 py-0.5 text-[12px] font-black text-[#15803D]">
            DIRECT
          </span>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {directForms.map((form) => (
            <button
              key={form.code}
              type="button"
              onClick={() => onSelectDirect(form)}
              className="kiosk-focus kiosk-card-interactive flex min-h-[104px] items-start gap-3.5 p-4 text-left"
            >
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[14px] bg-[#0A3678] text-white">
                <Icon name={iconForForm(form.code)} size={26} />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[18px] font-black text-[#0F172A]">
                    {localizedTitle(form, lang)}
                  </span>
                  <span className="rounded-full bg-[#DCFCE7] px-2 py-0.5 text-[11px] font-black text-[#15803D]">
                    {form.requiresOtpForLinked ? "DIRECT + OTP" : "DIRECT"}
                  </span>
                </div>
                <p className="mt-1 text-[14px] font-medium text-[#475569]">
                  {localizedDesc(form, lang)}
                </p>
              </div>
            </button>
          ))}
        </div>
      </section>

      <section aria-label="Tier 2 Approval Required Forms" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-[20px] font-black text-[#92400E]">
            <Icon name="shield" size={22} />
            <span>Tier 2 — Requires Bank Manager Permission First</span>
          </h2>
          <span className="rounded-full border border-[#F59E0B] bg-[#FEF3C7] px-3 py-0.5 text-[12px] font-black text-[#92400E]">
            APPROVAL REQUIRED
          </span>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {approvalForms.map((form) => (
            <button
              key={form.code}
              type="button"
              onClick={() => onRequestApproval(form)}
              className="kiosk-focus flex min-h-[104px] items-start gap-3.5 rounded-[20px] border-2 border-[#F59E0B]/80 bg-[#FFFBEB] p-4 text-left transition-all hover:-translate-y-0.5 hover:bg-[#FEF3C7]"
            >
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[14px] bg-[#D97706] text-white">
                <Icon name={iconForForm(form.code)} size={26} />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[18px] font-black text-[#0F172A]">
                    {localizedTitle(form, lang)}
                  </span>
                  <span className="rounded-full border border-[#D97706]/40 bg-white px-2 py-0.5 text-[11px] font-black text-[#92400E]">
                    REQUEST FIRST
                  </span>
                </div>
                <p className="mt-1 text-[14px] font-medium text-[#475569]">
                  {localizedDesc(form, lang)}
                </p>
              </div>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
