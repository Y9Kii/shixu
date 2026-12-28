"""Read-only arithmetic. Arguments are sourced from this question and its selected evidence."""
import re
import unicodedata
from decimal import Decimal, InvalidOperation, localcontext


def _positive_number(value, source):
    if isinstance(value, bool) or not isinstance(value, (int, float, str)) or len(str(value)) > 18:
        raise ValueError
    if not re.fullmatch(r"[0-9]+(?:\.[0-9]+)?", str(value)):
        raise ValueError
    n = Decimal(str(value))
    if not n.is_finite() or not 0 <= n <= 10**8:
        raise ValueError
    text = unicodedata.normalize("NFKC", source)
    text = re.sub(r"(?<![\d.,])\d{1,3}(?:,\d{3})+(?![\d,])",
                  lambda m: m[0].replace(",", ""), text)
    numbers = re.findall(r"(?<![\d.+−-])\d+(?:\.\d+)?(?![\d.])", text)
    if not any(n == Decimal(t) for t in numbers):
        raise ValueError
    return n


def _scale(value, weight, base):
    return value * weight / base


def _portion(total, pieces, consumed):
    return total * consumed / pieces


def _per_hundred(value, weight):
    return value * 100 / weight


def _price(cost, weight, percent):
    if percent > 100:
        raise ValueError
    return cost * 10000 / (weight * percent)


def _edible(gross, waste):
    if waste > gross:
        raise ValueError
    return gross - waste


def _weekly(value, days):
    if days != int(days) or days > 366:
        raise ValueError
    return value / days


_OPERATIONS = {
    "scale": _scale, "share": _portion, "per100": _per_hundred,
    "price100": _price, "net": _edible, "average": _weekly,
    "kj_to_kcal": lambda kj: kj / Decimal("4.184"),
    "kcal_to_kj": lambda kcal: kcal * Decimal("4.184"),
    "percent": lambda part, total: part * 100 / total,
    "sum": lambda *values: sum(values),
    "product": lambda a, b: a * b,
    "divide": lambda a, b: a / b,
    "difference": lambda a, b: a - b,
}
_SPEC = """如确有算术，提供 math 数组，每项 {"op":"操作名","args":[数值,...],"refs":[来源号,...]}，
参数逐个对应，0代表用户给的原数，正数为卡片编号。只允许原文里的阿拉伯数字，禁止臆造参数或同名代填。
scale(标值,实际量,基准量)，share(总量,总份,取用份)，per100(量,重量)，price100(价格,净克重,占比百分数)，
net(毛重,不可食重)，average(总量,天数)，kj_to_kcal(千焦)，kcal_to_kj(千卡)，percent(部分,总量)，
sum(各项)，product(两数)，divide(被除数,除数)，difference(两数)。单位、生熟、时间范围必须一致。"""


def calculate(requests, question, cards):
    """No expression evaluation, no model-written constants or external identifiers."""
    outputs = []
    sources = [question] + [c["text"] for c in cards]
    for request in (requests[:6] if isinstance(requests, list) else []):
        try:
            op, args, refs = (request[key] for key in ("op", "args", "refs"))
            if (not isinstance(args, list) or not isinstance(refs, list)
                    or not 1 <= len(args) == len(refs) <= 8
                    or any(type(i) is not int or not 0 <= i < len(sources) for i in refs)):
                continue
            with localcontext() as ctx:
                ctx.prec = 28
                values = [_positive_number(x, sources[i]) for x, i in zip(args, refs)]
                result = _OPERATIONS[op](*values)
                if not result.is_finite() or abs(result) > 10**10:
                    continue
                outputs.append(dict(op=op, args=args, refs=refs,
                                    result=format(round(result, 6), "f").rstrip("0").rstrip(".") or "0"))
        except (KeyError, ValueError, TypeError, ArithmeticError, InvalidOperation):
            continue
    return outputs


def _expand_sources(args, refs, sources):
    """Match only the question and declared sources. Every declared ID must be used."""
    if (any(type(i) is not int or not 0 <= i < len(sources) for i in refs)
            or len(set(refs)) != len(refs)):
        return None

    allowed = {0, *refs}
    expanded = []
    for arg in args:
        matches = []
        for i in allowed:
            try:
                _positive_number(arg, sources[i])
            except (ValueError, TypeError, ArithmeticError):
                continue
            matches.append(i)
        if len(matches) != 1:
            return None
        expanded.append(matches[0])
    return expanded if set(refs).issubset(expanded) else None


def calculate_requested(requests, question, cards):
    """Accept an explicit empty refs list for question-only math. Never infer operands."""
    if not isinstance(requests, list):
        return []
    sources = [question] + [card["text"] for card in cards]
    normalized = []
    for request in requests[:6]:
        if not isinstance(request, dict):
            continue
        args, refs = request.get("args"), request.get("refs")
        if (not isinstance(args, list) or not isinstance(refs, list)
                or not 1 <= len(args) <= 8 or len(refs) > len(args)):
            continue
        # A complete mapping is binding, even when reordering it could yield a match.
        if len(refs) < len(args):
            refs = _expand_sources(args, refs, sources)
            if refs is None:
                continue
            request = dict(request, refs=refs)
        normalized.append(request)
    return calculate(normalized, question, cards)
