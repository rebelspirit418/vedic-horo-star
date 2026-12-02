/* Jyotish core: Swiss Ephemeris positions + panchang + yogas. Requires window.SWE (initialised @swisseph/browser). */
var JC = (function () {
  var D = Math.PI / 180, n360 = function (x) { return ((x % 360) + 360) % 360; };
  var SEB = { Su: 0, Mo: 1, Me: 2, Ve: 3, Ma: 4, Ju: 5, Sa: 6, Ra: 11 };
  var AYAN = { lahiri: 1, raman: 3, kp: 5 };
  var EXALT = { Su: 0, Mo: 1, Ma: 9, Me: 5, Ju: 3, Ve: 11, Sa: 6 };
  var OWN = { Su: [4], Mo: [3], Ma: [0, 7], Me: [2, 5], Ju: [8, 11], Ve: [1, 6], Sa: [9, 10] };
  var COMB = { Mo: [12, 12], Ma: [17, 17], Me: [14, 12], Ju: [11, 11], Ve: [10, 8], Sa: [15, 15] };
  var jdFromMs = function (ms) { return ms / 864e5 + 2440587.5; };

  // Sidereal positions. Returns {As,Su,...,Ke, ay, speed:{}}
  function compute(jdUT, lat, lon, ayan) {
    var s = window.SWE; s.setSiderealMode(AYAN[ayan || 'lahiri'] || 1);
    var o = { speed: {} };
    for (var k in SEB) { var p = s.calculatePosition(jdUT, SEB[k], 4 | 256 | 65536); o[k] = n360(p.longitude); o.speed[k] = p.longitudeSpeed; }
    o.Ke = n360(o.Ra + 180); o.speed.Ke = o.speed.Ra;
    o.As = n360(s.calculateHouses(jdUT, lat, lon, 'W').ascendant - s.getAyanamsaExUt(jdUT, 4));
    o.ay = s.getAyanamsa(jdUT);
    return o;
  }

  // Sunrise (UTC ms) on the solar day containing ms; null for polar day/night
  function riseOn(dayIdx, lat, lon) {
    var n = dayIdx + 2440587.5 + 0.5 - 2451545 + 0.0008, J = n - lon / 360;
    var M = n360(357.5291 + 0.98560028 * J), C = 1.9148 * Math.sin(M * D) + 0.02 * Math.sin(2 * M * D) + 0.0003 * Math.sin(3 * M * D);
    var L = n360(M + C + 282.9372), Jt = 2451545 + J + 0.0053 * Math.sin(M * D) - 0.0069 * Math.sin(2 * L * D);
    var sd = Math.sin(L * D) * Math.sin(23.4397 * D), cd = Math.cos(Math.asin(sd));
    var cw = (Math.sin(-0.833 * D) - Math.sin(lat * D) * sd) / (Math.cos(lat * D) * cd);
    if (cw < -1 || cw > 1) return null;
    return (Jt - Math.acos(cw) / D / 360 - 2440587.5) * 864e5;
  }
  function lastSunrise(ms, lat, lon) {
    var day = Math.floor((ms + lon / 360 * 864e5) / 864e5);
    for (var i = 0; i < 3; i++) { var r = riseOn(day - i, lat, lon); if (r !== null && r <= ms) return r; }
    return null;
  }

  function info(pos) {
    var P = {}, ls = Math.floor(pos.As / 30);
    ['Su', 'Mo', 'Ma', 'Me', 'Ju', 'Ve', 'Sa', 'Ra', 'Ke'].forEach(function (k) {
      var lon = pos[k], sg = Math.floor(lon / 30), p = { lon: lon, sign: sg, house: (sg - ls + 12) % 12 + 1 };
      p.retro = k === 'Ra' || k === 'Ke' ? true : (pos.speed ? pos.speed[k] < 0 : false);
      p.dig = EXALT[k] === sg ? 'exalt' : EXALT[k] !== undefined && (EXALT[k] + 6) % 12 === sg ? 'debil' : OWN[k] && OWN[k].indexOf(sg) >= 0 ? 'own' : '';
      if (COMB[k]) p.comb = Math.abs(n360(lon - pos.Su + 180) - 180) <= COMB[k][p.retro ? 1 : 0];
      P[k] = p;
    });
    return P;
  }

  function panchang(pos, utcMs, lat, lon) {
    var el = n360(pos.Mo - pos.Su), t = Math.floor(el / 12), k = Math.floor(el / 6);
    return {
      tithi: t, paksha: t < 15 ? 0 : 1,
      nak: Math.floor(pos.Mo / (40 / 3)), pada: Math.floor((pos.Mo % (40 / 3)) / (10 / 3)) + 1,
      yoga: Math.floor(n360(pos.Su + pos.Mo) / (40 / 3)),
      karana: k === 0 ? 7 : k >= 57 ? 8 + (k - 57) : (k - 1) % 7,
      rise: lastSunrise(utcMs, lat, lon)
    };
  }

  // returns [[key, good, detail_ru, detail_en]]
  function yogas(pos) {
    var P = info(pos), out = [];
    var fm = function (k) { return (P[k].sign - P.Mo.sign + 12) % 12 + 1; };
    var kendra = function (h) { return h === 1 || h === 4 || h === 7 || h === 10; };
    if (kendra(fm('Ju'))) out.push(['gaja', 1, 'Юпитер в ' + fm('Ju') + '-м доме от Луны', 'Jupiter in house ' + fm('Ju') + ' from the Moon']);
    if (P.Su.sign === P.Me.sign) out.push(['budha', 1, P.Me.comb ? 'Меркурий сожжён — ослаблена' : 'Солнце и Меркурий в одном знаке', P.Me.comb ? 'Mercury combust — weakened' : 'Sun and Mercury in one sign']);
    if (P.Mo.sign === P.Ma.sign || fm('Ma') === 7) out.push(['chandra', 1, 'Луна и Марс в соединении или оппозиции', 'Moon and Mars conjunct or opposite']);
    var MP = { Ma: 'ruchaka', Me: 'bhadra', Ju: 'hamsa', Ve: 'malavya', Sa: 'shasha' };
    for (var k in MP) if (kendra(P[k].house) && (P[k].dig === 'exalt' || P[k].dig === 'own'))
      out.push([MP[k], 1, P[k].house + '-й дом, ' + (P[k].dig === 'exalt' ? 'экзальтация' : 'свой знак'), 'house ' + P[k].house + ', ' + (P[k].dig === 'exalt' ? 'exalted' : 'own sign')]);
    var seven = ['Ma', 'Me', 'Ju', 'Ve', 'Sa'];
    var near = seven.filter(function (k) { var h = fm(k); return h === 2 || h === 12 || h === 1; });
    if (!near.length) {
      var canc = kendra(P.Mo.house) || seven.some(function (k) { return kendra(fm(k)); });
      out.push(['kema', 0, canc ? 'Есть отмена: планеты в кендрах от Луны' : 'Нет планет во 2-м, 12-м и с Луной', canc ? 'Cancelled: planets in kendras from the Moon' : 'No planets in 2nd, 12th or with the Moon']);
    }
    var md = [1, 2, 4, 7, 8, 12], fL = md.indexOf(P.Ma.house) >= 0, fM = md.indexOf(fm('Ma')) >= 0;
    if (fL || fM) {
      var c = P.Ma.dig === 'own' || P.Ma.dig === 'exalt';
      out.push(['mangal', 0, (fL ? 'Марс в ' + P.Ma.house + '-м от Лагны' : 'Марс') + (fM ? ', в ' + fm('Ma') + '-м от Луны' : '') + (c ? '. Отмена: Марс в своём знаке/экзальтации' : ''),
        (fL ? 'Mars in house ' + P.Ma.house + ' from Lagna' : 'Mars') + (fM ? ', ' + fm('Ma') + ' from the Moon' : '') + (c ? '. Cancelled: Mars in own/exalted sign' : '')]);
    }
    var side = ['Su', 'Mo', 'Ma', 'Me', 'Ju', 'Ve', 'Sa'].map(function (k) { return n360(pos[k] - pos.Ra) < 180; });
    if (side.every(Boolean) || side.every(function (x) { return !x; })) out.push(['kala', 0, 'Все семь планет по одну сторону оси Раху–Кету', 'All seven planets on one side of the Rahu–Ketu axis']);
    return out;
  }

  var T = {
    ru: {
      TITHI: ['Пратипада', 'Двития', 'Трития', 'Чатуртхи', 'Панчами', 'Шаштхи', 'Саптами', 'Аштами', 'Навами', 'Дашами', 'Экадаши', 'Двадаши', 'Трайодаши', 'Чатурдаши'], PUR: 'Пурнима', AMA: 'Амавасья', PAK: ['Шукла', 'Кришна'],
      YOGA: ['Вишкумбха', 'Прити', 'Аюшман', 'Саубхагья', 'Шобхана', 'Атиганда', 'Сукарма', 'Дхрити', 'Шула', 'Ганда', 'Вриддхи', 'Дхрува', 'Вьягхата', 'Харшана', 'Ваджра', 'Сиддхи', 'Вьятипата', 'Варияна', 'Паригха', 'Шива', 'Сиддха', 'Садхья', 'Шубха', 'Шукла', 'Брахма', 'Индра', 'Вайдхрити'],
      KAR: ['Бава', 'Балава', 'Каулава', 'Тайтила', 'Гара', 'Ваниджа', 'Вишти', 'Кимстугхна', 'Шакуни', 'Чатушпада', 'Нага'],
      VARA: ['Равивара (вс)', 'Сомавара (пн)', 'Мангалавара (вт)', 'Будхавара (ср)', 'Гурувара (чт)', 'Шукравара (пт)', 'Шанивара (сб)'],
      YG: { gaja: ['Гаджа-Кесари', 'Мудрость, уважение, устойчивость.'], budha: ['Будха-Адитья', 'Интеллект, красноречие, обучаемость.'], chandra: ['Чандра-Мангала', 'Предприимчивость, умение зарабатывать.'],
        ruchaka: ['Ручака', 'Махапуруша Марса: сила, смелость.'], bhadra: ['Бхадра', 'Махапуруша Меркурия: ум, речь.'], hamsa: ['Хамса', 'Махапуруша Юпитера: праведность, знание.'],
        malavya: ['Малавья', 'Махапуруша Венеры: красота, комфорт.'], shasha: ['Шаша', 'Махапуруша Сатурна: власть, дисциплина.'],
        kema: ['Кемадрума', 'Луна без поддержки соседних планет.'], mangal: ['Мангал-доша', 'Учитывается при совместимости в браке.'], kala: ['Кала-сарпа', 'Сильное влияние оси Раху–Кету.'] },
      tithi: 'Титхи', vara: 'Вара', nak: 'Накшатра', yoga: 'Йога', karana: 'Карана', rise: 'восход', paksha: 'пакша', none: 'Из проверяемых йог и дош ни одна не сформирована.', pada: 'пада'
    },
    en: {
      TITHI: ['Pratipada', 'Dwitiya', 'Tritiya', 'Chaturthi', 'Panchami', 'Shashthi', 'Saptami', 'Ashtami', 'Navami', 'Dashami', 'Ekadashi', 'Dwadashi', 'Trayodashi', 'Chaturdashi'], PUR: 'Purnima', AMA: 'Amavasya', PAK: ['Shukla', 'Krishna'],
      YOGA: ['Vishkumbha', 'Priti', 'Ayushman', 'Saubhagya', 'Shobhana', 'Atiganda', 'Sukarma', 'Dhriti', 'Shula', 'Ganda', 'Vriddhi', 'Dhruva', 'Vyaghata', 'Harshana', 'Vajra', 'Siddhi', 'Vyatipata', 'Variyana', 'Parigha', 'Shiva', 'Siddha', 'Sadhya', 'Shubha', 'Shukla', 'Brahma', 'Indra', 'Vaidhriti'],
      KAR: ['Bava', 'Balava', 'Kaulava', 'Taitila', 'Gara', 'Vanija', 'Vishti', 'Kimstughna', 'Shakuni', 'Chatushpada', 'Naga'],
      VARA: ['Ravivara (Sun)', 'Somavara (Mon)', 'Mangalavara (Tue)', 'Budhavara (Wed)', 'Guruvara (Thu)', 'Shukravara (Fri)', 'Shanivara (Sat)'],
      YG: { gaja: ['Gaja Kesari', 'Wisdom, respect, stability.'], budha: ['Budha-Aditya', 'Intellect, eloquence, learning.'], chandra: ['Chandra-Mangala', 'Enterprise, earning ability.'],
        ruchaka: ['Ruchaka', 'Mahapurusha of Mars: strength, courage.'], bhadra: ['Bhadra', 'Mahapurusha of Mercury: intellect, speech.'], hamsa: ['Hamsa', 'Mahapurusha of Jupiter: virtue, knowledge.'],
        malavya: ['Malavya', 'Mahapurusha of Venus: beauty, comfort.'], shasha: ['Shasha', 'Mahapurusha of Saturn: authority, discipline.'],
        kema: ['Kemadruma', 'The Moon without support of neighbours.'], mangal: ['Mangal dosha', 'Considered in marriage compatibility.'], kala: ['Kala Sarpa', 'Strong influence of the Rahu–Ketu axis.'] },
      tithi: 'Tithi', vara: 'Vara', nak: 'Nakshatra', yoga: 'Yoga', karana: 'Karana', rise: 'sunrise', paksha: 'paksha', none: 'None of the checked yogas or doshas is formed.', pada: 'pada'
    }
  };

  // HTML for panchang cells; nakNames = array of 27 names; offMin = UTC offset in minutes
  function panchangCells(pc, lang, nakNames, offMin) {
    var t = T[lang], tn = pc.tithi === 14 ? t.PUR : pc.tithi === 29 ? t.AMA : t.TITHI[pc.tithi % 15];
    var vara = '—', rise = '—';
    if (pc.rise !== null) { var dd = new Date(pc.rise + offMin * 6e4); vara = t.VARA[dd.getUTCDay()]; rise = dd.toISOString().slice(11, 16); }
    return [[t.tithi, tn, t.PAK[pc.paksha] + '-' + t.paksha + ', ' + (pc.tithi % 15 + 1)], [t.vara, vara, t.rise + ' ' + rise],
      [t.nak, nakNames[pc.nak], t.pada + ' ' + pc.pada], [t.yoga, t.YOGA[pc.yoga], (pc.yoga + 1) + ' / 27'], [t.karana, t.KAR[pc.karana], '½ ' + t.tithi.toLowerCase()]];
  }

  var CITIES = [
['Москва',55.7558,37.6173,'Europe/Moscow'],['Санкт-Петербург',59.9343,30.3351,'Europe/Moscow'],['Новосибирск',55.0084,82.9357,'Asia/Novosibirsk'],['Екатеринбург',56.8389,60.6057,'Asia/Yekaterinburg'],
['Казань',55.7963,49.1088,'Europe/Moscow'],['Нижний Новгород',56.2965,43.9361,'Europe/Moscow'],['Самара',53.1959,50.1002,'Europe/Samara'],['Ростов-на-Дону',47.2357,39.7015,'Europe/Moscow'],
['Краснодар',45.0355,38.9753,'Europe/Moscow'],['Сочи',43.6028,39.7342,'Europe/Moscow'],['Воронеж',51.672,39.1843,'Europe/Moscow'],['Волгоград',48.708,44.5133,'Europe/Volgograd'],
['Пермь',58.0105,56.2502,'Asia/Yekaterinburg'],['Уфа',54.7388,55.9721,'Asia/Yekaterinburg'],['Челябинск',55.1644,61.4368,'Asia/Yekaterinburg'],['Омск',54.9885,73.3242,'Asia/Omsk'],
['Красноярск',56.0153,92.8932,'Asia/Krasnoyarsk'],['Иркутск',52.287,104.305,'Asia/Irkutsk'],['Хабаровск',48.4802,135.0719,'Asia/Vladivostok'],['Владивосток',43.1155,131.8855,'Asia/Vladivostok'],
['Калининград',54.7104,20.4522,'Europe/Kaliningrad'],['Минск',53.9006,27.559,'Europe/Minsk'],['Киев',50.4501,30.5234,'Europe/Kiev'],['Харьков',49.9935,36.2304,'Europe/Kiev'],['Одесса',46.4825,30.7233,'Europe/Kiev'],
['Кишинёв',47.0105,28.8638,'Europe/Chisinau'],['Рига',56.9496,24.1052,'Europe/Riga'],['Вильнюс',54.6872,25.2797,'Europe/Vilnius'],['Таллин',59.437,24.7536,'Europe/Tallinn'],
['Алматы',43.222,76.8512,'Asia/Almaty'],['Астана',51.1694,71.4491,'Asia/Almaty'],['Ташкент',41.2995,69.2401,'Asia/Tashkent'],['Бишкек',42.8746,74.5698,'Asia/Bishkek'],['Душанбе',38.5598,68.787,'Asia/Dushanbe'],
['Тбилиси',41.7151,44.8271,'Asia/Tbilisi'],['Ереван',40.1792,44.4991,'Asia/Yerevan'],['Баку',40.4093,49.8671,'Asia/Baku'],
['Дели',28.6139,77.209,'Asia/Kolkata'],['Мумбаи',19.076,72.8777,'Asia/Kolkata'],['Ченнаи',13.0827,80.2707,'Asia/Kolkata'],['Бенгалуру',12.9716,77.5946,'Asia/Kolkata'],['Хайдарабад',17.385,78.4867,'Asia/Kolkata'],
['Калькутта',22.5726,88.3639,'Asia/Kolkata'],['Варанаси',25.3176,82.9739,'Asia/Kolkata'],['Ришикеш',30.0869,78.2676,'Asia/Kolkata'],['Вриндаван',27.565,77.6593,'Asia/Kolkata'],['Катманду',27.7172,85.324,'Asia/Kathmandu'],
['Лондон',51.5074,-0.1278,'Europe/London'],['Берлин',52.52,13.405,'Europe/Berlin'],['Париж',48.8566,2.3522,'Europe/Paris'],['Стамбул',41.0082,28.9784,'Europe/Istanbul'],['Тель-Авив',32.0853,34.7818,'Asia/Jerusalem'],
['Дубай',25.2048,55.2708,'Asia/Dubai'],['Бангкок',13.7563,100.5018,'Asia/Bangkok'],['Бали (Денпасар)',-8.65,115.2167,'Asia/Makassar'],['Нью-Йорк',40.7128,-74.006,'America/New_York'],
['Лос-Анджелес',34.0522,-118.2437,'America/Los_Angeles'],['Окленд',-36.8485,174.7633,'Pacific/Auckland']];
  // UTC offset (minutes) of IANA zone at local wall time y-m-d h:mi:s
  function tzOffset(tz, y, mo, d, h, mi, s) {
    var local = Date.UTC(y, mo - 1, d, h, mi, s || 0);
    var at = function (ms) { var p = {}; new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(new Date(ms)).forEach(function (x) { p[x.type] = x.value; });
      return Math.round((Date.UTC(+p.year, p.month - 1, +p.day, +p.hour % 24, +p.minute, +p.second) - ms) / 6e4); };
    var o = at(local); return at(local - o * 6e4);
  }

  return { CITIES: CITIES, tzOffset: tzOffset, compute: compute, info: info, panchang: panchang, yogas: yogas, panchangCells: panchangCells, T: T, jdFromMs: jdFromMs, n360: n360 };
})();
