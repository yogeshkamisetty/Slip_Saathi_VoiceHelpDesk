import { SlipPrintView, type SlipPrintPrivacyMode } from "../features/customer/SlipPrintView";
import type { Lang, SlipData } from "../types";

export interface SlipPrintProps {
  data: SlipData;
  lang?: Lang;
  initialMode?: SlipPrintPrivacyMode;
  showControls?: boolean;
  panReminder?: boolean;
  onPrintClick?: () => void;
}

export function SlipPrint({
  data,
  lang,
  initialMode = "qr-masked",
  showControls = false,
  panReminder = false,
  onPrintClick,
}: SlipPrintProps) {
  return (
    <SlipPrintView
      data={data}
      lang={lang}
      initialMode={initialMode}
      showControls={showControls}
      panReminder={panReminder}
      onPrintClick={onPrintClick}
    />
  );
}
