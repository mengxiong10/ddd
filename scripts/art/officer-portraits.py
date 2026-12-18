"""Encode a generated portrait, validate the catalog, or build review sheets.

python officer-portraits.py save <officer-id> <generated-png>
python officer-portraits.py check
python officer-portraits.py review
Requires Pillow. Image generation itself uses the built-in image_gen tool.
"""
from pathlib import Path
import argparse
import fcntl
import hashlib
import json
import os
import tempfile

from PIL import Image, ImageDraw, ImageFont, ImageOps

ROOT = Path(__file__).resolve().parents[2]
FOLDER = ROOT / 'public/art/officers'
CATALOG = json.loads((ROOT / 'src/data/scenarios/generated/officers.json').read_text())
MANIFEST = FOLDER / 'generation.json'


def digest(file):
    return hashlib.sha256(file.read_bytes()).hexdigest()


def validate(file):
    with Image.open(file) as im:
        im.load()
        if im.format != 'WEBP' or im.size != (512, 512) or im.mode != 'RGBA':
            raise ValueError(f'Invalid WebP format: {file}')
        if im.getchannel('A').getextrema() != (0, 255):
            raise ValueError(f'Expected transparent and opaque pixels: {file}')


def atomic_json(file, data):
    handle, temporary = tempfile.mkstemp(dir=file.parent, suffix='.tmp')
    try:
        with os.fdopen(handle, 'w') as out:
            json.dump(data, out, ensure_ascii=False, indent=2)
            out.write('\n')
        os.replace(temporary, file)
    finally:
        Path(temporary).unlink(missing_ok=True)


def save(oid, source):
    officer = next(o for o in CATALOG if o['id'] == oid)
    target = FOLDER / f'{oid}.webp'
    # Never overwrite a completed portrait. Concurrent jobs serialize manifest updates.
    if target.exists():
        validate(target)
        return {'id': oid, 'status': 'already-saved'}
    with Image.open(source) as image:
        if image.mode != 'RGBA' or image.getchannel('A').getextrema() != (0, 255):
            raise ValueError(f'Generation needs a genuine alpha channel: {source}')
        fitted = ImageOps.contain(image, (512, 512), Image.Resampling.LANCZOS)
    canvas = Image.new('RGBA', (512, 512))
    canvas.alpha_composite(fitted, ((512-fitted.width)//2, 512-fitted.height))
    handle, temporary = tempfile.mkstemp(dir=FOLDER, prefix=f'.{oid}-', suffix='.webp.tmp')
    os.close(handle)
    temp = Path(temporary)
    try:
        canvas.save(temp, 'WEBP', quality=90, method=6)
        validate(temp)
        with open('/tmp/ddd-officer-portrait-manifest.lock', 'w') as lock:
            fcntl.flock(lock, fcntl.LOCK_EX)
            if target.exists():
                validate(target)
                return {'id': oid, 'status': 'already-saved'}
            manifest = json.loads(MANIFEST.read_text())
            asset = {'id': oid, 'name': officer['name'], 'file': target.name,
                     'source': str(source), 'size': [512, 512], 'bytes': temp.stat().st_size,
                     'sha256': digest(temp)}
            # Register provenance first. A crash before rename can safely be retried.
            manifest['assets'] = sorted([a for a in manifest['assets'] if a['id'] != oid] + [asset], key=lambda a:a['id'])
            atomic_json(MANIFEST, manifest)
            os.replace(temp, target)
    finally:
        temp.unlink(missing_ok=True)
    return {'id': oid, 'name': officer['name'], 'bytes': asset['bytes'], 'status': 'saved'}


def check(allow_incomplete=False):
    manifest = json.loads(MANIFEST.read_text())
    assets = {a['id']:a for a in manifest['assets']}
    expected = {o['id'] for o in CATALOG}
    actual = {int(f.stem) for f in FOLDER.glob('*.webp')}
    missing = sorted(expected-actual)
    if actual-expected:
        raise ValueError(f'Unexpected files: {actual-expected}')
    seen = {}
    for oid in sorted(actual):
        file = FOLDER / f'{oid}.webp'
        validate(file)
        h = digest(file)
        if assets[oid]['sha256'] != h:
            raise ValueError(f'Manifest mismatch: {oid}')
        if h in seen:
            raise ValueError(f'Duplicate portraits: {oid} / {seen[h]}')
        seen[h] = oid
    for a in manifest['preservedPortraits']:
        if digest(FOLDER / f"{a['id']}.webp") != a['sha256']:
            raise ValueError(f'Existing portrait changed: {a["id"]}')
    print(json.dumps({'total': len(expected), 'complete':len(actual), 'missing':missing,
                      'bytes':sum((FOLDER/f'{oid}.webp').stat().st_size for oid in actual)},ensure_ascii=False))
    if missing and not allow_incomplete:
        raise SystemExit(1)


def review():
    out = ROOT / 'artifacts/officer-portraits'
    out.mkdir(parents=True, exist_ok=True)
    font_path = Path('/usr/share/fonts/opentype/unifont/unifont.otf')
    font = ImageFont.truetype(str(font_path), 16) if font_path.exists() else ImageFont.load_default()
    files = [o for o in CATALOG if (FOLDER/f"{o['id']}.webp").exists()]
    groups = [files[start:start+49] for start in range(0,len(files),49)]
    # Keep the final single person with the preceding sheet.
    if len(groups) > 1 and len(groups[-1]) == 1:
        groups[-2].extend(groups.pop())
    for index,group in enumerate(groups):
        sheet = Image.new('RGB',(7*160,((len(group)+6)//7)*182),'#eee9dd')
        draw = ImageDraw.Draw(sheet)
        for i,o in enumerate(group):
            with Image.open(FOLDER/f"{o['id']}.webp") as image:
                thumb = image.resize((154,154),Image.Resampling.LANCZOS)
            x,y=(i%7)*160,(i//7)*182
            sheet.paste(thumb,(x+3,y),thumb)
            draw.text((x+6,y+157),f"{o['id']} {o['name']}",font=font,fill='#342a20')
        sheet.save(out/f'review-officers-{index+1}.webp','WEBP',quality=90,method=6)
    featured_ids = [90,91,97,125,127,138,139,158,164,167,180,185,195,239,250,251,287,292,294]
    featured = [o for oid in featured_ids for o in files if o['id'] == oid]
    if featured:
        sheet = Image.new('RGB',(7*160,((len(featured)+6)//7)*182),'#eee9dd')
        draw = ImageDraw.Draw(sheet)
        for i,o in enumerate(featured):
            with Image.open(FOLDER/f"{o['id']}.webp") as image:
                thumb = image.resize((154,154),Image.Resampling.LANCZOS)
            x,y=(i%7)*160,(i//7)*182
            sheet.paste(thumb,(x+3,y),thumb)
            draw.text((x+6,y+157),f"{o['id']} {o['name']}",font=font,fill='#342a20')
        sheet.save(out/'review-officers-featured.webp','WEBP',quality=90,method=6)
    print(json.dumps({'reviewedFiles':len(files),'sheets':len(groups)}))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('command', choices=['save','check','review'])
    parser.add_argument('id', type=int, nargs='?')
    parser.add_argument('source', type=Path, nargs='?')
    parser.add_argument('--allow-incomplete', action='store_true', help='validate all existing files while reporting missing portraits')
    args = parser.parse_args()
    if args.command == 'save':
        if args.id is None or args.source is None:
            parser.error('save requires <id> <generated-png>')
        print(json.dumps(save(args.id,args.source),ensure_ascii=False))
    elif args.command == 'check':
        check(args.allow_incomplete)
    else:
        review()
