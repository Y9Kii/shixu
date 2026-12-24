import unittest

from .catalog import lookup


class CatalogTest(unittest.TestCase):
    def test_identity(self):
        for name, cut in {"鸡翅中": "midWing", "鸡中翅": "midWing", "鸡整翅": "wholeWing",
                          "三节翅": "wholeWing", "二节翅": "twoJointWing", "鸡翅根": "wingRoot",
                          "鸡翅尖": "wingTip", "鸡翅": "wing", "鸡腿": "leg", "排骨": "porkRibs"}.items():
            group, = lookup(name)
            self.assertEqual(group["cut"], cut)
            self.assertEqual(group["basis"], "gross")
            if cut in {"midWing", "wingRoot", "wingTip"}:
                self.assertEqual(group["references"], [])
                self.assertIn("确认", group["notice"])
        self.assertEqual(lookup("鸡翅中"), lookup("鸡中翅"))
        self.assertEqual(lookup("生菜")[0]["name"], "生菜")
        self.assertEqual(lookup("虾")[0]["references"], [])
        self.assertEqual(lookup("虾仁")[0]["references"][0]["catalog_id"], "usda:174210")
        self.assertEqual(lookup("鸡翅")[0]["references"][0]["code"], "05100")
        self.assertEqual(lookup("鸡翅")[0]["references"][0]["conversions"][0]["low"], 0.62)
        self.assertEqual(lookup("鸡整翅")[0]["references"][0]["conversions"], [])
        self.assertEqual(lookup("二節翅(肉雞)")[0]["references"][0]["code"], "I0406102")
        self.assertEqual(lookup("带皮鸡整翅")[0]["references"][0]["code"], "I0406203")
        self.assertEqual(lookup("去骨去皮鸡腿")[0]["basis"], "edible")
        for name in ("熟鸡腿", "烤鸡翅", "去皮鸡整翅", "带皮鸡腿", "生米饭", "熟大米"):
            self.assertEqual(lookup(name)[0]["references"], [], name)
        self.assertTrue(lookup("去皮鸡胸肉")[0]["references"])
        self.assertTrue(lookup("水煮鸡蛋")[0]["references"])
        self.assertTrue(lookup("米饭")[0]["references"])
        self.assertEqual(lookup("' OR 1=1 --"), [])
