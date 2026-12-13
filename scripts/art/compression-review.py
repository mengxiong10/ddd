"""Generate review candidates without changing production art.

UV_CACHE_DIR=/tmp/ddd-uv-cache uv run --with pillow python scripts/art/compression-review.py
"""
from pathlib import Path
from html import escape
import json
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / 'artifacts/compression-review'


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    records = []
    groups = []
    sources = [ROOT / f'public/art/officers/{oid}.webp' for oid in [1, 2, 20, 100]]
    sources += [ROOT / f'public/art/shanhe/{name}.png' for name in [
        'china-map-detailed', 'scroll', 'city-castle-player']]
    for source in sources:
        portrait = source.parent.name == 'officers'
        original = Image.open(source).convert('RGBA')
        original_name = f'{source.stem}-original{source.suffix}'
        (OUT / original_name).write_bytes(source.read_bytes())
        variants = [(original_name, original.width, 'original', source.stat().st_size)]
        sizes = [128, 192, 256] if portrait else [max(original.size)]
        for size in sizes:
            for quality in ([82] if portrait else [82, 90]):
                candidate = original.copy()
                candidate.thumbnail((size, size), Image.Resampling.LANCZOS)
                name = f'{source.stem}-{size}-q{quality}.webp'
                target = OUT / name
                candidate.save(target, 'WEBP', quality=quality, method=6)
                saved = Image.open(target).convert('RGBA')
                assert saved.size == candidate.size
                assert saved.getchannel('A').tobytes() == candidate.getchannel('A').tobytes()
                record = {'source': str(source.relative_to(ROOT)), 'candidate': name,
                          'width': candidate.width, 'height': candidate.height,
                          'quality': quality, 'bytes': target.stat().st_size,
                          'originalBytes': source.stat().st_size,
                          'savedPercent': round(100 * (1 - target.stat().st_size / source.stat().st_size), 1)}
                records.append(record)
                variants.append((name, candidate.width, f'q{quality}', target.stat().st_size))
        cards = []
        for name, width, quality, amount in variants:
            cards.append(f'<figure><figcaption>{width}px · {quality} · {amount / 1024:.1f} KiB</figcaption>'
                         f'<a href="{name}"><img class="large" src="{name}"></a>'
                         f'<p>游戏内 96px 对比</p><img class="actual" src="{name}"></figure>')
        groups.append(f'<section><h2>{escape(str(source.relative_to(ROOT)))}</h2><div class="row">{"".join(cards)}</div></section>')
        if portrait:
            sheet = Image.new('RGB', (4 * 280, 430), '#eee5ce')
            draw = ImageDraw.Draw(sheet)
            for col, (name, width, quality, amount) in enumerate(variants):
                im = Image.open(OUT / name).convert('RGBA').resize((256, 256), Image.Resampling.LANCZOS)
                sheet.paste(im, (col * 280 + 12, 30), im)
                draw.text((col * 280 + 12, 8), f'{width}px {quality} {amount / 1024:.1f}KiB', fill='#382e23')
                im = Image.open(OUT / name).convert('RGBA').resize((96, 96), Image.Resampling.LANCZOS)
                sheet.paste(im, (col * 280 + 90, 320), im)
            sheet.save(OUT / f'{source.stem}-comparison.jpg', quality=95)
    (OUT / 'report.json').write_text(json.dumps(records, ensure_ascii=False, indent=2) + '\n')
    (OUT / 'index.html').write_text('''<!doctype html><html lang="zh-CN"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>山河图片压缩评审</title>
<style>body{background:#eee5ce;color:#382e23;font:16px system-ui;margin:24px}.row{display:flex;flex-wrap:wrap;gap:16px}figure{margin:0;padding:12px;background:#f5eedf;border:1px solid #bca98d}img.large{width:256px;height:256px;object-fit:contain}img.actual{width:96px;height:96px;object-fit:contain}h2{font-size:16px}section{margin:32px 0}a{display:block}</style>
<h1>压缩候选对比</h1><p>原图未修改。头像统一 quality 82，比较 128 / 192 / 256 像素；大图保持尺寸比较 quality 82 / 90。上方放大，下方模拟 96px。点击查看实际文件。</p>'''
        + ''.join(groups) + '</html>')
    print(f'{len(records)} candidates: {OUT / "index.html"}')
    for size in [128, 192, 256]:
        subset = [r for r in records if r['width'] == size and '/officers/' in r['source']]
        avg = sum(r['bytes'] for r in subset) / len(subset)
        print(f'portrait {size}px: average {avg / 1024:.1f} KiB; estimated 295 portraits {avg * 295 / 1024**2:.2f} MiB (4-sample estimate)')


if __name__ == '__main__':
    main()
