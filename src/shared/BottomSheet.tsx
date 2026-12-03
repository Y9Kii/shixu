import type { ReactPortal } from "react";
import { useOverlaySurface, type OverlaySurfaceProps } from "./OverlaySurface";

export type BottomSheetProps = Omit<OverlaySurfaceProps, "variant">;

export function BottomSheet({ closeLabel = "完成", ...props }: BottomSheetProps): ReactPortal | null {
  return useOverlaySurface({ ...props, variant: "sheet", closeLabel });
}
