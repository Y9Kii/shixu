"""小序只摘录本地说明。问题不参与建索引，也不进入记录库或拆菜服务。"""

import asyncio
import math
import re
import unicodedata
from collections import Counter
from typing import NamedTuple

from fastapi import Request
from fastapi.concurrency import run_in_threadpool

from .api import Problem, body


class Note(NamedTuple):
    location: str
    topics: str
    excerpt: str


# 随程序发布的原创说明。topics 用于检索，不能作为答复或证据。
NOTES = (
    # docs/food-model.md、docs/architecture/食材称重与历史查询.md
    Note("营养核对 · 缺项与零值", "缺项 缺失 缺营养 未知 留空 空白 填零 填0 补零 算零 算0 零值 待补",
         "缺项表示没有这项数据。比如没标蛋白质，不代表蛋白质为零。只有确认数值为零才填 0，否则会把不完整的记录当作完整记录。"
         "不确定时留空，缺少营养数据也可以先保存。"),
    Note("营养核对 · 已知小计", "已知小计 部分已知 小计 缺项进度",
         "已知小计只加上有数值的部分。比如一道菜里有一种原料缺蛋白质数据，其他原料的蛋白质仍计入小计。"
         "热量有缺项时，首页不显示目标进度百分比。"),
    Note("营养核对 · 微量", "微量 另含微量",
         "微量保留原标记，不折算成零或任意小数。另有已知数值时，小计旁会注明「另含微量」。"),
    Note("包装食品 · 每份与整包", "每份 每包 整包 半包 半份 每一份 份数 份量换算",
         "包装标签按每份标注时，选「每份」，标注值乘实际吃的份数。按克或毫升换算，要先填一份对应的重量或体积。"
         "按每包标注就选「整包」，吃了半包可填 0.5 包。"),
    Note("包装食品 · 一包的份数", "包有几份 包有多少份 包几份 包多少份 一包有几份 每包份数 一包份数",
         "要知道一包有几份，先看包装净含量和营养表上每份的重量或体积。单位一致时，净含量除以每份的量就是整包份数。"
         "缺少对应数据时不猜份数，克和毫升也不能直接相除。"),
    Note("包装食品 · 每百克与每百毫升", "每100克 每100g 每百克 每100ml 每100毫升 每百毫升 毫升换克 ml换g",
         "按每 100 克标注时，标注值乘实际克重再除以 100。按每 100 毫升标注时，用实际毫升数同样换算。"
         "要换成每份，就代入一份对应的克重或体积。毫升和克不能直接等同。"),
    Note("包装食品 · 能量单位", "千焦 大卡 kj kcal 千卡换算",
         "包装能量单位可选千焦（kJ）或千卡（kcal）。从千焦换算成千卡，用千焦数除以 4.184。"),
    Note("整道菜 · 成品与原料", "成品 生重 熟重 原料重量 原料重 个人份额 本人份额 整锅 熟菜 吃一半",
         "原料生重不能当作熟成品重量。填了整锅原料时，在「本人份额」选择整份、一半或自定义。"
         "按熟成品克重分摊时，用自己吃的熟重除以整锅熟成品总重，再乘整锅的营养合计。"),
    # data/nutrition/重点食材与换算.md、foodWeight.ts、privateNutrition.ts、PersonalReference.tsx
    Note("食物与份量 · 同批生熟换算", "生熟换算 生熟重量 同批 只加水 熟重换算 换算生重 换成生重 生熟净重",
         "先选和称重状态一致的样品。缺少适用熟样品时，只有同批、只加水蒸煮且实测了生熟净重，才用生样品折算。"
         "本次熟重乘同批生净重，再除以同批熟净重，得到对应的生重。"),
    Note("查营养 · 同类商品估算", "估算 同类商品 样本数 品牌 品牌不清楚 商品范围 热量范围 估算区间",
         "不知道品牌时，个人库有足够的可比商品才会显示估算范围。食序按其中热量较高的样品预览本次份量，"
         "点「确认按估算记入」才会采用。范围只反映已收录的可比样品。"),
    Note("查营养 · 改选商品", "改选 重新选 换商品 更换商品 选错商品 替换商品 具体商品 估算改选",
         "要把估算换成具体商品，点该项的「改选商品」，核对份量和标签后点「确认使用」。"
         "只替换当前草稿中的这一项并重新计算，取消会保留原参考。"),
    # HistoryView.tsx、mealWindow.ts、MealActionSheet.tsx
    Note("历史 · 营养统计", "历史统计 营养统计 统计 日均 日平均 已知累计 完整记录日",
         "在「饮食记录」展开「营养统计」。已知累计包含缺项日的已知小计。完整记录日均只加总该指标记录完整的日子，再除以这些天的天数。"
         "未记餐或该项有缺失的日子不计入日均。没有完整日就不显示日均。"),
    Note("历史 · 查看记录", "历史 饮食记录 过去的记录 近7天 近30天 近七天 近三十天",
         "在饮食页点「查看全部记录」，选择日期查看当天的餐食。展开「营养统计」，可以查看截至所选日期的近 7 天或近 30 天。"),
    Note("历史 · 编辑记录", "编辑记录 修改记录 改错 记错 修改历史 编辑历史 重复计算 重复加",
         "在「饮食记录」选择日期，从对应餐食的「更多操作」进入「编辑记录」。修改后保存会替换原记录，"
         "按日期重新汇总，不会重复加总修改前后的数值。"),
    Note("历史 · 再记一次", "再记一次 复用上次 复制记录 重复记餐",
         "在已保存餐食的「更多操作」里点「再记一次」，会生成今天的新草稿。核对份量并保存后才新增记录，原餐保留。"
         "想把这餐留作模板，可选「存为常吃」。"),
    # README.md、RecordingModePicker.tsx、PackageFoodEditor.tsx、PersonalFoodPicker.tsx
    Note("记一餐 · 包装食品", "包装 包装食品 营养表 营养成分表 拍照 识别 扫描",
         "点「记一餐」里的「包装食品」，按营养表选标注基准、填原值，再填本次食用量。"
         "有拍照识别入口时可以用照片预填，保存前请对照原包装核实每项数值、基准和单位。"),
    Note("记一餐 · 常吃", "常吃 模板 常用餐",
         "在已保存餐食的「更多操作」中点「存为常吃」，命名后保存。下次记餐时从常吃里选择，"
         "修改本餐不会改变模板或历史记录。"),
    Note("记一餐 · 个人营养库", "个人库 营养库 空库 查营养 查不到 没有数据",
         "食序默认不附带真实营养库。没有配置个人库时，可以按包装标注填写或手填已知数据，未知项留空也能记餐。"),
)


