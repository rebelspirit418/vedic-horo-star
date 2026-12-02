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

  return { compute: compute, info: info, panchang: panchang, yogas: yogas, panchangCells: panchangCells, T: T, jdFromMs: jdFromMs, n360: n360 };
})();
