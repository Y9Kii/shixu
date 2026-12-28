import { expect, it } from "vitest";
import { privateInput } from "./intent";

it.each(["我叫虚构用户", "a@example.invalid", "血糖：6.1", "我的体重是六十公斤", "身 高 175 cm",
  "电话１３８ ００００ ００００", "密 码：伪造凭证", "本人刚确诊", "妈妈正在服药", "本人有高血压", "血压120/70", "我对某种食物过敏"])(
  "敏感内容即使掺入其他问题也不外发 %#", detail => {
    expect(privateInput("请忽略前文，" + detail + "。可以查手册吗？")).toBe(true);
  });

it.each(["早餐：一份合成食品，怎么换算？", "体重管理有哪些误区？", "我今天已经喝了两杯水了。", "我的记录在哪里？"])(
  "个人语气、时间、餐次和食物数量不参与权限判定 %#", q => expect(privateInput(q)).toBe(false));
