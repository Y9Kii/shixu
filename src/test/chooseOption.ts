import { fireEvent, screen, within } from "@testing-library/react";
import { expect } from "vitest";
/** Open the product's real disclosure before exercising its advanced fields. */
export function openFoodDetails(root: HTMLElement = document.body): void {
  const edit = within(root).queryByRole("button", { name: "修改" });
  if (edit) {
    fireEvent.click(within(root).getByText("食物依据"));
    fireEvent.click(within(root).getByRole("button", { name: "编辑整餐标注" }));
  }
  root.querySelectorAll<HTMLButtonElement>('.ingredient-details-toggle[aria-expanded="false"]').forEach(button => fireEvent.click(button));
}
export function chooseElementOption(trigger: HTMLElement, value: string): void {
  const hiddenRow = trigger.closest<HTMLElement>('.food-row-details[hidden]');
  if (hiddenRow) {
    const disclosure = [...trigger.ownerDocument.querySelectorAll<HTMLButtonElement>('.ingredient-details-toggle')]
      .find(button => button.getAttribute('aria-controls') === hiddenRow.id);
    if (!hiddenRow.id || !disclosure)
      throw new Error(`Disclosure for hidden food details ${hiddenRow.id || '(missing id)'} not found`);
    fireEvent.click(disclosure);
  }
  fireEvent.click(trigger);
  const listbox = screen.getByRole("listbox");
  const option = within(listbox)
    .getAllByRole("option")
    .find((option) => option.dataset.value === value);
  if (!option)
    throw new Error(
      `Option ${value} missing in ${trigger.getAttribute("aria-label")}`,
    );
  fireEvent.click(option);
}
export function chooseOption(label: string, value: string, index = 0): void {
  chooseElementOption(
    screen.getAllByRole("combobox", { name: label })[index],
    value,
  );
}
/** Verify the real selected menu option, including empty-string decisions. */
export function expectSelectedOption(
  trigger: HTMLElement,
  value: string,
): void {
  fireEvent.click(trigger);
  const option = within(screen.getByRole("listbox"))
    .getAllByRole("option")
    .find((option) => option.dataset.value === value);
  expect(option).toHaveAttribute("aria-selected", "true");
  expect(trigger).toHaveTextContent(
    option!.querySelector("span")!.textContent!,
  );
  fireEvent.keyDown(option!, { key: "Escape" });
}
