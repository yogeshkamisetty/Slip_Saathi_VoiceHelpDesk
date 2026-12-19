import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { resolvePathView } from "../App";
import { TestModePanel } from "../components/TestModePanel";
import { SlipPrintView } from "../features/customer/SlipPrintView";
import { buildQrSvgPath, encodeQrMatrix } from "./qr";

describe("QR print view, routing, and voice exit UI", () => {
  it("encodes opaque Slip Saathi tokens into valid QR SVG matrices", () => {
    const matrix = encodeQrMatrix("SLIPSAATHI:T:A-007");
    expect(matrix.length).toBeGreaterThanOrEqual(21);
    const svg = buildQrSvgPath(matrix, 2);
    expect(svg.viewBoxSize).toBe(matrix.length + 4);
    expect(svg.path).toContain("M");
  });

  it("renders QR-Masked mode by default (masks account) and Full mode when selected", () => {
    const slip = {
      type: "deposit" as const,
      bankName: "Grameen Sahakari Bank",
      branchName: "Rampur Main",
      branchCode: "GSB-0142",
      date: "19/12/2026",
      accountNumber: "123456784521",
      name: "SAVITRI DEVI",
      amount: 55000,
      amountWords: "Rupees Fifty Five Thousand Only",
      token: "A-007",
    };

    const maskedHtml = renderToStaticMarkup(
      createElement(SlipPrintView, {
        data: slip,
        initialMode: "qr-masked",
        showControls: true,
        panReminder: true,
      }),
    );
    expect(maskedHtml).toContain("QR-MASKED");
    expect(maskedHtml).toContain("PAN Card / Form 60 reminder");
    expect(maskedHtml).toContain("Do NOT sign at home");
    expect(maskedHtml).toContain("SLIPSAATHI:T:A-007".slice(-5));

    const fullHtml = renderToStaticMarkup(
      createElement(SlipPrintView, {
        data: slip,
        initialMode: "full",
        showControls: true,
      }),
    );
    expect(fullHtml).toContain("Mode: FULL");
    expect(fullHtml).toContain("Privacy warning");
  });

  it("resolves /video, /demo, /lab, /admin, /staff, /login, /kiosk routes cleanly", () => {
    expect(resolvePathView("/video")).toBe("video");
    expect(resolvePathView("/demo")).toBe("demo");
    expect(resolvePathView("/lab")).toBe("lab");
    expect(resolvePathView("/admin")).toBe("admin");
    expect(resolvePathView("/staff")).toBe("admin");
    expect(resolvePathView("/login")).toBe("admin");
    expect(resolvePathView("/kiosk")).toBe("kiosk");
    expect(resolvePathView("/")).toBe("kiosk");
  });

  it("renders Switch to Voice Mode button inside TestModePanel when callback is provided", () => {
    const html = renderToStaticMarkup(
      createElement(TestModePanel, {
        samples: [],
        onSubmit: () => {},
        onSwitchToVoice: () => {},
      }),
    );
    expect(html).toContain("Switch to Voice Mode / Retry Mic");
  });
});
