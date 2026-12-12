import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const folder = path.join(root, 'public/art/officers')
const read = (p) => JSON.parse(fs.readFileSync(path.join(root, p), 'utf8'))
const catalog = read('src/data/scenarios/generated/officers.json')
const previous = read('public/art/officers/prompts.json')
const manifest = read('public/art/officers/generation.json')
const stats = new Map()
for (let p = 1; p <= 4; p++) {
  for (const o of read(`src/data/scenarios/generated/period-${p}.json`).officers) {
    if (!stats.has(o.id)) stats.set(o.id, o)
  }
}

// Artistic character briefs, not new facts in the scenario/domain model.
const distinct = {
  李儒: 'lean middle-aged strategist, narrow sharp face, thin moustache, pointed black beard, calculating half-lidded eyes, black scholar cap and dark plum robes',
  华雄: 'towering broad-shouldered warrior, rugged square face, coarse black beard, bronze helmet with dark red plume, heavy iron lamellar armor, fierce steady stare',
  张辽: 'disciplined mature commander, angular handsome face, neatly trimmed moustache and pointed beard, dark steel helmet with subtle blue plume, indigo cloak over bronze lamellar armor',
  高顺: 'stern quiet career soldier, square face, close short beard, plain iron helmet and tightly layered dark armor, restrained olive cloak',
  王允: 'elderly refined minister, narrow deeply lined face, long silver beard, tall modest black Han official cap, muted brown and ivory robes',
  荀攸: 'mature calm strategist, rectangular face, sparse neat beard, thoughtful inward gaze, low black scholar cap, pale blue and grey silk',
  夏侯渊:
    'sturdy fast-moving veteran, broad face, thick short beard, weathered bronze helmet and navy-red cloak, alert intense eyes',
  曹仁: 'stocky resolute defender, broad square jaw, dense short beard, modest bronze helmet and heavy dark armor, deep rust cloak',
  颜良: 'powerful warrior, long broad face, dark beard and thick brows, bronze war helmet with muted red plume and substantial armor',
  文丑: 'rugged muscular warrior, wide nose, strongly asymmetrical battle-worn face, rough beard, iron helmet and dark leather lamellar, ochre cloak',
  田丰: 'elderly scholarly adviser, thin stern face, grey forked beard, narrow eyes, plain black cap, desaturated jade robes and ivory collar',
  沮授: 'mature dignified adviser, long oval face, refined black beard, high forehead, dark scholar cap, smoky violet and cream robes',
  许攸: 'lean shrewd adviser, narrow moustache and short pointed beard, expressive alert eyes, black cloth cap, muted ochre silk robe',
  程普: 'elderly battle-hardened commander, weathered bronze skin, short silver beard and moustache, old bronze helmet, dark rust and grey armor',
  黄盖: 'robust elderly warrior, broad lined face, dense white beard, bronze helmet with plain red knot, dark weathered lamellar and muted crimson cape',
  马超: 'striking young clean-shaven handsome warrior, bright steady gaze, silver-white helmet with pale plume safely contained in frame, silver lamellar and ivory cloak',
  庞德: 'strong tanned frontier warrior, thick black moustache and square beard, leather-trimmed bronze helmet, dark iron armor and muted ochre cape',
  陈圭: 'very elderly frail scholar, deeply lined narrow face, white sparse beard, low black scholar cap, layered pale grey and moss robes',
  陈登: 'composed mature intellectual, narrow handsome face, neat moustache and chin beard, small black scholar cap, desaturated teal robes',
  太史慈:
    'athletic upright youthful commander, firm brows, small neat moustache, bronze military helmet with restrained white tuft, dark bronze armor and muted jade cloak',
  陈宫: 'earnest mature strategist, long narrow face, long black beard, stern contemplative brows, folded black scholar cap and grey-green robes',
  典韦: 'very muscular imposing guard, broad rugged shaved-looking forehead under simple tied cloth headband, heavy brows, coarse short beard, huge shoulders in heavy iron armor, earthy brown cloak',
  关羽: 'Guan Yu, exceptionally long magnificent flowing black beard, warm russet-red face, long phoenix-shaped eyes and strong arched brows, green cloth headwrap, deep jade-green robe over subtle lamellar armor, solemn noble bearing; no weapon needed',
  张飞: 'Zhang Fei, enormous broad-shouldered warrior, dark warm skin, round fierce eyes, dense curly black beard, untamed eyebrows, black headcloth and heavy dark armor with restrained crimson, forceful larger-than-life face',
  甘宁: 'rakish athletic river warrior, tan handsome face, short moustache, small bronze bell ornament at shoulder, tied cloth headband with restrained feathers, richly patterned muted blue cloak over leather armor',
  严颜: 'elderly indomitable general, white thick moustache and beard, broad lined face, weathered bronze helmet, iron-grey lamellar and jade cloak',
  凌统: 'young bold commander, clean-shaven angular face, sharp energetic eyes, bronze helmet with crimson tassel, dark armor and muted red cloak',
  陆逊: 'youthful elegant clean-shaven scholar-general, slender oval face, calm observant eyes, small black scholar crown, pale jade and ivory robes with discreet armor at shoulder',
  程昱: 'tall severe elderly strategist, bony long face, long dark-grey beard, upright dark cap, muted indigo robes, penetrating eyes',
  吕蒙: 'mature athletic commander with thoughtful scholarly eyes, strong jaw and short neat beard, modest black military cap, desaturated jade cloak and bronze armor',
  费祎: 'slender refined middle-aged minister, neat sparse moustache, narrow beard, gentle alert eyes, low black scholar cap, pale blue and ivory robes',
  马良: 'refined young scholarly adviser with DISTINCTIVE WHITE EYEBROWS, neat black moustache and small beard, black scholar headpiece, muted blue and ivory robes',
  庞统: 'Pang Tong, unconventional clever scholar, broad irregular face with heavy eyebrows, short unruly beard, modest dark cloth scholar cap, plain ochre and olive robes, keen humorous gaze, respectful expressive portrait',
  郭嘉: 'Guo Jia, brilliant slender youthful strategist, pale lean handsome face, faint moustache and small chin beard, relaxed knowing eyes, simple black scholar cap, pale smoky blue and ivory robes',
  贾诩: 'Jia Xu, elderly calculating strategist, thin long face, narrow calm eyes, long sparse grey beard, plain black cap, muted charcoal and plum robes',
  徐庶: 'Xu Shu, mature slender strategist with a hint of former swordsman, neat dark beard, angular face, black scholar cap, deep blue-green and ivory robes',
  许褚: 'Xu Chu, enormous stocky tiger-like guard, broad full tanned face, thick neck, strong brows, coarse short beard, simple dark headwrap, massive bronze lamellar and ochre cloak',
  荀彧: 'Xun Yu, exceptionally elegant mature scholar, refined oval face, graceful brows, neatly groomed narrow black beard, tall understated black scholar crown, ivory robes with muted jade trim',
  法正: 'Fa Zheng, lean sharp-featured middle-aged strategist, thin black moustache and small pointed beard, intent shrewd eyes, low black cap, muted plum and grey robes',
  张松: 'Zhang Song, small-framed intellectual, high forehead, prominent nose, irregular narrow face, sparse beard, low black scholar cap, plain olive and cream robes, keen eyes, respectful non-caricature',
  杨修: 'Yang Xiu, youthful aristocratic scholar, slender handsome face, small thin moustache, lively clever eyes, small black headpiece, cream and pale ochre silk robe',
  于禁: 'Yu Jin, mature strict commander, square jaw, close neat beard, straight brows, low dark military cap, steel-grey armor and muted blue cloak',
  夏侯敦:
    'Xiahou Dun, mature muscular commander with one eye covered by a plain dark eyepatch, rugged face, black moustache and short beard, bronze helmet and indigo-red cape over dark armor',
  张昭: 'Zhang Zhao, elderly stern minister, long straight silver beard, narrow deeply lined face, black scholar crown, pale grey and dark jade court robes',
  周仓: 'Zhou Cang, burly dark-complexioned loyal warrior, thick curly black beard, rough black cloth headwrap, dark brown leather armor and worn green cloak',
  周泰: 'Zhou Tai, battle-scarred muscular mature warrior, small old healed scars on cheek, rough short beard, plain bronze helmet, dark lamellar armor and smoky blue cloak',
  诸葛谨:
    'Zhuge Jin, mature scholar with exceptionally long narrow face, calm brows, fine long beard, black scholar cap, pale ochre and moss-green robes',
  诸葛亮:
    'Zhuge Liang, elegant mature strategist, slender long face, wise calm eyes, fine long black beard, unmistakable black-and-ivory tall scholar headwrap, layered ivory and pale blue robes, a white feather fan held low at chest with hand visible',
  钟繇: 'elderly refined calligrapher minister, long silver-grey beard, narrow face and deep thoughtful eyes, modest black scholar cap, muted cream and indigo robes',
  徐晃: 'Xu Huang, disciplined broad-jawed commander, neatly squared beard, plain white cloth headwrap, dark bronze armor and cream-grey cape',
  张郃: 'Zhang He, graceful athletic veteran, narrow handsome face, small neat moustache and short beard, elegant bronze helmet with restrained violet plume, dark armor and muted violet cloak',
  赵云: 'Zhao Yun, youthful handsome clean-shaven commander, elegant strong face, upright calm gaze, silver-white helmet with pale blue knot and white plume, silver lamellar armor and muted white-blue cloak',
  王平: 'Wang Ping, solid practical mature general, weathered square face, short black beard, simple bronze helmet, dark green cloak and workmanlike iron armor',
  魏延: 'Wei Yan, fierce mature commander, broad russet-tan face, thick long black beard, swept thick brows, dark bronze helmet, deep muted crimson cloak and dark armor',
  鲁肃: 'Lu Su, kindly broad-faced mature scholar, neat short beard, relaxed thoughtful brows, black cloth cap, muted taupe and jade robes',
  黄忠: 'Huang Zhong, vigorous elderly archer general, broad lined face, long white beard and moustache, bronze helmet with pale plume, desaturated golden-ochre armor and cream cloak',
  管辂: 'young diviner scholar, slender thoughtful face, short fine moustache, plain grey cloth cap, muted ink-blue and cream robes, small closed bamboo slip held low',
  华佗: 'Hua Tuo, elderly compassionate physician, lined slender face, white long beard, simple grey cloth headwrap, plain pale green and ivory linen robes, small herb pouch at shoulder, no medical text',
  通宵虫:
    'original fictional human scout character, youthful slim man with sharp lively eyes, slight mischievous smile, short untidy black hair under simple cloth headband, plain muted indigo traveler robes, no insect body',
  南方小鬼:
    'original fictional human scout character, young lean tanned man, short black hair tied up, alert playful eyes, dark green cloth headband, earth-tone traveler vest and woven sash, fully human, no ghost effects',
  周瑜: 'Zhou Yu, striking handsome young clean-shaven scholar-general, graceful oval face, assured intelligent eyes, elegant bronze military crown with restrained crimson knot, muted crimson and ivory robe over light dark armor',
  胡车儿:
    'very muscular powerful tan-skinned guard, broad nose and short coarse beard, tied dark headband, simple leather lamellar and earth-tone cloak, dignified grounded face',
  马岱: 'young handsome frontier commander, light short moustache, sharp steady eyes, silver-bronze helmet with pale plume, muted teal cape and light lamellar',
  刘琦: 'young slender pale prince, narrow gentle face, faint moustache, uncertain thoughtful eyes, small black court cap and pale blue silk robes',
  邓芝: 'mature composed diplomat, slender oval face, narrow neat beard, black scholar cap, muted pale jade and grey robes',
  刘琮: 'very young prince, smooth round face, no beard, worried innocent eyes, small court headpiece, muted blue-grey silk and cream collar',
  邢道荣:
    'very burly boastful warrior, round fierce eyes and coarse beard, substantial bronze helmet with red knot, heavy dark lamellar and ochre cloak',
  刑道荣:
    'very burly boastful warrior, round fierce eyes and coarse beard, substantial bronze helmet with red knot, heavy dark lamellar and ochre cloak',
  夏侯霸:
    'middle-aged battle-ready commander, broad angular face, short thick beard, dark steel helmet, smoky blue cloak and bronze armor',
  曹植: 'Cao Zhi, youthful handsome poet prince, slender pale face, expressive thoughtful eyes, fine faint moustache, small gold-edged court crown, pale ivory silk robe with muted indigo ornament',
  蒋干: 'slender scholarly middle-aged envoy, small thin moustache and pointed beard, narrow expressive face, black cloth cap, pale ochre and ivory robe',
  刘封: 'young athletic strong prince, square handsome face, very short moustache, bronze military crown, muted green cloak and dark lamellar',
  孙尚香:
    'Sun Shangxiang, adult Chinese woman warrior in her late twenties, dignified oval face and confident alert eyes, black hair in high practical bun with understated bronze hairpiece, muted crimson cloak and bronze lamellar over cream tunic, no beard, no male helmet, no cleavage',
  邓艾: 'Deng Ai, mature pragmatic military strategist, square weathered face, short salt-and-pepper beard, plain bronze helmet, muted slate-blue cape and dark armor',
  钟会: 'Zhong Hui, young aristocratic strategist, elegant narrow handsome face, thin moustache and small pointed beard, self-assured calculating eyes, black scholar crown, ivory and deep blue robes',
  司马懿:
    'Sima Yi, thin mature strategist, narrow long face, sharply watchful deep-set eyes, thin black-grey moustache and long narrow beard, tall plain dark scholar cap, muted charcoal and blue-grey robes',
  姜维: 'Jiang Wei, handsome youthful scholar-general, slender strong face, clean-shaven, earnest intelligent eyes, restrained silver-bronze military headpiece, muted jade and cream clothing with light silver lamellar',
  陆抗: 'Lu Kang, young composed scholar-general, graceful oval face, thin neat moustache, small black scholar-military cap, pale blue and ivory robe over discreet armor',
  诸葛均:
    'young quiet scholar, slender oval face, faint beard, simple black cloth scholar cap, pale moss-green and cream linen robes',
  曹彰: 'Cao Zhang, strong young warrior prince, broad face, coarse reddish-brown short beard and brows, bronze military helmet, muted golden ochre cloak and dark armor',
  司马师:
    'Sima Shi, mature aristocratic strategist, slender stern face, one eye subtly clouded, neat thin moustache and pointed beard, tall black crown, muted indigo and ivory silk',
  司马昭:
    'Sima Zhao, composed mature strategist, strong long face, neat black moustache and medium beard, calculating eyes, black court crown, muted charcoal-blue brocade',
  郝昭: 'Hao Zhao, stoic middle-aged defender, broad square face, strong brows, short black beard, plain steel helmet, austere dark lamellar and grey cloak',
  关兴: 'Guan Xing, young upright warrior, long handsome face with warm tan complexion, modest short black beard rather than father long beard, green cloth headpiece, muted jade cloak and bronze armor',
  张苞: 'Zhang Bao, young powerfully built warrior, broad square face, strong bushy brows, short rough black beard, dark headband, heavy dark lamellar and rust cloak',
  沙摩柯:
    'Sha Moke, powerful southern frontier warrior, broad tanned face, thick black beard, practical dark hair knot with small feather and bronze ornament, earth-tone leather and woven armor, respectful dignified bearing',
  诸葛恪:
    'Zhuge Ke, self-assured young scholarly minister, long broad face, short neat moustache and chin beard, prominent eyes, black scholar crown, dark jade and pale ochre robes',
  朵思大王:
    'southern frontier chieftain, mature broad tan face, thick dark beard, dark feathered headband and bronze ear ornaments, muted dark green woven and leather armor, thoughtful stern gaze, respectful portrait',
  金环三结:
    'southern frontier commander, strong middle-aged tan face, dense short beard, three small bronze rings decorating tied hair band, ochre and dark brown leather armor, respectful portrait',
  孟优: 'young southern frontier warrior related to Meng Huo but distinct youthful oval face, short beard and wide alert eyes, simple feathered headband, earth-tone leather and woven vest',
  祝融夫人:
    'Lady Zhurong, powerful adult Chinese woman warrior in her thirties, sun-kissed tan skin, proud strong oval face and sharp eyes, black hair half tied with bronze ornaments and restrained feathers, rust-red cape and earth-tone leather lamellar over full cream tunic, no beard, respectful dignified practical clothing, no cleavage',
  带来洞主:
    'southern frontier commander, lean tanned long face, short dark beard, black hair tied with bronze bead headband, muted grey-green woven and dark leather armor, respectful portrait',
  董荼那:
    'southern frontier warrior, broad tanned face with heavy brows, short coarse beard, practical feathered dark headband, subdued rust and brown leather armor, respectful portrait',
  阿会喃:
    'southern frontier commander, narrow tanned face, prominent cheekbones, moustache and small pointed beard, simple bronze-decorated headband, muted teal woven and leather armor, respectful portrait',
  忙牙长:
    'southern frontier warrior, powerfully built mature man, round tanned face, dense black beard, modest dark feather and bronze hair band, dark ochre and rust leather armor, respectful portrait',
  羊祜: 'Yang Hu, refined mature scholar-general, long graceful face, neatly trimmed beard and calm gentle eyes, plain black scholar crown, ivory and pale jade robes',
  何晏: 'He Yan, youthful elegant pale handsome scholar, delicate narrow face, very faint moustache, poised reserved eyes, small black court headpiece, cream and pale grey silk robes',
  曹叡: 'Cao Rui, young dignified emperor, pale oval face, fine narrow moustache and short beard, elaborate but restrained gold-edged black crown, muted indigo and ochre brocade',
}

