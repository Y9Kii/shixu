import { screen } from "@testing-library/react";
import type { UserEvent } from "@testing-library/user-event";

export async function chooseRecordingMode(
  user: UserEvent,
  label: "食物与份量" | "整道菜" | "包装食品",
): Promise<void> {
  const picker = screen.queryByRole("heading", { name: "这餐怎么记？" });
  if (picker) await user.click(screen.getByRole("button", { name: new RegExp(label) }));
}
