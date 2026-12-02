"""android/app/zh/strings.json (the Chinese text put into the compiled classes): a string the code compares stays English, and a settings label, which the code
finds its row by, is the same Chinese in every class that holds it."""
import json
import re
import unittest
from pathlib import Path

APP = Path(__file__).resolve().parents[2] / 'android/app'
STR = r'"((?:[^"\\\n]|\\.)*)"'
COMPARED = re.compile(r'\.(?:equals|equalsIgnoreCase|startsWith|endsWith|contains|indexOf|split|replace)\(\s*' + STR + r'|' + STR + r'\.equals(?:IgnoreCase)?\(|\bcase ' + STR)
LABEL = {'SettingsSections': re.compile(r'\br\(\s*' + STR), 'SettingsHelp': re.compile(r'\bput\(\s*m\s*,\s*' + STR)}


def sources():
    return {p: p.read_text(encoding='utf-8') for d in ('main', 'ondevice') for p in sorted((APP / f'src/{d}/java').rglob('*.java'))}


def compared(src):
    return {g for text in src.values() for m in COMPARED.finditer(text) for g in m.groups() if g}


def labels(src):
    return {g for p, text in src.items() if p.stem in LABEL for g in LABEL[p.stem].findall(text)}


def class_of(path): return str(path.with_suffix('')).split('/java/', 1)[1]


class ZhTable(unittest.TestCase):
    def setUp(self):
        self.table = json.loads((APP / 'zh/strings.json').read_text(encoding='utf-8'))
        self.src = sources()

    def test_compared_strings_stay_english(self):
        words = compared(self.src) - labels(self.src) | {g for t in self.src.values() for g in re.findall(r'\bcase ' + STR, t)}
        bad = sorted((c, e) for c, ms in self.table.items() for m in ms.values() for e in m if e in words)
        self.assertEqual(bad, [])

    def test_labels_are_the_same_everywhere(self):
        done = {}
        for c, ms in self.table.items():
            for m in ms.values():
                for e, z in m.items(): done.setdefault(e, {}).setdefault(z, set()).add(c)
        for e in labels(self.src) & set(done):
            with self.subTest(label=e):
                self.assertEqual(len(done[e]), 1, 'two translations')
                for p, text in self.src.items():
                    if f'"{e}"' in text: self.assertIn(e, self.table.get(class_of(p), {}).get('*', {}), p.name)


if __name__ == '__main__':
    unittest.main()
