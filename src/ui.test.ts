import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import rawBundle from "../seed/strings.json";
import {
  BrandLogo,
  KioskUtilityBar,
  PurposeScreen,
  SafetyBanner,
  SlipPrint,
  StaffLogin,
  StartScreen,
  SummaryCard,
  TokenScreen,
} from "./components";
import { createTranslator } from "./i18n";
import type { BankBranch, BranchSettings, Lang, SlipData } from "./types";

const REQUIRED_UI_KEYS = [
  "ui.safety",
  "ui.startHint",
  "ui.startCapabilities",
  "ui.lookupHeading",
  "ui.lookupHint",
  "ui.lookupPlaceholder",
  "ui.fetchDetails",
  "ui.checking",
  "ui.switchCustomer",
  "ui.branchLabel",
  "ui.openAccountBtn",
  "ui.pendingKycBlock",
  "ui.bankPortalBtn",
  "ui.demoSmsInboxBtn",
  "ui.highValueNotice",
  "ui.otpVerifiedBadge",
] as const;

const SAMPLE_BRANCHES: BankBranch[] = [
  {
    code: "GSB-0142",
    name: "Grameen Sahakari Bank",
    branchName: "Chandrampalem Sub-Office",
    city: "Visakhapatnam",
    ifscPrefix: "GSBK0000142",
    zoneCode: "NORTH",
    accountLength: 12,
  },
];

const SAMPLE_BRANCH_SETTINGS: BranchSettings = {
  bankName: "Grameen Sahakari Bank",
  branchName: "Chandrampalem Sub-Office",
  branchCode: "GSB-0142",
  accountLength: 12,
};

