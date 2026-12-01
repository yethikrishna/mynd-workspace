import ViewIcon from "@hugeicons/core-free-icons/ViewIcon";
import { HugeiconsIcon } from "@hugeicons/react";

export function FocusMark({ size = 16 }: { size?: number }) {
  return (
    <HugeiconsIcon
      icon={ViewIcon}
      size={size}
      strokeWidth={1.5}
      absoluteStrokeWidth
      aria-hidden="true"
      focusable="false"
    />
  );
}
