import { afterEach, expect, test, vi } from 'vitest';
import { render, screen, fireEvent, within, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { FitnessApp } from '../../app/FitnessApp';
import { createLocalRepository } from './data/localRepository';
import { memoryStorage } from '../../test/fixtures';
import { chooseRecordingMode } from '../../test/chooseRecordingMode';
import * as reader from './components/packageScanDraft';

const image='data:image/png;base64,private-sample';
const cell=(value?:string,unit:'kJ'|'g'='g'):reader.ReviewCell=>({
  choices:[],raw:'private-raw',reason:'',fill:value?{value,unit,source:'label'}:undefined
});
const column:reader.LabelColumn={
  kind:'per100g',label:'每 100 g',size:'',sizeUnit:'g',raw:'',
  fields:{energy:cell('418.4','kJ'),protein:cell('0'),fat:cell('0'),carbs:cell('25'),fiber:cell()}
};
const result={image,columns:[column]};
afterEach(()=>{
  vi.restoreAllMocks();
  document.head.querySelector('meta[name="shixu-package-reader"]')?.remove();
});
async function open(){
  window.history.replaceState(null,'','#today');
  localStorage.clear();
  const tag=document.createElement('meta');
  tag.name='shixu-package-reader';tag.content='p11-v1';document.head.append(tag);
  const repository=createLocalRepository(memoryStorage());
  const user=userEvent.setup();
  render(<FitnessApp repository={repository} today="2026-10-30"/>);
  await user.click(await screen.findByRole('button',{name:'记一餐'}));
  await chooseRecordingMode(user,'包装食品');
  const group=(i:number)=>within(screen.getByRole('group',{name:'包装食品 '+i}));
  const choose=()=>fireEvent.change(group(1).getByLabelText('选择营养表照片'),{target:{files:[new File(['test'],'test.jpg')]}});
  const save=()=>user.click(screen.getByRole('button',{name:'确认记录'}));
  return {user,repository,choose,save,group};
}
const set=(name:string,value:string)=>fireEvent.change(screen.getByLabelText(name),{target:{value}});

test('多表拒绝后可直接切换记餐方式，先确认替换草稿，无需填写隐藏的名称',async()=>{
  vi.spyOn(reader,'readPackage').mockResolvedValue({image,columns:[],error:'检测到多张表'});
  const {choose,user,repository,save}=await open();
  choose();
  await screen.findByText('检测到多张表');
  await save();
  expect((await repository.load()).records).toHaveLength(0);
  await user.click(screen.getByRole('button',{name:'返回记录方式'}));
  await chooseRecordingMode(user,'食物与份量');
  await user.click(screen.getByRole('button',{name:'替换草稿'}));
  expect(screen.getByLabelText('食物与数量')).toBeVisible();
  expect((await repository.load()).records).toHaveLength(0);
});

test('包装预填保留零值和空值，须核对后才能保存一次，照片和候选不入库',async()=>{
  vi.spyOn(reader,'readPackage').mockResolvedValue(result);
  const {choose,user,repository,save}=await open();
  choose();
  const check=await screen.findByRole('checkbox',{name:/已核对基准/});
  expect(check).toBeDisabled();
  expect(screen.getByLabelText('包装蛋白质')).toHaveValue('0');
  expect(screen.getByLabelText('包装膳食纤维')).toHaveValue('');
  set('包装食品名称','测试包装');
  set('本次食用数量','100');
  await save();
  expect((await repository.load()).records).toHaveLength(0);
  await user.click(check);
  set('本次食用数量','50');
  expect(check).not.toBeChecked();
  await user.click(check);
  await save();
  await screen.findByTestId('energy-total');
  const state=await repository.load();
  expect(state.records).toHaveLength(1);
  expect(state.records[0].consumed.energy.value).toBeCloseTo(50);
  expect(state.records[0].consumed.carbs.value).toBeCloseTo(12.5);
  expect(state.records[0].consumed.protein.value).toBe(0);
  expect(JSON.stringify(state)).not.toMatch(/private-sample|private-raw|"scan"/);
});
test('双列先选列，候选不自动填，切列撤回换算，保留旧手填值待核',async()=>{
  const right:reader.LabelColumn={...column,kind:'perServing',size:'30',label:'每份',fields:{
    ...column.fields,fat:{...cell(),choices:[{value:'4.9',unit:'g',source:'review'}]}
  }};
  vi.spyOn(reader,'readPackage').mockResolvedValue({image,columns:[column,right]});
  const {user,choose}=await open();
  choose();
  await user.click(await screen.findByRole('button',{name:/右列/}));
  expect(screen.getByLabelText('包装脂肪')).toHaveValue('');
  await user.click(screen.getByRole('button',{name:/脂肪 · 待核对/}));
  await user.click(screen.getByRole('radio',{name:/4.9/}));
  await user.click(screen.getByText('确认采用'));
  expect(screen.getByLabelText('包装脂肪')).toHaveValue('4.9');
  set('本次食用数量','1');
  set('包装蛋白质','2');
  await user.click(screen.getByRole('button',{name:/左列/}));
  expect(screen.getByLabelText('本次食用数量')).toHaveValue('');
  expect(screen.getByLabelText('包装蛋白质')).toHaveValue('');
  expect(screen.getByText(/原蛋白质 2 g 未计入/)).toBeVisible();
  expect(screen.getByRole('checkbox',{name:/已核对基准/})).toBeDisabled();
  await user.click(screen.getByText('改为手填'));
  await user.click(screen.getByText('清除并手填'));
  expect(screen.queryByText(/原蛋白质/)).not.toBeInTheDocument();
  expect(screen.getByLabelText('包装能量')).toHaveValue('');
});
test('中途改为手填会取消识别，迟到的结果不能覆盖手填',async()=>{
  let finish!:(value:reader.LabelResult)=>void;
  const read=vi.spyOn(reader,'readPackage').mockImplementation(()=>new Promise(resolve=>{finish=resolve;}));
  const {choose,user}=await open();
  choose();
  await user.click(screen.getByText('改为手填'));
  expect(read.mock.calls[0][1].aborted).toBe(true);
  set('包装能量','82');
  finish(result);
  await read.mock.results[0].value;
  expect(screen.getByLabelText('包装能量')).toHaveValue('82');
});
test('更换识别图可取消，失败后能退回手填',async()=>{
  vi.spyOn(reader,'readPackage').mockRejectedValue(new Error('unsupported'));
  const {choose,user}=await open();
  set('包装食品名称','旧名称');
  set('包装能量','12');
  choose();
  await user.click(screen.getByText('保留原填写'));
  expect(screen.getByLabelText('包装能量')).toHaveValue('12');
  choose();
  await user.click(screen.getByText('换图并识别'));
  await user.click(await screen.findByText('改为手填'));
  expect(screen.getByLabelText('包装能量')).toHaveValue('');
  expect(screen.getByLabelText('包装食品名称')).toHaveValue('旧名称');
});
test('异步识别完成不会回滚另一项包装食品的编辑',async()=>{
  let finish!:(value:reader.LabelResult)=>void;
  vi.spyOn(reader,'readPackage').mockImplementation(()=>new Promise(resolve=>{finish=resolve;}));
  const {choose,user,group}=await open();
  choose();
  await user.click(screen.getByText('添加包装食品'));
  fireEvent.change(group(2).getByLabelText('包装食品名称'),{target:{value:'第二件'}});
  finish(result);
  await waitFor(()=>expect(group(1).getByLabelText('包装能量')).toHaveValue('418.4'));
  expect(group(2).getByLabelText('包装食品名称')).toHaveValue('第二件');
});

test('未读到且没有候选时，疑点旁可直接聚焦该项，保留其他预填值', async () => {
  vi.spyOn(reader,'readPackage').mockResolvedValue({
    image,columns:[{...column,fields:{...column.fields,energy:cell()}}]
  });
  const {choose,user}=await open();
  choose();
  const fix=await screen.findByRole('button',{name:'自行输入能量'});
  expect(screen.getByRole('button',{name:/能量 · 未读到/})).toHaveAttribute('aria-expanded','false');
  await user.click(fix);
  expect(screen.getByLabelText('包装能量')).toHaveFocus();
  expect(screen.getByLabelText('包装碳水')).toHaveValue('25');
});
