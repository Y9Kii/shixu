import { beforeEach, expect, test } from 'vitest';
import { render, screen, fireEvent, within, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { FitnessApp } from '../../app/FitnessApp';
import { createLocalRepository } from './data/localRepository';
import { memoryStorage } from '../../test/fixtures';
import { chooseElementOption, openFoodDetails, expectSelectedOption } from '../../test/chooseOption';
import { chooseRecordingMode } from '../../test/chooseRecordingMode';
import { newMealInput, newFact } from './domain/defaults';
import { newFoodItem } from './domain/food';
import { newRecipe } from './domain/recipe';
import appStyles from '../../styles/app.css?raw';
import recordingStyles from './components/mealRecording.css?raw';

beforeEach(() => { window.history.replaceState(null, '', '#today'); localStorage.clear(); });
async function start() {
  const repository = createLocalRepository(memoryStorage());
  const user = userEvent.setup();
  const view = render(<FitnessApp repository={repository} today="2026-10-30" />);
  await user.click(await screen.findByRole('button', { name: '记一餐' }));
  return { repository, user, ...view };
}
test('new recording chooses a mode before any form is rendered', async () => {
  const { user } = await start();
  expect(screen.getByRole('heading', { name: '这餐怎么记？' })).toBeInTheDocument();
  expect(screen.queryByLabelText('食物与数量')).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: '确认记录' })).not.toBeInTheDocument();
  await chooseRecordingMode(user, '食物与份量');
  expect(screen.getByRole('heading', { name: '食物与份量' })).toBeVisible();
  expect(screen.getByLabelText('食物与数量')).toHaveFocus();
  expect(screen.queryByRole('button', { name: '录包装' })).not.toBeInTheDocument();
  expect(screen.queryByText('更多记录方式')).not.toBeInTheDocument();
});
test('food start offers organization, favorites, and meal metadata before review controls', async () => {
  const { user } = await start();
  await chooseRecordingMode(user, '食物与份量');
  expect(screen.getByLabelText('食物与数量')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: '整理食物' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: '从常吃选择' })).toBeInTheDocument();
  expect(screen.getByText(/2026-10-30 · 午餐/)).toBeVisible();
  expect(screen.queryByText('本次摄入预览')).not.toBeInTheDocument();
  expect(screen.queryByText(/供能明细/)).not.toBeInTheDocument();
  expect(screen.queryByRole('heading', { name: '核对食物' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: '整餐标注' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: '手动添加食物' })).not.toBeInTheDocument();
});
test('returning to the same mode restores the draft and replacing or leaving it requires confirmation', async () => {
  const { user } = await start();
  await chooseRecordingMode(user, '食物与份量');
  await user.type(screen.getByLabelText('食物与数量'), '苹果 200g');
  await user.click(screen.getByRole('button', { name: '返回记录方式' }));
  expect(screen.getByRole('heading', { name: '这餐怎么记？' })).toBeVisible();
  expect(screen.queryByLabelText('食物与数量')).not.toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: '返回饮食' }));
  const unsavedDialog = { name: '放弃尚未保存的修改？' };
  await user.click(within(screen.getByRole('dialog', unsavedDialog)).getByRole('button', { name: '继续编辑' }));
  await chooseRecordingMode(user, '食物与份量');
  expect(screen.getByLabelText('食物与数量')).toHaveValue('苹果 200g');

  await user.click(screen.getByRole('button', { name: '返回记录方式' }));
  await chooseRecordingMode(user, '整道菜');
  const replacementDialog = screen.getByRole('dialog', { name: '切换记录方式？' });
  await user.click(within(replacementDialog).getByRole('button', { name: '保留当前草稿' }));
  await chooseRecordingMode(user, '食物与份量');
  expect(screen.getByLabelText('食物与数量')).toHaveValue('苹果 200g');
  await user.click(screen.getByRole('button', { name: '取消记餐' }));
  expect(screen.getByRole('dialog', unsavedDialog)).toBeVisible();
});
test('returning to a dish restores ingredient text before it is organized', async () => {
  const { user } = await start();
  await chooseRecordingMode(user, '整道菜');
  await user.click(screen.getByRole('button', { name: /按食物详细计算/ }));
  await user.click(screen.getByText('批量填写配料'));
  await user.type(screen.getByLabelText('快速输入配料'), '番茄200g');

  await user.click(screen.getByRole('button', { name: '返回整道菜方式' }));
  await user.click(screen.getByRole('button', { name: /按食物详细计算/ }));
  await user.click(screen.getByText('批量填写配料'));

  expect(screen.getByLabelText('快速输入配料')).toHaveValue('番茄200g');
  expect(screen.getByLabelText('食物名称')).toHaveValue('待命名原料');
});
test('switching away after clearing entered food text needs no replacement confirmation', async () => {
  const { user } = await start();
  await chooseRecordingMode(user, '食物与份量');
  const foodText = screen.getByLabelText('食物与数量');
  await user.type(foodText, '苹果');
  await user.clear(foodText);
  await user.click(screen.getByRole('button', { name: '返回记录方式' }));
  await chooseRecordingMode(user, '整道菜');

  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: /按菜名估算/ })).toBeVisible();
});
test('focuses an invalid detailed dish name when a mode switch reopens the draft', async () => {
  const { user } = await start();
  await chooseRecordingMode(user, '整道菜');
  await user.click(screen.getByRole('button', { name: /按食物详细计算/ }));
  await user.clear(screen.getByRole('textbox', { name: '菜名' }));
  await user.click(screen.getByRole('button', { name: '返回整道菜方式' }));
  await user.click(screen.getByRole('button', { name: '返回记录方式' }));
  await chooseRecordingMode(user, '食物与份量');

  expect(screen.getByRole('heading', { name: '整道菜' })).toBeVisible();
  expect(screen.getByRole('alert')).toHaveTextContent('请填写食物名称');
  const dishName = screen.getByRole('textbox', { name: '菜名' });
  expect(dishName).toHaveValue('');
  await waitFor(() => expect(dishName).toHaveFocus());
});
test.each([
  { field: '本人食用份数', value: '', message: '请填写本人食用量' },
  { field: '整锅总份数', value: '8x', message: '整锅成品量：请输入完整的非负数字' },
])('focuses the invalid custom recipe field $field when a mode switch reopens the draft', async ({ field, value, message }) => {
  const { user } = await start();
  await chooseRecordingMode(user, '整道菜');
  await user.click(screen.getByRole('button', { name: /按食物详细计算/ }));
  chooseElementOption(screen.getByRole('combobox', { name: '本人份额' }), 'custom');
  const portion = screen.getByRole('textbox', { name: field });
  await user.clear(portion);
  if (value) await user.type(portion, value);
  await user.click(screen.getByRole('button', { name: '返回整道菜方式' }));
  await user.click(screen.getByRole('button', { name: '返回记录方式' }));
  await chooseRecordingMode(user, '食物与份量');

  expect(screen.getByRole('heading', { name: '整道菜' })).toBeVisible();
  expect(screen.getByRole('alert')).toHaveTextContent(message);
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  const reopenedPortion = screen.getByRole('textbox', { name: field });
  expect(reopenedPortion).toHaveValue(value);
  await waitFor(() => expect(reopenedPortion).toHaveFocus());
});
test('protects a retained whole-meal amount after selecting the consumed basis', async () => {
  const { user } = await start();
  await chooseRecordingMode(user, '食物与份量');
  await user.click(screen.getByRole('button', { name: '整理食物' }));
  await user.click(screen.getByRole('button', { name: '整餐标注' }));
  const basis = screen.getByRole('combobox', { name: '数值对应' });
  chooseElementOption(basis, 'per100g');
  await user.type(screen.getByRole('textbox', { name: '实际食用量' }), '200');
  chooseElementOption(basis, 'consumed');
  expect(screen.queryByRole('textbox', { name: '实际食用量' })).not.toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: '返回记录方式' }));
  await chooseRecordingMode(user, '整道菜');

  const dialog = screen.getByRole('dialog', { name: '切换记录方式？' });
  await user.click(within(dialog).getByRole('button', { name: '保留当前草稿' }));
  await chooseRecordingMode(user, '食物与份量');
  chooseElementOption(screen.getByRole('combobox', { name: '数值对应' }), 'per100g');
  expect(screen.getByRole('textbox', { name: '实际食用量' })).toHaveValue('200');
});
test.each([
  { label: '填写来源', changed: 'label', defaultValue: 'manual' },
  { label: '热量单位', changed: 'kJ', defaultValue: 'kcal' },
])('protects changed $label and allows switching once the default is restored', async ({ label, changed, defaultValue }) => {
  const { user } = await start();
  await chooseRecordingMode(user, '食物与份量');
  await user.click(screen.getByRole('button', { name: '整理食物' }));
  await user.click(screen.getByRole('button', { name: '整餐标注' }));
  chooseElementOption(screen.getByRole('combobox', { name: label }), changed);
  await user.click(screen.getByRole('button', { name: '返回记录方式' }));
  await chooseRecordingMode(user, '整道菜');

  const dialog = screen.getByRole('dialog', { name: '切换记录方式？' });
  await user.click(within(dialog).getByRole('button', { name: '保留当前草稿' }));
  await chooseRecordingMode(user, '食物与份量');
  const setting = screen.getByRole('combobox', { name: label });
  expectSelectedOption(setting, changed);
  chooseElementOption(setting, defaultValue);
  await user.click(screen.getByRole('button', { name: '返回记录方式' }));
  await chooseRecordingMode(user, '整道菜');

  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(screen.getByRole('heading', { name: '整道菜' })).toBeVisible();
});
test('protects an added whole-meal nutrient field before its value is entered', async () => {
  const { user } = await start();
  await chooseRecordingMode(user, '食物与份量');
  await user.click(screen.getByRole('button', { name: '整理食物' }));
  await user.click(screen.getByRole('button', { name: '整餐标注' }));
  chooseElementOption(screen.getByRole('combobox', { name: '维生素种类' }), 'vitamin:c');
  await user.click(screen.getByRole('button', { name: '添加维生素' }));
  expect(screen.getByRole('textbox', { name: '维生素 C数值' })).toHaveValue('');
  await user.click(screen.getByRole('button', { name: '返回记录方式' }));
  await chooseRecordingMode(user, '整道菜');

  const dialog = screen.getByRole('dialog', { name: '切换记录方式？' });
  await user.click(within(dialog).getByRole('button', { name: '替换草稿' }));
  expect(screen.getByRole('heading', { name: '整道菜' })).toBeVisible();
  await user.click(screen.getByRole('button', { name: /按食物详细计算/ }));
  await user.click(screen.getByRole('button', { name: '整餐标注' }));
  expect(screen.queryByRole('textbox', { name: '维生素 C数值' })).not.toBeInTheDocument();
});
test('a single food result has one in-flow submit action', async () => {
  render(<style>{appStyles + recordingStyles}</style>);
  const { user } = await start();
  await chooseRecordingMode(user, '食物与份量');
  fireEvent.change(screen.getByLabelText('食物与数量'), { target: { value: '苹果200g' } });
  await user.click(screen.getByRole('button', { name: '整理食物' }));
  const confirm = screen.getByRole('button', { name: '确认记录' });
  expect(confirm).toHaveAttribute('type', 'submit');
  expect(confirm.closest('form')).toContainElement(screen.getByRole('button', { name: '修改' }));
  expect(confirm.parentElement).toContainElement(screen.getByRole('button', { name: '取消记餐' }));
  for (let node: HTMLElement | null = confirm; node; node = node.parentElement) {
    expect(['sticky', 'fixed']).not.toContain(getComputedStyle(node).position);
  }
});
test('removing the last reviewed food keeps manual entry available', async () => {
  const { user } = await start();
  await chooseRecordingMode(user, '食物与份量');
  fireEvent.change(screen.getByLabelText('食物与数量'), { target: { value: '苹果200g' } });
  await user.click(screen.getByRole('button', { name: '整理食物' }));
  await user.click(screen.getByRole('button', { name: '修改' }));
  const edit = within(screen.getByRole('dialog', { name: '修改食物' }));
  expect(edit.getByLabelText('食物名称')).toHaveValue('苹果');
  await user.click(edit.getByRole('button', { name: '移除食物 1' }));

  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(screen.getByLabelText('食物与数量')).toHaveValue('苹果200g');
  expect(screen.queryByLabelText('食物名称')).not.toBeInTheDocument();
  const add = screen.getByRole('button', { name: '手动添加食物' });
  await user.click(screen.getByRole('button', { name: '整餐标注' }));
  expect(screen.getByRole('textbox', { name: '餐名' })).toBeVisible();
  expect(screen.queryByLabelText('食物名称')).not.toBeInTheDocument();
  await user.click(add);
  expect(screen.getByLabelText('食物名称')).toHaveValue('待命名食物');
});
test('leaving an untouched package editor needs no name or replacement confirmation', async () => {
  const { user } = await start();
  await chooseRecordingMode(user, '包装食品');
  expect(screen.getByLabelText('包装食品名称')).toHaveValue('');
  await user.click(screen.getByRole('button', { name: '返回记录方式' }));
  await chooseRecordingMode(user, '整道菜');
  expect(screen.getByRole('button', { name: /按菜名估算/ })).toBeVisible();
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});
test.each([false, true])('a replacement empty package can be left directly until touched (prior row edited: %s)', async priorEdited => {
  const { user, repository } = await start();
  async function replaceEmptyForm() {
    await chooseRecordingMode(user, '包装食品');
    if (priorEdited) await user.type(screen.getByLabelText('包装食品名称'), '待移除');
    await user.click(screen.getByRole('button', { name: '移除包装食品 1' }));
    await user.click(screen.getByRole('button', { name: '添加包装食品' }));
  }
  await replaceEmptyForm();
  await user.click(screen.getByRole('button', { name: '返回记录方式' }));
  await chooseRecordingMode(user, '整道菜');
  expect(screen.getByRole('button', { name: /按菜名估算/ })).toBeVisible();
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: '返回记录方式' }));
  await replaceEmptyForm();
  const name = screen.getByLabelText('包装食品名称');
  await user.type(name, '酸奶');
  await user.clear(name);
  await user.click(screen.getByRole('button', { name: '返回记录方式' }));
  await chooseRecordingMode(user, '整道菜');
  expect(screen.getByRole('alert')).toHaveTextContent('请填写食物名称');
  const restoredName = screen.getByLabelText('包装食品名称');
  await waitFor(() => expect(restoredName).toHaveFocus());
  await user.type(restoredName, '酸奶');
  await user.click(screen.getByRole('button', { name: '返回记录方式' }));
  await chooseRecordingMode(user, '整道菜');
  expect(screen.getByRole('dialog')).toBeVisible();
  expect((await repository.load()).records).toHaveLength(0);
});
test('the original natural sentence saves only foods and keeps stated portions across reload', async () => {
  const { repository, user, unmount } = await start();
  await chooseRecordingMode(user, '食物与份量');
  fireEvent.change(screen.getByLabelText('食物与数量'), { target: { value: '中午自己做了番茄炒蛋，吃了半盘，还有一碗米饭' } });
  await user.click(screen.getByRole('button', { name: '整理食物' }));
  expect(screen.getAllByLabelText('食物名称').map(node => (node as HTMLInputElement).value)).toEqual(['番茄炒蛋', '米饭']);
  expect(screen.queryByRole('button', { name: '拆成食材' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'AI 辅助拆菜' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: '按包装补充' })).not.toBeInTheDocument();
  expect(screen.getByText('半盘')).toBeInTheDocument();
  expect(screen.getByText('一碗')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: '确认记录' }));
  await screen.findByTestId('energy-total');
  const record = (await repository.load()).records[0];
  expect(record.input.items?.map(item => item.quantity.amount)).toEqual([null, null]);
  unmount();
  render(<FitnessApp repository={repository} today="2026-10-30" />);
  await user.click(await screen.findByRole('button', { name: '午餐的更多操作' }));
  await user.click(screen.getByRole('button', { name: '编辑记录' }));
  expect(screen.getByText('半盘')).toBeInTheDocument();
  expect(screen.getByText('一碗')).toBeInTheDocument();
});
test('a standalone portion remains a saveable note without fake food or invented intake', async () => {
  const { repository, user } = await start();
  await chooseRecordingMode(user, '食物与份量');
  fireEvent.change(screen.getByLabelText('食物与数量'), { target: { value: '吃了半盘' } });
  await user.click(screen.getByRole('button', { name: '整理食物' }));
  expect(screen.queryByLabelText('食物名称')).not.toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: '确认记录' }));
  await screen.findByTestId('energy-total');
  const record = (await repository.load()).records[0];
  expect(record.input.rawText).toBe('吃了半盘');
  expect(record.input.items).toEqual([]);
  expect(record.consumed.energy.value).toBeNull();
});
test('package recording is direct, has no consumed default and saves the scaled intake', async () => {
  const { repository, user } = await start();
  await chooseRecordingMode(user, '包装食品');
  const form = screen.getByRole('group', { name: '包装食品 1' });
  expect(screen.getByText('手动填写包装信息')).toBeVisible();
  expect(screen.queryByText(/拍摄营养成分表/)).not.toBeInTheDocument();
  expect(screen.queryByText('上传包装图片')).not.toBeInTheDocument();
  expect(screen.queryByText('本次摄入待补')).not.toBeInTheDocument();
  expect(screen.queryByText('本次摄入预览')).not.toBeInTheDocument();
  await user.type(within(form).getByLabelText('包装食品名称'), '燕麦棒');
  expect(within(form).getByText(/本次摄入$/, { selector: 'span' })).toBeVisible();
  fireEvent.change(within(form).getByLabelText('包装能量'), { target: { value: '80' } });
  expect(within(form).queryByRole('combobox', { name: '填写来源' })).not.toBeInTheDocument();
  expect(within(form).getByText('本次摄入待补')).toBeInTheDocument();
  chooseElementOption(within(form).getByRole('combobox', { name: '包装标注基准' }), 'per100g');
  fireEvent.change(within(form).getByLabelText('本次食用数量'), { target: { value: '50' } });
  expect(within(form).getByText('40 kcal')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: '确认记录' }));
  await screen.findByTestId('energy-total');
  const record = (await repository.load()).records[0];
  expect(record.consumed.energy.value).toBe(40);
  expect(record.input.items?.[0].label?.nutrients.energy?.value).toBe(80);
});
test.each(['编辑记录', '再记一次'])('additional packages preserve package mode through %s', async action => {
  const { repository, user } = await start();
  await chooseRecordingMode(user, '包装食品');
  const first = within(screen.getByRole('group', { name: '包装食品 1' }));
  fireEvent.change(first.getByLabelText('包装食品名称'), { target: { value: '酸奶' } });
  await user.click(screen.getByRole('button', { name: '添加包装食品' }));
  const second = within(screen.getByRole('group', { name: '包装食品 2' }));
  expect(first.getByLabelText('包装食品名称')).toHaveValue('酸奶');
  expect(second.getByLabelText('包装食品名称')).toHaveValue('');
  expect(second.queryByRole('status')).not.toBeInTheDocument();
  await user.type(second.getByLabelText('包装食品名称'), '燕麦棒');
  await user.click(screen.getByRole('button', { name: '确认记录' }));
  await screen.findByTestId('energy-total');
  const [record] = (await repository.load()).records;
  expect(record.input.items?.map(item => item.name)).toEqual(['酸奶', '燕麦棒']);
  await user.click(screen.getByRole('button', { name: '午餐的更多操作' }));
  await user.click(screen.getByRole('button', { name: action }));
  expect(screen.getByRole('heading', { name: '包装食品' })).toBeVisible();
  expect(screen.queryByText('此记录包含多种录入方式，将按原样编辑。')).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: '添加包装食品' })).toBeVisible();
  expect(screen.getAllByLabelText('包装食品名称').map(node => (node as HTMLInputElement).value)).toEqual(['酸奶', '燕麦棒']);
});
test('ambiguous portions survive save and editing without assigning them to either food', async () => {
  const { repository, user } = await start();
  await chooseRecordingMode(user, '食物与份量');
  fireEvent.change(screen.getByLabelText('食物与数量'), { target: { value: '番茄炒蛋和米饭，吃了一半' } });
  await user.click(screen.getByRole('button', { name: '整理食物' }));
  expect(screen.getAllByLabelText('食物名称').map(node => (node as HTMLInputElement).value)).toEqual(['番茄炒蛋', '米饭']);
  await user.click(screen.getByRole('button', { name: '确认记录' }));
  await screen.findByTestId('energy-total');
  const record = (await repository.load()).records[0];
  expect(record.input).toMatchObject({ inputNotes: ['吃了一半'] });
  expect(record.input.items?.every(item => item.quantity.amount === null)).toBe(true);
  await user.click(screen.getByRole('button', { name: '午餐的更多操作' }));
  await user.click(screen.getByRole('button', { name: '编辑记录' }));
  expect(screen.getByText(/^已保留说明：吃了一半/)).toBeInTheDocument();
});
test('blank input cannot be saved and a bad package number cannot be hidden by meal notes', async () => {
  const { repository, user } = await start();
  await chooseRecordingMode(user, '食物与份量');
  await user.click(screen.getByRole('button', { name: '确认记录' }));
  expect(screen.getByRole('alert')).toBeInTheDocument();
  expect((await repository.load()).records).toHaveLength(0);
  await user.click(screen.getByRole('button', { name: '返回记录方式' }));
  await chooseRecordingMode(user, '包装食品');
  fireEvent.change(screen.getByLabelText('包装食品名称'), { target: { value: '测试酸奶' } });
  fireEvent.change(screen.getByLabelText('包装能量'), { target: { value: '8x' } });
  await user.click(screen.getByRole('button', { name: '确认记录' }));
  expect(screen.getByRole('alert')).toBeInTheDocument();
  await waitFor(() => expect(screen.getByLabelText('包装能量')).toHaveFocus());
  await user.click(screen.getByRole('button', { name: '返回记录方式' }));
  await chooseRecordingMode(user, '整道菜');
  expect(screen.getByRole('heading', { name: '包装食品' })).toBeVisible();
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(screen.getByLabelText('包装能量')).toHaveValue('8x');
  expect((await repository.load()).records).toHaveLength(0);
});
test('a historical mixed meal keeps its foods and identity after editing', async () => {
  const repository = createLocalRepository(memoryStorage());
  const packaged = newFoodItem('酸奶');
  packaged.quantity = { amount: 100, unit: 'g' };
  packaged.label = {
    basis: { kind: 'per100g' }, entryMode: 'package',
    nutrients: { energy: { ...newFact('energy'), value: 80, source: 'label' } },
  };
  const input = { ...newMealInput('2026-10-30'), name: '午餐', items: [packaged, newFoodItem('米饭')] };
  const original = await repository.create(input, 'mixed');
  const user = userEvent.setup();
  render(<FitnessApp repository={repository} today="2026-10-30" />);
  await user.click(await screen.findByRole('button', { name: '午餐的更多操作' }));
  await user.click(screen.getByRole('button', { name: '编辑记录' }));
  expect(screen.getByText('此记录包含多种录入方式，将按原样编辑。')).toBeVisible();
  expect(screen.queryByRole('heading', { name: '这餐怎么记？' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: '返回记录方式' })).not.toBeInTheDocument();
  expect(screen.getByLabelText('食物名称')).toHaveValue('米饭');
  expect(within(screen.getByRole('group', { name: '包装食品 1' })).getByLabelText('包装能量')).toHaveValue('80');
  await user.click(screen.getByRole('button', { name: '确认记录' }));
  await screen.findByTestId('energy-total');
  const records = (await repository.load()).records;
  expect(records).toHaveLength(1);
  expect(records[0].id).toBe(original.id);
  expect(records[0].input.items?.map(item => item.name)).toEqual(['酸奶', '米饭']);
  expect(records[0].consumed.energy).toMatchObject({ value: 80, coverage: 'partial' });
});
test('editing another historical row preserves the unknown nutrition and original snapshot of an apple', async () => {
  const repository = createLocalRepository(memoryStorage());
  const apple = newFoodItem('苹果');
  apple.quantity = { amount: 200, unit: 'g' };
  const yogurt = newFoodItem('酸奶');
  yogurt.quantity = { amount: 100, unit: 'g' };
  yogurt.label = { entryMode: 'package', basis: { kind: 'per100g' },
    nutrients: { energy: { ...newFact('energy'), source: 'label', value: 70 } } };
  const original = await repository.create({ ...newMealInput('2026-10-30'), name: '午餐', items: [apple, yogurt] }, 'apple');
  const user = userEvent.setup();
  render(<FitnessApp repository={repository} today="2026-10-30" />);
  await user.click(await screen.findByRole('button', { name: '午餐的更多操作' }));
  await user.click(screen.getByRole('button', { name: '编辑记录' }));
  openFoodDetails();
  await user.click(screen.getByRole('button', { name: '补充营养标注' }));
  fireEvent.change(screen.getByLabelText('包装能量'), { target: { value: '80' } });
  await user.click(screen.getByRole('button', { name: '确认记录' }));
  await screen.findByTestId('energy-total');
  const records = (await repository.load()).records;
  expect(records).toHaveLength(1);
  expect(records[0].id).toBe(original.id);
  expect(records[0].input.items?.[0]).toEqual(apple);
  expect(records[0].input.items?.[1].label?.nutrients.energy?.value).toBe(80);
  expect(records[0].consumed.energy).toMatchObject({ value: 80, coverage: 'partial' });
});
test('a historical item with both a recipe and a package label retains both', async () => {
  const item = newFoodItem('炒蛋便当');
  item.recipe = { ...newRecipe(), ingredients: [newFoodItem('鸡蛋')] };
  item.label = { entryMode: 'package', basis: { kind: 'unspecified' }, nutrients: {} };
  const repository = createLocalRepository(memoryStorage());
  const original = await repository.create({ ...newMealInput('2026-10-30'), name: '午餐', items: [item] }, 'both');
  const user = userEvent.setup();
  render(<FitnessApp repository={repository} today="2026-10-30" />);
  await user.click(await screen.findByRole('button', { name: '午餐的更多操作' }));
  await user.click(screen.getByRole('button', { name: '编辑记录' }));
  expect(screen.getByText('此记录包含多种录入方式，将按原样编辑。')).toBeVisible();
  expect(screen.queryByRole('tablist')).not.toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: '确认记录' }));
  await screen.findByTestId('energy-total');
  const records = (await repository.load()).records;
  expect(records).toHaveLength(1);
  expect(records[0].id).toBe(original.id);
  expect(records[0].input.items?.[0]).toMatchObject({ id: item.id, recipe: item.recipe, label: item.label });
});
test('an unselected package basis can be saved as pending and resolved after reopening', async () => {
  const { repository, user } = await start();
  await chooseRecordingMode(user, '包装食品');
  fireEvent.change(screen.getByLabelText('包装食品名称'), { target: { value: '测试酸奶' } });
  fireEvent.change(screen.getByLabelText('包装能量'), { target: { value: '80' } });
  fireEvent.change(screen.getByLabelText('本次食用数量'), { target: { value: '50' } });
  await user.click(screen.getByRole('button', { name: '确认记录' }));
  await screen.findByTestId('energy-total');
  const original = (await repository.load()).records[0];
  expect(original.consumed.energy.value).toBeNull();
  expect(original.input.items?.[0].label?.basis.kind).toBe('unspecified');
  await user.click(screen.getByRole('button', { name: '午餐的更多操作' }));
  await user.click(screen.getByRole('button', { name: '编辑记录' }));
  expect(screen.getByRole('heading', { name: '包装食品' })).toBeVisible();
  expect(screen.queryByRole('heading', { name: '这餐怎么记？' })).not.toBeInTheDocument();
  expect(screen.getByLabelText('包装能量')).toHaveValue('80');
  chooseElementOption(screen.getByRole('combobox', { name: '包装标注基准' }), 'per100g');
  expect(screen.getByText('40 kcal', { selector: '.package-preview strong' })).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: '确认记录' }));
  await screen.findByTestId('energy-total');
  const records = (await repository.load()).records;
  expect(records).toHaveLength(1);
  expect(records[0].id).toBe(original.id);
  expect(records[0].consumed.energy.value).toBe(40);
});
test('invalid reference grams stay reachable before switching to package and can be corrected', async () => {
  const { repository, user } = await start();
  await chooseRecordingMode(user, '食物与份量');
  fireEvent.change(screen.getByLabelText('食物与数量'), { target: { value: '1个鸡蛋' } });
  await user.click(screen.getByRole('button', { name: '整理食物' }));
  openFoodDetails();
  chooseElementOption(screen.getByRole('combobox', { name: '营养参考来源' }), 'usda:173424');
  fireEvent.change(screen.getByLabelText('每单位可食部克重'), { target: { value: '8x' } });
  await user.click(screen.getByRole('button', { name: '返回记录方式' }));
  await chooseRecordingMode(user, '包装食品');
  expect(screen.queryByRole('group', { name: '包装食品 1' })).not.toBeInTheDocument();
  expect(screen.getByRole('alert')).toBeInTheDocument();
  await waitFor(() => expect(screen.getByLabelText('每单位可食部克重')).toHaveFocus());
  fireEvent.change(screen.getByLabelText('每单位可食部克重'), { target: { value: '50' } });
  await user.click(screen.getByRole('button', { name: '返回记录方式' }));
  await chooseRecordingMode(user, '包装食品');
  await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: '替换草稿' }));
  fireEvent.change(screen.getByLabelText('包装食品名称'), { target: { value: '测试酸奶' } });
  expect(screen.getByRole('group', { name: '包装食品 1' })).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: '确认记录' }));
  await screen.findByTestId('energy-total');
  expect((await repository.load()).records).toHaveLength(1);
});
test('cancel keeps an unsaved annotation and confirm replaces only the current draft', async () => {
  const { repository, user } = await start();
  await chooseRecordingMode(user, '食物与份量');
  fireEvent.change(screen.getByLabelText('食物与数量'), { target: { value: '50g酸奶' } });
  await user.click(screen.getByRole('button', { name: '整理食物' }));
  openFoodDetails();
  await user.click(screen.getByRole('button', { name: '补充营养标注' }));
  chooseElementOption(screen.getByRole('combobox', { name: '标注基准' }), 'per100g');
  fireEvent.change(screen.getByLabelText('热量，千卡'), { target: { value: '80' } });
  await user.click(screen.getByRole('button', { name: '返回记录方式' }));
  await chooseRecordingMode(user, '包装食品');
  await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: '保留当前草稿' }));
  expect(screen.getByRole('heading', { name: '这餐怎么记？' })).toBeVisible();
  expect(screen.queryByLabelText('食物名称')).not.toBeInTheDocument();
  await chooseRecordingMode(user, '食物与份量');
  expect(screen.getByLabelText('食物名称')).toHaveValue('酸奶');
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  openFoodDetails();
  expectSelectedOption(screen.getByRole('combobox', { name: '标注基准' }), 'per100g');
  expect(screen.getByLabelText('热量，千卡')).toHaveValue('80');
  await user.click(screen.getByRole('button', { name: '返回记录方式' }));
  await chooseRecordingMode(user, '包装食品');
  await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: '替换草稿' }));
  expect(screen.getByLabelText('包装能量')).toHaveValue('');
  expect(screen.getByLabelText('包装食品名称')).toHaveValue('');
  expect((await repository.load()).records).toHaveLength(0);
});