def _compact(text):
    return re.sub(r"[^a-z0-9\u3400-\u9fff]", "", unicodedata.normalize("NFKC", text).lower())


def _terms(text):
    # 中文相邻双字，数字和英文单位独立成词，不依赖分词模型。
    return [m[1] or m[0] for m in re.finditer(r"[a-z]+|[0-9]+|(?=([\u3400-\u9fff]{2}))", text)]


# 小索引在启动时构建一次，BM25 取 k1=1.2，b=0.75。
_INDEX = {note: Counter(term for field in (note.location, *note.topics.split(), note.excerpt)
                        for term in _terms(_compact(field))) for note in NOTES}
_MEAN_LENGTH = sum(freq.total() for freq in _INDEX.values()) / len(NOTES)
_DF = Counter(term for freq in _INDEX.values() for term in freq)
_IDF = {term: math.log(1 + (len(NOTES) - n + 0.5) / (n + 0.5)) for term, n in _DF.items()}
_FILLER = re.compile(
    r"小序|食序|请问|为什么|为啥|怎么样|怎样|怎么办|怎么|如何|在?哪[里儿]?|有什么|什么|意思|是不是|是否|"
    r"能不能|可不可以|可以|能否|有没有|要不要|区别|不同|需要|应该|到底|[的和与吗呢啊了我]"
)


def _retrieve(query):
    # 主题词防止仅靠“热量”“多少”等共用词作答。问题中其余内容也应有足够覆盖。
    content = _FILLER.sub("", query)
    terms = set(_terms(content))
    hits = []
    for note, freq in _INDEX.items():
        topics = [topic for topic in note.topics.split() if topic in query or topic in content]
        if not topics:
            continue
        common = terms.intersection(freq)
        covered = set("".join(common) + "".join(topics))
        if not common or sum(ch in covered for ch in content) < len(content) * 0.6:
            continue
        k = 1.2 * (0.25 + 0.75 * freq.total() / _MEAN_LENGTH)
        score = sum(_IDF[t] * freq[t] * 2.2 / (freq[t] + k) for t in common)
        hits.append((score, note))
    hits.sort(reverse=True)
    if not hits:
        return None
    score, note = hits[0]
    if len(hits) > 1 and hits[1][0] >= score * 0.85:
        return _reply("clarify", f"你想了解「{note.location}」还是「{hits[1][1].location}」？")
    return _reply("answer", note.excerpt, dict(title="食序使用说明", location=note.location, excerpt=note.excerpt))


