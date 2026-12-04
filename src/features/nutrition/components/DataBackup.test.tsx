import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { inputWithFacts, memoryStorage } from "../../../test/fixtures";
import { createLocalRepository } from "../data/localRepository";
import { createLocalBackup } from "../data/localBackup";
import { DataBackup } from "./DataBackup";

afterEach(() => vi.restoreAllMocks());
async function file() {
  const source = memoryStorage();
  await createLocalRepository(source).create(inputWithFacts({ energy: 101.123, protein: 0 }), "source");
  return new File([await createLocalBackup(source).exportFile()], "测试备份.json", { type: "application/json" });
}
async function select(backupFile: File) {
  fireEvent.change(screen.getByLabelText("选择食序备份"), { target: { files: [backupFile] } });
  await screen.findByText(/备份预览/);
}
it("previews without writing, cancellation preserves storage, confirmation restores real persisted records", async () => {
  const target = memoryStorage();
  render(<DataBackup backup={createLocalBackup(target)} onRestored={async () => {}} />);
  await select(await file());
  expect(target.getItem("shixu.development.v1")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "恢复餐食与资料目标" }));
  const dialog = await screen.findByRole("dialog");
  fireEvent.click(within(dialog).getByRole("button", { name: "取消" }));
  expect(target.getItem("shixu.development.v1")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "恢复餐食与资料目标" }));
  fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "确认恢复" }));
  await screen.findByText("餐食与资料目标已恢复。重复记录不会再次计入。");
  expect((await createLocalRepository(target).load()).records[0].consumed.energy.value).toBe(101.123);
});
it("does not report success on a failed write and supports retry without losing preview", async () => {
  const target = memoryStorage();
  let fail = true;
  render(<DataBackup backup={createLocalBackup({ getItem: target.getItem, setItem: (key, value) => { if (fail) throw new Error("quota"); target.setItem(key, value); } })} onRestored={async () => {}} />);
  await select(await file());
  fireEvent.click(screen.getByRole("button", { name: "恢复餐食与资料目标" }));
  fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "确认恢复" }));
  expect(await screen.findByRole("alert")).toHaveTextContent(/恢复失败/);
  expect(target.getItem("shixu.development.v1")).toBeNull();
  expect(screen.queryByText(/餐食与资料目标已恢复/)).not.toBeInTheDocument();
  fail = false;
  fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "确认恢复" }));
  await screen.findByText("餐食与资料目标已恢复。重复记录不会再次计入。");
});
it("blocks restoring while settings have unsaved edits and allows exporting saved data", async () => {
  render(<DataBackup backup={createLocalBackup(memoryStorage())} onRestored={async () => {}} settingsDirty />);
  await select(await file());
  expect(screen.getByRole("button", { name: "恢复餐食与资料目标" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "下载本机备份" })).toBeEnabled();
  expect(screen.getByText(/先保存.*资料或目标/)).toBeVisible();
});
it("reports malformed file without showing a restore confirmation or touching old data", async () => {
  const target = memoryStorage();
  await createLocalRepository(target).setTarget(1800);
  const before = target.getItem("shixu.development.v1");
  render(<DataBackup backup={createLocalBackup(target)} onRestored={async () => {}} />);
  fireEvent.change(screen.getByLabelText("选择食序备份"), { target: { files: [new File(["broken"], "坏文件.json")] } });
  expect(await screen.findByRole("alert")).toHaveTextContent(/JSON/);
  expect(screen.queryByRole("button", { name: "恢复餐食与资料目标" })).not.toBeInTheDocument();
  expect(target.getItem("shixu.development.v1")).toBe(before);
});
it("downloads a real JSON backup payload containing only saved data", async () => {
  const target = memoryStorage();
  await createLocalRepository(target).create(inputWithFacts({ energy: 123.456 }), "download");
  let downloaded: Blob | undefined;
  Object.defineProperty(URL, "createObjectURL", { configurable: true, value: vi.fn((blob: Blob) => { downloaded = blob; return "blob:synthetic-download"; }) });
  Object.defineProperty(URL, "revokeObjectURL", { configurable: true, value: vi.fn() });
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
  render(<DataBackup backup={createLocalBackup(target)} onRestored={async () => {}} />);
  fireEvent.click(screen.getByRole("button", { name: "下载本机备份" }));
  await waitFor(() => expect(downloaded).toBeDefined());
  const text = await new Promise<string>((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result)); reader.onerror = reject; reader.readAsText(downloaded!); });
  const recovery = memoryStorage(), backup = createLocalBackup(recovery);
  await backup.restore(await backup.preview(text), "meals");
  expect((await createLocalRepository(recovery).load()).records[0].consumed.energy.value).toBe(123.456);
});