describe("multilingual UI strings & components", () => {
  it("defines all upgraded ui.* keys across en, hi, te, and ta", () => {
    const langs: Lang[] = ["en", "hi", "te", "ta"];
    const allStrings = rawBundle.strings as Record<Lang, Record<string, string>>;
    for (const lang of langs) {
      const dict = allStrings[lang];
      const t = createTranslator(lang);
      for (const key of REQUIRED_UI_KEYS) {
        expect(dict[key], `${lang} missing ${key}`).toBeTruthy();
        expect(t(key)).toBe(dict[key]);
      }
    }
  });

  it("renders SafetyBanner in calm security mode and urgent alert mode", () => {
    const idleHtml = renderToStaticMarkup(
      createElement(SafetyBanner, { text: "Do not share your PIN or OTP." }),
    );
    expect(idleHtml).toContain('role="region"');
    expect(idleHtml).toContain("Do not share your PIN or OTP.");

    const alertHtml = renderToStaticMarkup(
      createElement(SafetyBanner, { text: "PIN warning!", alert: true }),
    );
    expect(alertHtml).toContain('role="alert"');
    expect(alertHtml).toContain("PIN warning!");
  });

  it("renders StartScreen with bank badge, language scripts, and capability chips", () => {
    const t = createTranslator("en");
    const html = renderToStaticMarkup(
      createElement(StartScreen, {
        title: t("appName"),
        buttonLabel: t("tapToBegin"),
        helperText: t("ui.startHint"),
        bankLabel: SAMPLE_BRANCH_SETTINGS.bankName,
        capabilitiesText: t("ui.startCapabilities"),
        onStart: () => {},
      }),
    );
    expect(html).toContain("Grameen Sahakari Bank");
    expect(html).toContain("తెలుగు");
    expect(html).toContain("हिन्दी");
    expect(html).toContain("English");
    expect(html).toContain("Deposit");
    expect(html).toContain(t("tapToBegin"));
  });

  it("renders PurposeScreen with customer lookup, branch select, OTP badge, and Coming Soon items", () => {
    const t = createTranslator("en");
    const html = renderToStaticMarkup(
      createElement(PurposeScreen, {
        t,
        branches: SAMPLE_BRANCHES,
        selectedBranch: SAMPLE_BRANCH_SETTINGS,
        customerSession: null,
        lookupInput: "",
        lookupBusy: false,
        onLookupInputChange: () => {},
        onLookupSubmit: () => {},
        onSwitchCustomer: () => {},
        onSelectBranch: () => {},
        onStartOpenAccount: () => {},
        onChoosePurpose: () => {},
      }),
    );
    expect(html).toContain(t("ui.lookupHeading"));
    expect(html).toContain(t("ui.openAccountBtn"));
    expect(html).toContain("OTP");
    expect(html).toContain("GSB-0142");
    expect(html).toContain(t("comingSoon"));
  });

  it("renders SummaryCard with OTP badge and high-value withdrawal approval notice", () => {
    const t = createTranslator("en");
    const slip: SlipData = {
      bankName: "Grameen Sahakari Bank",
      branchName: "Chandrampalem Sub-Office",
      branchCode: "GSB-0142",
      date: "10 Dec 2026",
      token: "A-012",
      type: "withdraw",
      accountNumber: "123456784521",
      name: "Lakshmi Narayana",
      amount: 60000,
      amountWords: "Sixty Thousand Only",
    };
    const html = renderToStaticMarkup(
      createElement(SummaryCard, {
        t,
        data: slip,
        otpVerified: true,
        onPrint: () => {},
        onChange: () => {},
      }),
    );
    expect(html).toContain(t("ui.otpVerifiedBadge"));
    expect(html).toContain(t("ui.highValueNotice"));
    expect(html).toContain("60,000");
    expect(html).toContain("tabular-nums");
  });

  it("renders TokenScreen and KioskUtilityBar with demo controls and admin portal button", () => {
    const t = createTranslator("en");
    const tokenHtml = renderToStaticMarkup(
      createElement(TokenScreen, {
        t,
        token: "A-007",
        message: "Please wait for counter 2.",
        onRestart: () => {},
      }),
    );
    expect(tokenHtml).toContain("A-007");
    expect(tokenHtml).toContain("tabular-nums");

    const barHtml = renderToStaticMarkup(
      createElement(KioskUtilityBar, {
        t,
        previewMode: true,
        demoSmsMode: true,
        testModeOpen: false,
        onRetryHealth: () => {},
        onOpenSmsInbox: () => {},
        onToggleTestMode: () => {},
        onOpenAdmin: () => {},
      }),
    );
    expect(barHtml).toContain(t("ui.previewNoServer"));
    expect(barHtml).toContain(t("ui.demoSmsInboxBtn"));
    expect(barHtml).toContain(t("ui.bankPortalBtn"));
  });

  it("renders StaffLogin RBAC role chips without embedding any passwords", () => {
    const html = renderToStaticMarkup(
      createElement(StaffLogin, {
        onSubmit: () => {},
      }),
    );
    expect(html).toContain("ADMIN");
    expect(html).toContain("SUB-MANAGER");
    expect(html).toContain("OFFICER");
    expect(html).not.toContain("Manager@123");
    expect(html).not.toContain("Officer1@123");
  });

  it("renders BrandLogo across brand, light, mono, and SlipPrint", () => {
    const brandHtml = renderToStaticMarkup(createElement(BrandLogo, { size: 48 }));
    expect(brandHtml).toContain('width="48"');
    expect(brandHtml).toContain("#0A3678");
    expect(brandHtml).toContain("#D97706");

    const lightHtml = renderToStaticMarkup(createElement(BrandLogo, { size: 32, tone: "light" }));
    expect(lightHtml).toContain("#FFFFFF");
    expect(lightHtml).toContain("#F59E0B");

    const slipHtml = renderToStaticMarkup(
      createElement(SlipPrint, {
        data: {
          bankName: "Grameen Sahakari Bank",
          branchName: "Chandrampalem Sub-Office",
          branchCode: "GSB-0142",
          date: "11 Dec 2026",
          type: "deposit",
          accountNumber: "123456784521",
          name: "SAVITRI DEVI",
          amount: 5000,
          amountWords: "Five Thousand Only",
        },
      }),
    );
    expect(slipHtml).toContain("currentColor");
    expect(slipHtml).toContain("Grameen Sahakari Bank");
  });
});
