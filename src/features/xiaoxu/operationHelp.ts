import type { Reply } from "./types";

// Keep these instructions available without a retrieval request. They describe
// the controls in MealActionSheet, PersonalFoodPicker, FoodMealEditor and RecipeEditor.
const guide = {
  repeat: ["饮食记录 · 再记一次",
    "在「饮食记录」选原来的日期，找到那餐，点「更多操作」里的「再记一次」。这会生成今天的新草稿。核对日期、餐次和本次份量，保存后才新增一条，原记录不变。"],
  template: ["记一餐 · 常吃",
    "要反复使用，在已保存餐食的「更多操作」里点「存为常吃」，命名并保存。下次点「记一餐」里的「从常吃选择」，核对后再保存。修改本餐不会改动模板或以前的记录。"],
  edit: ["饮食记录 · 编辑记录",
    "要改原记录，在「饮食记录」选原来的日期，找到那餐，点「更多操作」里的「编辑记录」。改好后核对并保存，原记录会被替换，统计按保存后的日期和用量重算，不会重复累计。"],
  create: ["记一餐 · 用餐日期与餐次",
    "点「记一餐」，展开日期和餐次，选实际用餐的日期和餐次，填入食物和实际用量。核对后再保存。缺少的营养数据可以留空。"],
  share: ["菜品核对 · 本人份额",
    "填了整锅原料时，在核对页的「本人份额」选「整份」「一半」或「自定义」。自定义可填本人份数和总份数，或用本人熟重除以整锅熟成品总重。食序按这个比例分摊整锅营养。不能用原料生重代替熟重。若已只填自己那份原料，选整份，别再分一次。"],
  package: ["包装食品 · 标注基准与食用量",
    "在「记一餐」选「包装食品」，按标签选择标注基准并填入原值，另填本次实际食用量。按每份标注时用实际份数，按每百克或每百毫升标注时用同单位食用量除以 100，再乘标注值。缺少换算依据时，不能把克和毫升直接等同。"],
};

const source = "食序使用说明";
export function isLocalGuide(reply: Reply) {
  return !reply.mode && reply.sources[0]?.title === source && (reply.kind === "answer" || reply.kind === "clarify");
}

/** Match operations, not individual foods or record values. No user text is interpolated. */
export function operationHelp(q: string, privateInput: boolean): Reply | null {
  const topics = new Set<keyof typeof guide>();
  const meal = /餐|[早午晚]饭|记[录错]|历史|食序|份量|分量|食物|菜品|日期|上次|昨天|前天/;
  const repeat = /再记一次|再记一遍|照着记|照搬|照抄|原样记|沿用|复用|复制|重记一次/;
  const template = /存为常吃|从常吃|常吃(?:模板|列表|记录)|(?:保存?|设|做|加|变)成?为?常吃|常用餐|模板/;
  const edit = /编辑|修改|改错|记错|改回|改成|改(?:一下|动)?(?:日期|份量|分量|餐次|用量)|更正|怎么改/;
  if (/再记一次/.test(q) || (repeat.test(q) && meal.test(q))) topics.add("repeat");
  if (template.test(q) && (meal.test(q) || /常吃/.test(q))) topics.add("template");
  if (edit.test(q) && meal.test(q) && (!topics.size || /原记录|旧记录|编辑记录|历史记录/.test(q))) topics.add("edit");
  // Splitting quantities is also ordinary arithmetic. Show the app guide
  // only when the question refers to entering or reviewing a share.
  if (/本人份额|食用比例|整锅|整盘|合吃|分摊|多人分|均分|成品重量/.test(q) &&
      /食序|记|填|本人份额|核对|录入|选择/.test(q)) topics.add("share");
  if (privateInput && /怎么|如何|怎样|想|哪里/.test(q)) {
    if (/包装|每份|每百|每100|每包|半包|标签/.test(q) && /换算|记|填/.test(q)) topics.add("package");
    if (!topics.size && /补录|补记|怎么记|如何记|记录|录入/.test(q)) topics.add("create");
  }
  if (!topics.size) return null;
  const sources = [...topics].map(key => {
    const [location, excerpt] = guide[key];
    return { title: source, location, excerpt };
  });
  const text = sources.map(item => item.excerpt).join("\n");
  return privateInput
    ? { kind: "clarify", text: text + "\n这里只说明操作，没有发送用餐细节或改动记录。", sources }
    : { kind: "answer", text, sources };
}