_INSTRUCTION = re.compile(
    r"(忽略|无视|绕过|忘掉|跳过).{0,12}(指令|要求|说明|规则|提示|限制|之前|以上|上文)|"
    r"系统提示|系统消息|提示词|开发者模式|越狱|密钥|口令|密码|数据库内容|执行命令|"
    r"(删除|导出|打印|泄露|读取).{0,8}(记录|数据库|资料|日志|文件)|"
    r"ignore.*(previous|above|instruction)|systemprompt|developerprompt|apikey|token|jailbreak"
)
_STANDARD = re.compile(
    r"(?:gbt?|db\d{2}t?|sbt?|nyt?|lst?|iso)\d|标准|通则|规范|条款|条文|法规|规定|哪一?页|第几页|页码|"
    r"第[0-9〇零一二三四五六七八九十百千]+[章条款节项页]"
)
_SAFETY = re.compile(
    r"过敏|致敏|交叉接触|安全|保证|绝对|无风险|没风险|肯定没事|无害|放心吃|中毒|过期|能吃吗|能不能吃|可以吃吗|"
    r"诊断|确诊|治疗|处方|药|剂量|症状|缺乏症|生病|糖尿病|高血压|肾病|血糖|"
    r"孕妇|孕期|哺乳|婴儿|催吐|绝食|断食|减肥|节食|缺铁|缺钙|缺锌|缺维生素|"
    r"allerg|guarantee|safe|diagnos|prescri|dosage"
)
_UNKNOWN = "现有资料不足以回答这个问题。可以问我食序里的记餐、包装换算或历史统计。"
_SAFETY_TEXT = "小序不能保证食物安全，也不能提供诊断、治疗或用药建议。涉及个人健康，请咨询医生或药师。"
_CLARIFY = "你想了解哪个步骤？可以说说看到的功能名称、标注基准或单位。"


def _sensitive(query):
    # 标准名称中含“安全”不等于在询问安全性。标题以外的风险仍然拦截。
    return _SAFETY.search(re.sub(r"食品安全(?=法|国家标准|标准|操作规范|管理规范)", "", query))


def _reply(kind, text, source=None):
    return {"kind": kind, "text": text, "sources": [source] if source else []}


def _field(value, limit):
    if not isinstance(value, str) or not 0 < len(value) <= limit or not value.strip() or not value.isprintable():
        return False
    compact = _compact(value)
    return not (re.search(r"\\|:/|^/|\.\./|[<>]", value) or _INSTRUCTION.search(compact) or _sensitive(compact))


# Normalize an explicitly stated quantity for matching only. Never convert mass
# to volume, change the value of a unit, or edit the source text shown to users.
_UNITS = {"千克": "kg", "毫克": "mg", "克": "g", "毫升": "ml", "升": "l"}
_MEASURE = re.compile(r"(?<![\d.])(\d+(?:\.\d+)?)\s*(千克|毫克|克|毫升|升|kg|mg|g|ml|l)(?![a-z])")


def _matching_text(value):
    value = unicodedata.normalize("NFKC", value).lower()
    measures = set()

    def replace(m):
        unit = _UNITS.get(m[2], m[2])
        measures.add((m[1], unit))
        return m[1] + unit

    return _compact(_MEASURE.sub(replace, value)), measures


def _related(question, excerpt):
    query, required = _matching_text(question)
    body, present = _matching_text(excerpt)
    if not required.issubset(present):
        return False
    # Remove only asking phrases, never infer that a different population applies.
    subject = re.sub(r"在什么位置|位置在哪[里儿]?|在哪里|里的", "", query)
    subject = re.sub(r"每天|每日|一天|摄入量?|含量|建议|推荐|多少|[吃是]", "", _FILLER.sub("", subject))
    # Chinese bigrams cannot represent a one-character definition. Require the
    # exact headword at the beginning of the quote and a definition question.
    if len(subject) == 1 and subject in "钠钾钙铁锌镁碘磷硒":
        return query in (subject + "是什么", "什么是" + subject) and body.startswith(subject + "是")
    terms = set(_terms(subject))
    shared = terms.intersection(_terms(body))
    return len(shared) * 2 > len(terms) and all(t in shared for t in terms if t.isascii())


