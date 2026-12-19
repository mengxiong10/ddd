"""Subset the public Noto Serif SC font locally; never send project text to a font service.

uv run --no-project --with 'fonttools[woff]' python scripts/art/build-ui-font.py /path/to/NotoSerifSC.ttf
"""
from pathlib import Path
import re
import sys
from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

root = Path(__file__).resolve().parents[2]
text = ''.join(
    path.read_text()
    for folder in ('src/ui', 'src/data')
    for path in (root / folder).rglob('*')
    if path.suffix in ('.ts', '.tsx', '.json')
)
chars = set(re.findall(r'[\u3400-\u9fff]', text)) | set(chr(n) for n in range(32, 127)) | set('·—…／％，。！？：；（）「」【】、＋－×÷→←›‹')
font = instantiateVariableFont(TTFont(sys.argv[1]), {'wght': 600}, inplace=True)
options = subset.Options()
options.flavor = 'woff2'
options.recalc_timestamp = False
subsetter = subset.Subsetter(options=options)
subsetter.populate(text=''.join(sorted(chars)))
subsetter.subset(font)
font.flavor = 'woff2'
output = root / 'public/art/shanhe/ui-serif.woff2'
font.save(output)
print(f'{output.name}: {len(chars)} characters, {output.stat().st_size} bytes')
