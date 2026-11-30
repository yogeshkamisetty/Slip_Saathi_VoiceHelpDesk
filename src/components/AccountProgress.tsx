export interface AccountProgressProps {
  digits: string;
  expectedLength: number | null;
  masked: boolean;
}

export function AccountProgress({ digits, expectedLength, masked }: AccountProgressProps) {
  const cleanDigits = digits.replace(/\s+/g, "");
  const totalSlots =
    expectedLength !== null && expectedLength > 0
      ? Math.max(expectedLength, cleanDigits.length)
      : Math.max(4, Math.ceil((cleanDigits.length + 1) / 4) * 4);

  const groups: number[][] = [];
  for (let index = 0; index < totalSlots; index += 4) {
    const group: number[] = [];
    for (let offset = 0; offset < 4 && index + offset < totalSlots; offset += 1) {
      group.push(index + offset);
    }
    groups.push(group);
  }

  const ariaDescription = expectedLength
    ? `${cleanDigits.length} of ${expectedLength} digits entered`
    : `${cleanDigits.length} digits entered`;

  return (
    <div
      role="group"
      aria-label={ariaDescription}
      className="mx-auto flex max-w-5xl flex-wrap items-center justify-center gap-x-6 gap-y-4"
    >
      {groups.map((group, groupIndex) => (
        <div
          key={groupIndex}
          className="flex items-center gap-2 rounded-[20px] border border-[#E5E7EB] bg-white p-2.5"
        >
          {group.map((slotIndex) => {
            const rawChar = cleanDigits[slotIndex];
            const isFilled = Boolean(rawChar);
            const shouldMask = isFilled && masked && slotIndex < cleanDigits.length - 4;
            const displayChar = isFilled ? (shouldMask ? "X" : rawChar) : "•";

            return (
              <span
                key={slotIndex}
                aria-hidden="true"
                className={`flex min-h-[60px] min-w-[48px] items-center justify-center rounded-[12px] border-2 px-2 text-[28px] font-bold md:min-h-[68px] md:min-w-[56px] md:text-[32px] ${
                  isFilled
                    ? "border-[#0B3D91] bg-[#EFF6FF] text-[#111827]"
                    : "border-dashed border-[#4B5563] bg-[#FFFBF5] text-[#4B5563]"
                }`}
              >
                {displayChar}
              </span>
            );
          })}
        </div>
      ))}
    </div>
  );
}