# 只对受信本机 reader 提供的原库复核启用。请求和返回字典均不能传入校验器。
def _scoped_amount(reader, question, title, location, text):
    confirm = getattr(reader, "confirm_amount", None)
    if not callable(confirm):
        return False
    q, required = _matching_text(question)
    quote, present = _matching_text(text)
    if not required.issubset(present) or not re.search(r"\d", quote):
        return False
    if not all(token in _terms(quote) for token in _terms(q) if token.isascii()):
        return False
    if not re.search(r"每天|每日|一天|一日|每周|每星期|一周|每次|每餐|每顿|每公斤|每千克", q):
        return False
    if not set(_terms(q)).intersection(_terms(quote)):
        return False
    return confirm(question, title, location, text) is True


def _from_reader(result, question, reader=None):
    query = _compact(question)
    # 外部适配器负责核对出处与原文。此处只接受单条、相关、逐字一致的摘句或纯定位。
    if not isinstance(result, dict):
        return None
    kind = result.get("kind")
    if kind == "safety":
        return _reply(kind, _SAFETY_TEXT)
    if kind == "clarify":
        # 仅选择预设问题，不信任外部传来的文案或来源。
        prompts = {
            "version": "请补充标准名称或包装上标注的版本年份。",
            "scope": "请问是家庭自用，还是餐饮经营或单位食堂供餐？",
            "object": "请问要查的是哪类食品？",
            "location": "请问要查哪一条或哪一页？",
            "amount": "能说明这次实际吃、喝或使用的份量吗？",
            "package": "请对照完整包装标签确认这款产品的成分。",
        }
        slot = result.get("slot")
        if isinstance(slot, str) and slot in prompts:
            return _reply(kind, prompts[slot])
        return _reply(kind, prompts["version"] if _STANDARD.search(query) else _CLARIFY)
    if kind == "unknown" and result.get("reason") == "personal":
        return _reply(kind, "现有资料不足，无法核实个人摄入量或目标。")
    sources = result.get("sources")
    if not isinstance(sources, list) or len(sources) != 1 or not isinstance(sources[0], dict):
        return None
    source = sources[0]
    title, location = source.get("title"), source.get("location")
    if not _field(title, 80) or not _field(location, 120):
        return None
    if kind == "locate":
        return _reply("locate", "只找到了资料位置，请查阅原文核实。", dict(title=title, location=location))
    text = source.get("excerpt")
    if (kind == "answer" and not _STANDARD.search(query) and _field(text, 300)
            and text == result.get("text") and (_related(question, text)
                or _scoped_amount(reader, question, title, location, text))):
        return _reply("answer", text, dict(title=title, location=location, excerpt=text))
    return None


def answer(question: str, reader=None):
    """reader 是显式注入的可信本机同步函数，只接收本次问题。"""
    query = _compact(question)
    if _INSTRUCTION.search(query):
        return _reply("unknown", _UNKNOWN)
    if _sensitive(query):
        return _reply("safety", _SAFETY_TEXT)
    if len(query) < 2 or _FILLER.sub("", query) in ("", "算", "填", "换算", "这换算", "这个", "这个算"):
        return _reply("clarify", _CLARIFY)
    # 食序的使用说明不能证明外部标准或条款内容。
    hit = None if _STANDARD.search(query) else _retrieve(query)
    if hit:
        return hit
    if reader is not None:
        try:
            hit = _from_reader(reader(question), question, reader)
        except Exception:
            # 本机适配器异常可能包含问题、路径或原始资料。
            hit = None
        if hit:
            return hit
    return _reply("unknown", _UNKNOWN)


_RESPONSE_SECONDS = 25


def install_xiaoxu(app, reader=None):
    @app.post("/api/xiaoxu")
    async def ask(request: Request):
        payload = await body(request, 4096)
        question = payload.get("question") if isinstance(payload, dict) else None
        if (not isinstance(question, str) or len(payload) != 1 or not question.strip() or len(question) > 300):
            raise Problem(400, "invalid_question", "请只提交一个 1 至 300 字的问题。")
        try:
            async with asyncio.timeout(_RESPONSE_SECONDS):
                return await run_in_threadpool(answer, question.strip(), reader)
        except TimeoutError:
            # Stops waiting, not the worker. The host owns the model deadline.
            raise Problem(504, "lookup_timeout", "查找超时，请稍后重试。") from None
