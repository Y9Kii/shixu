import { render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import { DishCompose } from './DishCookbook';
import { newFoodItem } from '../domain/food';
import { itemDraft } from './foodEditorDraft';

it.each(['+100', '0x64', '-1', '1e309'])('marks %s as invalid before the same save validation rejects it', amount => {
  const row = { ...itemDraft(newFoodItem('合成测试菜')), amount };
  render(<DishCompose row={row} update={() => {}} dateControls={null} action={null} supplement={null} onManual={() => {}} />);
  expect(screen.getByLabelText('这份成品重量')).toHaveAttribute('aria-invalid', 'true');
  expect(screen.getByRole('alert')).toHaveTextContent('请输入零或正数');
  expect(screen.getByLabelText('这份成品重量')).toHaveAccessibleDescription(/请输入零或正数/);
});
it.each(['123.45', '0', ''])('keeps decimal, explicit zero and unknown weight %s editable', amount => {
  const row = { ...itemDraft(newFoodItem('合成测试菜')), amount };
  render(<DishCompose row={row} update={() => {}} dateControls={null} action={null} supplement={null} onManual={() => {}} />);
  expect(screen.getByLabelText('这份成品重量')).not.toHaveAttribute('aria-invalid');
  expect(screen.getByLabelText('这份成品重量')).toHaveValue(amount);
});
