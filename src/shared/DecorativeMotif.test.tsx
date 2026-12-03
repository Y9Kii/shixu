import { fireEvent, render, screen } from "@testing-library/react";
import { expect, test } from "vitest";
import emptyMealsDark from "../assets/illustrations/empty-meals-dark.png";
import emptyMealsLight from "../assets/illustrations/empty-meals-light.png";
import { DecorativeMotif, EmptyMealsIllustration } from "./DecorativeMotif";

test("renders decorative motifs outside the accessibility tree", () => {
  const { container } = render(<DecorativeMotif name="rice" />);
  expect(container.firstElementChild).toHaveAttribute("aria-hidden", "true");
  expect(screen.queryByRole("img")).not.toBeInTheDocument();
});

test("renders both theme variants as decorative images", () => {
  const { container } = render(<EmptyMealsIllustration />);
  const images = [...container.querySelectorAll("img")];
  expect(images.map((image) => image.getAttribute("src"))).toEqual([emptyMealsLight, emptyMealsDark]);
  for (const image of images) {
    expect(image).toHaveAttribute("alt", "");
    expect(image).toHaveAttribute("aria-hidden", "true");
  }
  expect(screen.queryByRole("img")).not.toBeInTheDocument();
});

test.each([0, 1])("removes a failed theme variant independently (image %i)", (firstFailure) => {
  const { container } = render(
    <>
      <span>今天还没有记录</span>
      <EmptyMealsIllustration />
    </>,
  );
  const images = container.querySelectorAll("img");
  const failed = images[firstFailure];
  const remaining = images[1 - firstFailure];

  fireEvent.error(failed);
  expect(failed).not.toBeInTheDocument();
  expect(remaining).toBeInTheDocument();
  expect(screen.getByText("今天还没有记录")).toBeVisible();

  fireEvent.error(remaining);
  expect(container.querySelector("img")).not.toBeInTheDocument();
  expect(screen.getByText("今天还没有记录")).toBeVisible();
});
