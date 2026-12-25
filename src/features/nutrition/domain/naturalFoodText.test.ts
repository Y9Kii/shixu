import { describe, expect, it } from 'vitest';
import { parseFoodText } from './foodParser';
import { calculateFoodItem } from './foodCalculation';
import { validateFoodItem } from './foodValidation';
describe('有限日常描述整理', () => {
  it('将单一食品后的份量关联本人描述，不制造第三个食物或克重', () => {
    const parsed = parseFoodText('中午自己做了番茄炒蛋，吃了半盘，还有一碗米饭');
    expect(parsed.items.map(item => item.name)).toEqual(['番茄炒蛋', '米饭']);
    expect(parsed.items.map(item => item.portionText)).toEqual(['半盘', '一碗']);
    expect(parsed.items.map(item => item.quantity.amount)).toEqual([null, null]);
    expect(parsed.items[0].rawText).toContain('吃了半盘');
    expect(calculateFoodItem(parsed.items[1]).nutrients.energy.value).toBeNull();
  });
  it('不把两个食品后的一半任意分配或制造新食品', () => {
    const parsed = parseFoodText('番茄炒蛋和米饭，吃了一半');
    expect(parsed.items.map(item => item.name)).toEqual(['番茄炒蛋', '米饭']);
    expect(parsed.items.map(item => item.portionText)).toEqual([undefined, undefined]);
    expect(parsed.notes).toEqual(['吃了一半']);
  });
  it('单独份量只有未决说明，可供简记保存', () => {
    const parsed = parseFoodText('吃了半盘');
    expect(parsed.items).toEqual([]);
    expect(parsed.notes).toEqual(['吃了半盘']);
  });
  it('叙述前缀与双菜连接组合仍拆成两菜，整餐一半保留未决原话', () => {
    const parsed = parseFoodText('中午吃了番茄炒蛋和米饭，吃了一半');
    expect(parsed.items.map(item => item.name)).toEqual(['番茄炒蛋', '米饭']);
    expect(parsed.items.map(item => item.portionText)).toEqual([undefined, undefined]);
    expect(parsed.notes).toEqual(['吃了一半']);
    expect(parsed.items.map(item => item.rawText).join('')).toBe('中午吃了番茄炒蛋和米饭');
  });
  it('不能拆分的潜在双菜也不因只有一个条目而绑定整餐份量', () => {
    const parsed = parseFoodText('糖醋排骨和米饭，吃了一半');
    expect(parsed.items[0].portionText).toBeUndefined();
    expect(parsed.notes).toEqual(['吃了一半']);
  });
  it('保留营养片段待归属，不能吃进食物名字或份量', () => {
    const parsed = parseFoodText('晚饭吃了半碗米饭，蛋白质10g');
    expect(parsed.items.map(item => item.name)).toEqual(['米饭', '蛋白质']);
    expect(parsed.items[0].portionText).toBe('半碗');
    expect(parsed.items[1].attribution).toBe('pending');
    expect(parsed.items[1].manual.protein?.value).toBe(10);
  });
  it('不拆食品名字内的和，也不把不明确的数量赋给多道菜', () => {
    expect(parseFoodText('和风沙拉').items[0].name).toBe('和风沙拉');
    const parsed = parseFoodText('番茄炒蛋，米饭，吃了半盘');
    expect(parsed.items).toHaveLength(2);
    expect(parsed.notes).toEqual(['吃了半盘']);
  });
  it('只在全部片段都有有限证据时拆分三项并列食物', () => {
    expect(parseFoodText('米饭和鸡蛋和红薯').items.map(item => item.name)).toEqual([
      '米饭',
      '鸡蛋',
      '红薯',
    ]);
    expect(parseFoodText('和风沙拉').items.map(item => item.name)).toEqual(['和风沙拉']);
    expect(parseFoodText('米饭和糖醋排骨和红薯').items.map(item => item.name)).toEqual([
      '米饭和糖醋排骨和红薯',
    ]);
  });
  it('保存的份量文字可通过验证，非法类型应被拒绝', () => {
    const food = parseFoodText('一碗米饭').items[0];
    expect(() => validateFoodItem(food)).not.toThrow();
    expect(() => validateFoodItem({ ...food, portionText: 100 })).toThrow();
  });
});
