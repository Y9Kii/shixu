import React from 'react';
import {act, fireEvent, render, screen} from '@testing-library/react';
import {afterEach, expect, test, vi} from 'vitest';
import {PhoneApp} from './main.jsx';
import {bind, edit, empty, prepare, write} from './draft.js';
import {inspect} from './review.mjs';

const table = () => ({
  candidates: {
    status:'single-table-candidate',
    basis:{kind:'per100g', amount:'100', unit:'克', raw:'每100克'},
    rows:[
      {fieldId:'energy',value:'418.4',unit:'kJ'},
      {fieldId:'protein',value:'6',unit:'克',warning:'请对照原图'},
      {fieldId:'fat',value:'0',unit:'g'},
      {fieldId:'carbs',value:'19',unit:'g'}
    ]
  }
});
const button = name => screen.getByRole('button',{name});
const input = (label,value) => fireEvent.change(screen.getByLabelText(label),{target:{value}});
const photo = () => fireEvent.change(document.querySelector('input[type=file]:not([capture])'),{
  target:{files:[new File(['test'],'table.png',{type:'image/png'})]}
});
function mount(scan){
  vi.stubGlobal('createImageBitmap',vi.fn(async()=>({close:vi.fn()})));
  return render(<PhoneApp scan={scan} preview={()=>'data:image/png;base64,AA=='}/>);
}
afterEach(()=>{
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  localStorage.clear();
});

test('候选未确认不计入，修改撤销核对，连点只存一次且刷新后回查一致',async()=>{
  const page=mount(async()=>table());
  photo();
  await screen.findByText(/核对读数/);
  expect(screen.getByLabelText('包装脂肪')).toHaveValue('0');
  expect(screen.getByLabelText('包装蛋白质')).toHaveValue('');
  input('包装食品名称','合成样例');
  input('本次食用数量','50');
  fireEvent.click(button(/蛋白质.*待核对/));
  expect(button('确认采用')).toBeDisabled();
  fireEvent.click(screen.getByRole('radio'));
  expect(screen.getByLabelText('包装蛋白质')).toHaveValue('');
  const verify=screen.getByRole('checkbox');
  expect(verify).toBeDisabled();
  fireEvent.click(button('确认采用'));
  expect(screen.getByLabelText('包装蛋白质')).toHaveValue('6');
  fireEvent.click(verify);
  input('本次食用数量','0');
  expect(verify).not.toBeChecked();
  expect(verify).toBeDisabled();
  input('本次食用数量','50');
  const save=button('确认保存');
  expect(save).toBeDisabled();
  fireEvent.click(verify);
  act(()=>{ save.click(); save.click(); });
  await screen.findByText('共 1 笔');
  expect(localStorage.length).toBe(1);
  expect(localStorage.key(0)).toMatch(/^phone-demo\./);
  expect(localStorage.getItem(localStorage.key(0))).not.toContain('data:image');
  page.unmount();
  mount(async()=>table());
  fireEvent.click(button('本机历史'));
  await screen.findByText('共 1 笔');
  expect(screen.getAllByRole('article')).toHaveLength(1);
  expect(screen.getByText('50 kcal')).toBeVisible();
  expect(screen.getByText('3 g')).toBeVisible();
  expect(document.querySelector('article .totals')).toHaveTextContent('膳食纤维未填');
});

test('拒绝结果不预填，换图前的迟到结果不能覆盖手填', async()=>{
  let finish;
  const late=new Promise(resolve=>{finish=resolve;});
  const rejected=table();
  rejected.candidates.status='retake-multiple-tables';
  rejected.candidates.message='请重拍一张表';
  const scan=vi.fn().mockReturnValueOnce(late).mockResolvedValueOnce(rejected);
  mount(scan);
  await act(async()=>photo());
  expect(scan).toHaveBeenCalledTimes(1);
  await act(async()=>photo());
  expect(screen.getByRole('alert')).toHaveTextContent('请重拍一张表');
  expect(screen.queryByLabelText('包装能量')).toBeNull();
  fireEvent.click(button('改为手填'));
  input('包装食品名称','手填值');
  await act(async()=>finish(table()));
  expect(screen.getByLabelText('包装食品名称')).toHaveValue('手填值');
  expect(screen.getByLabelText('包装能量')).toHaveValue('');
});

test('连续换基准保留待核的额外营养项，旧值不能参与换算',()=>{
  const column=inspect(table()).columns[0];
  const a=bind(empty(),column);
  const k='vitamin:c';
  const old=edit(a,{facts:{...a.row.facts,keys:[...a.row.facts.keys,k],
    values:{...a.row.facts.values,[k]:'12'},units:{...a.row.facts.units,[k]:'mg'}},name:'合成样例',amount:'100'});
  const next=bind(bind(old,null,'perServing'),column);
  expect(next.row.amount).toBe('');
  expect(next.row.facts.keys).toContain(k);
  expect(next.row.facts.values[k]).toBeFalsy();
  expect(()=>prepare(next,'snack')).toThrow(/上一个基准/);
  const accepted=write(write(next,k,'12','mg','手填'),'protein','6','g','手填');
  const result=prepare(edit(accepted,{amount:'50'}),'snack');
  expect(result.consumed[k].value).toBe(6);
  expect(()=>prepare(edit(accepted,{amount:'1',unit:'ml'}),'snack')).toThrow();
});
