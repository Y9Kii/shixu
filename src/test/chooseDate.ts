import { screen } from "@testing-library/react";
import type { UserEvent } from "@testing-library/user-event";

export async function chooseDate(user: UserEvent, label: "查看日期" | "用餐日期", iso: string): Promise<void> {
  await user.click(screen.getByRole("button", { name: new RegExp(`^${label}，`) }));
  await user.click(screen.getByRole("button", { name: "选择其他日期" }));
  await user.click(screen.getByRole("button", { name: iso }));
}