const faces = [
  'long angular face with high cheekbones',
  'broad square face and firm jaw',
  'slender oval face with high forehead',
  'round sturdy face and broad nose',
  'narrow rectangular face with prominent nose',
  'wide weathered face with deep-set eyes',
  'graceful oval face and straight brows',
  'lean triangular face with sharp cheekbones',
  'full round face with gentle brows',
  'strong oblong face and heavy eyebrows',
  'long slender face with slightly curved brows',
]
const facialHair = [
  'neat narrow moustache and pointed chin beard',
  'thick short squared black beard',
  'fine moustache and sparse modest beard',
  'medium forked black beard',
  'carefully trimmed moustache and chin whiskers',
  'long smooth dark beard',
  'rough short dark beard',
  'slim straight moustache and small goatee',
]
const palettes = [
  'muted jade and ivory',
  'smoky indigo and pale ochre',
  'earthy umber and cream',
  'desaturated rust-red and charcoal',
  'slate-blue and warm grey',
  'muted olive and tan',
  'dusty violet and bronze',
  'pale sage and ink-grey',
  'muted teal and ochre',
  'dark plum and pale linen',
  'cream and dark blue',
  'moss-green and warm brown',
  'faded crimson and steel-grey',
]
const eyes = [
  'calm observant eyes',
  'resolute straightforward gaze',
  'thoughtful reserved expression',
  'watchful attentive eyes',
  'confident steady gaze',
  'gentle serious eyes',
  'stern introspective gaze',
  'alert expressive brows',
  'quiet determined eyes',
]
const base = previous.jobs[0].prompt.split(' Subject: ')[0]
for (const o of catalog) {
  if (previous.jobs.some((j) => j.id === o.id) || fs.existsSync(path.join(folder, `${o.id}.webp`)))
    continue
  const s = stats.get(o.id)
  const military = s.force >= s.intelligence || s.force >= 75
  const role = military ? 'military officer' : 'scholarly adviser or civil officer'
  const age = [28, 34, 39, 44, 49, 54][o.id % 6]
  const generic = `Chinese man around ${age}, ${role}, ${faces[o.id % faces.length]}, ${facialHair[Math.floor(o.id / 3) % facialHair.length]}, ${eyes[Math.floor(o.id / 7) % eyes.length]}. ${military ? ['practical bronze helmet and overlapping dark lamellar armor', 'tied dark military headcloth and bronze leather lamellar', 'restrained steel helmet and practical iron armor', 'small bronze military crown and a shoulder cloak over lamellar'][o.id % 4] : ['folded plain black scholar cap and layered Han silk robes', 'modest black court headpiece and flowing linen-silk robes', 'low black cloth cap and understated embroidered scholar robes', 'upright simple dark official cap and layered court robes'][o.id % 4]}; ${palettes[o.id % palettes.length]} colors. Distinct individual facial identity, historically inspired artistic interpretation; not a copy of the reference face.`
  const description = distinct[o.name] ?? generic
  previous.jobs.push({
    id: o.id,
    name: o.name,
    prompt: `${base} Subject: ${o.name}. ${description}. Keep head and headpiece complete inside square frame with a small transparent margin; no writing anywhere.`,
  })
}
previous.jobs.sort((a, b) => a.id - b.id)
manifest.preservedPortraits ??= manifest.assets.map(({ id, sha256 }) => ({ id, sha256 }))
fs.writeFileSync(path.join(folder, 'prompts.json'), JSON.stringify(previous, null, 2) + '\n')
fs.writeFileSync(path.join(folder, 'generation.json'), JSON.stringify(manifest, null, 2) + '\n')
const missing = catalog.filter((o) => !fs.existsSync(path.join(folder, `${o.id}.webp`)))
console.log(
  JSON.stringify({
    total: catalog.length,
    existing: catalog.length - missing.length,
    missing: missing.length,
    jobs: previous.jobs.length,
  })
)
