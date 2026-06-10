/**
 * 세계일보 뉴스 인물 이미지 매칭 서버 (개선판)
 * - 여러 RSS URL 폴백
 * - 상세 에러 로깅
 * - User-Agent 위장
 *
 * 실행: npm start   접속: http://localhost:3000
 */
const express = require('express');
const cors    = require('cors');
const https   = require('https');
const http    = require('http');
const path    = require('path');
const fs      = require('fs');
const crypto  = require('crypto');
const xml2js  = require('xml2js');

// .env 파일 읽기 (dotenv 없이)
const envPath = path.join(__dirname, '.env');
if (fs.existsSync(envPath)) {
  fs.readFileSync(envPath, 'utf-8').split('\n').forEach(line => {
    const idx = line.indexOf('=');
    if (idx > 0) process.env[line.slice(0, idx).trim()] = line.slice(idx + 1).trim();
  });
}
const OPENAI_API_KEY      = process.env.OPENAI_API_KEY      || '';
const NAVER_CLIENT_ID     = process.env.NAVER_CLIENT_ID     || '';
const NAVER_CLIENT_SECRET = process.env.NAVER_CLIENT_SECRET || '';

const app  = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json({ limit: '2mb' }));
app.use(express.static(path.join(__dirname, 'public')));

// ─────────────── 인증 (기자별 로그인) ───────────────
const USERS_FILE   = path.join(__dirname, 'users.json');
const SESSION_TTL  = 12 * 60 * 60 * 1000; // 12시간

function hashPassword(password, salt) {
  return crypto.scryptSync(password, salt, 64).toString('hex');
}
function makeUser(email, name, password) {
  const salt = crypto.randomBytes(16).toString('hex');
  return { email: email.toLowerCase(), name, salt, hash: hashPassword(password, salt) };
}
// 최초 실행 시 테스트 계정 자동 생성
function loadUsers() {
  if (!fs.existsSync(USERS_FILE)) {
    const seed = [
      { ...makeUser('hjseo@segye.com', '서혜진', '1234'), isAdmin: false },
      { ...makeUser('test@segye.com',  '테스트', '1234'), isAdmin: false },
      { ...makeUser('admin@segye.com', '관리자', '1234'), isAdmin: true  },
    ];
    fs.writeFileSync(USERS_FILE, JSON.stringify(seed, null, 2), 'utf-8');
    console.log('👤 users.json 생성 — 테스트 계정 3개 (비밀번호 모두 1234)');
  }
  const users = JSON.parse(fs.readFileSync(USERS_FILE, 'utf-8'));
  // 마이그레이션: admin@segye.com 에 isAdmin 자동 부여
  let changed = false;
  users.forEach(u => { if (u.email === 'admin@segye.com' && !u.isAdmin) { u.isAdmin = true; changed = true; } });
  if (changed) fs.writeFileSync(USERS_FILE, JSON.stringify(users, null, 2), 'utf-8');
  return users;
}
let USERS = loadUsers();

const sessions = new Map(); // token -> { email, name, ts }

function getToken(req) {
  const h = req.headers.authorization || '';
  return h.startsWith('Bearer ') ? h.slice(7) : null;
}
function requireAuth(req, res, next) {
  const token = getToken(req);
  const s = token && sessions.get(token);
  if (!s || Date.now() - s.ts > SESSION_TTL) {
    if (token) sessions.delete(token);
    return res.status(401).json({ ok: false, error: '로그인이 필요합니다' });
  }
  s.ts = Date.now(); // 활동 시 세션 연장
  req.user = s;
  next();
}

// POST /api/login { email, password }
app.post('/api/login', (req, res) => {
  const email    = (req.body.email || '').trim().toLowerCase();
  const password = req.body.password || '';
  const user = USERS.find(u => u.email === email);
  if (!user) return res.status(401).json({ ok: false, error: '등록되지 않은 이메일입니다' });

  const hash = hashPassword(password, user.salt);
  const valid = hash.length === user.hash.length &&
                crypto.timingSafeEqual(Buffer.from(hash), Buffer.from(user.hash));
  if (!valid) return res.status(401).json({ ok: false, error: '비밀번호가 일치하지 않습니다' });

  const token = crypto.randomBytes(24).toString('hex');
  sessions.set(token, { email: user.email, name: user.name, ts: Date.now() });
  console.log(`🔓 로그인: ${user.name} <${user.email}>`);
  res.json({ ok: true, token, name: user.name, email: user.email });
});

// POST /api/logout
app.post('/api/logout', (req, res) => {
  const token = getToken(req);
  if (token) sessions.delete(token);
  res.json({ ok: true });
});

// GET /api/me — 현재 로그인 상태 확인
app.get('/api/me', requireAuth, (req, res) => {
  const user = USERS.find(u => u.email === req.user.email);
  res.json({ ok: true, name: req.user.name, email: req.user.email, isAdmin: user?.isAdmin || false });
});

// ─────────────── 관리자 권한 미들웨어 ───────────────
function requireAdmin(req, res, next) {
  const token = getToken(req);
  const s = token && sessions.get(token);
  if (!s || Date.now() - s.ts > SESSION_TTL) {
    if (token) sessions.delete(token);
    return res.status(401).json({ ok: false, error: '로그인이 필요합니다' });
  }
  s.ts = Date.now();
  req.user = s;
  const user = USERS.find(u => u.email === s.email);
  if (!user?.isAdmin) return res.status(403).json({ ok: false, error: '관리자 권한이 필요합니다' });
  next();
}

// ─────────────── 인물 목록 관리 ───────────────
const PERSONS_FILE = path.join(__dirname, 'persons.json');
const DEFAULT_PERSONS = ['이재명','한동훈','윤석열','이창용','이재용','정의선','최태원','우원식','이주호','오세훈','홍준표','김민석'];
function loadPersons() {
  if (!fs.existsSync(PERSONS_FILE)) {
    fs.writeFileSync(PERSONS_FILE, JSON.stringify(DEFAULT_PERSONS, null, 2), 'utf-8');
    console.log('📋 persons.json 생성');
  }
  return JSON.parse(fs.readFileSync(PERSONS_FILE, 'utf-8'));
}
function savePersons(list) {
  fs.writeFileSync(PERSONS_FILE, JSON.stringify(list, null, 2), 'utf-8');
}

app.get('/api/persons', requireAuth, (_, res) => res.json({ ok: true, persons: loadPersons() }));
app.post('/api/persons', requireAuth, (req, res) => {
  const name = (req.body.name || '').trim();
  if (!name) return res.status(400).json({ ok: false, error: '이름을 입력해주세요' });
  const list = loadPersons();
  if (list.includes(name)) return res.json({ ok: true, persons: list, already: true });
  list.push(name);
  savePersons(list);
  console.log(`📋 인물 추가: ${name} (by ${req.user.name})`);
  res.json({ ok: true, persons: list });
});
app.delete('/api/persons/:name', requireAuth, (req, res) => {
  const name = decodeURIComponent(req.params.name);
  const list = loadPersons().filter(p => p !== name);
  savePersons(list);
  console.log(`📋 인물 삭제: ${name} (by ${req.user.name})`);
  res.json({ ok: true, persons: list });
});

// ─────────────── 전송 로그 ───────────────
const LOGS_FILE = path.join(__dirname, 'logs.json');
function appendLog(entry) {
  let logs = [];
  if (fs.existsSync(LOGS_FILE)) { try { logs = JSON.parse(fs.readFileSync(LOGS_FILE, 'utf-8')); } catch {} }
  logs.unshift(entry);
  if (logs.length > 2000) logs = logs.slice(0, 2000);
  fs.writeFileSync(LOGS_FILE, JSON.stringify(logs, null, 2), 'utf-8');
}
app.post('/api/log', requireAuth, (req, res) => {
  const { photoTitle, source, label, person, score, pubDate, caption } = req.body;
  appendLog({
    ts: new Date().toISOString(),
    user: req.user.name, email: req.user.email,
    person: person || '', photoTitle: photoTitle || '',
    source: source || '', label: label || '',
    score: score || 0, pubDate: pubDate || '', caption: caption || '',
  });
  res.json({ ok: true });
});
app.get('/api/logs', requireAdmin, (_, res) => {
  let logs = [];
  if (fs.existsSync(LOGS_FILE)) { try { logs = JSON.parse(fs.readFileSync(LOGS_FILE, 'utf-8')); } catch {} }
  res.json({ ok: true, logs });
});

// ─────────────── 관리자 — 계정 CRUD ───────────────
app.get('/api/users', requireAdmin, (_, res) => {
  res.json({ ok: true, users: USERS.map(({ email, name, isAdmin }) => ({ email, name, isAdmin: !!isAdmin })) });
});
app.post('/api/users', requireAdmin, (req, res) => {
  const { email, name, password } = req.body;
  if (!email || !name || !password) return res.status(400).json({ ok: false, error: '이메일·이름·비밀번호를 입력해주세요' });
  const em = email.toLowerCase().trim();
  if (USERS.find(u => u.email === em)) return res.status(409).json({ ok: false, error: '이미 등록된 이메일입니다' });
  USERS.push({ ...makeUser(em, name.trim(), password), isAdmin: false });
  fs.writeFileSync(USERS_FILE, JSON.stringify(USERS, null, 2), 'utf-8');
  console.log(`👤 계정 추가: ${name} <${em}>`);
  res.json({ ok: true });
});
app.delete('/api/users/:email', requireAdmin, (req, res) => {
  const em = decodeURIComponent(req.params.email).toLowerCase();
  if (em === req.user.email) return res.status(400).json({ ok: false, error: '자기 자신은 삭제할 수 없습니다' });
  USERS = USERS.filter(u => u.email !== em);
  fs.writeFileSync(USERS_FILE, JSON.stringify(USERS, null, 2), 'utf-8');
  console.log(`👤 계정 삭제: ${em}`);
  res.json({ ok: true });
});
app.put('/api/users/:email/password', requireAdmin, (req, res) => {
  const em = decodeURIComponent(req.params.email).toLowerCase();
  const { password } = req.body;
  if (!password) return res.status(400).json({ ok: false, error: '비밀번호를 입력해주세요' });
  const user = USERS.find(u => u.email === em);
  if (!user) return res.status(404).json({ ok: false, error: '사용자를 찾을 수 없습니다' });
  const salt = crypto.randomBytes(16).toString('hex');
  user.salt = salt; user.hash = hashPassword(password, salt);
  fs.writeFileSync(USERS_FILE, JSON.stringify(USERS, null, 2), 'utf-8');
  res.json({ ok: true });
});

// 여러 RSS URL 시도 (위에서 아래 순으로 폴백)
// 각 URL을 개별 피드로 정의 — 전체 병렬 로딩
const FEEDS = [];  // 매칭 검색은 네이버 API만 사용

const cache = new Map();
const CACHE_TTL = 5 * 60 * 1000;

// HTTPS 요청 (User-Agent 위장)
function fetchUrl(url, timeout = 5000, depth = 0) {
  return new Promise((resolve, reject) => {
    if (depth > 5) return reject(new Error('리다이렉트 너무 많음'));

    const client = url.startsWith('https') ? https : http;
    const req = client.get(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'Accept': 'application/rss+xml, application/xml, text/xml, application/atom+xml, */*;q=0.9',
        'Accept-Language': 'ko-KR,ko;q=0.9,en;q=0.8',
        'Cache-Control': 'no-cache',
      },
    }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        const next = res.headers.location.startsWith('http') ? res.headers.location : new URL(res.headers.location, url).href;
        return fetchUrl(next, timeout, depth + 1).then(resolve).catch(reject);
      }
      if (res.statusCode !== 200) return reject(new Error('HTTP ' + res.statusCode));
      const chunks = [];
      res.on('data', c => chunks.push(c));
      res.on('end', () => resolve(Buffer.concat(chunks).toString('utf-8')));
    });
    req.setTimeout(timeout, () => { req.destroy(); reject(new Error('Timeout')); });
    req.on('error', reject);
  });
}

function getText(v) {
  if (!v) return '';
  if (typeof v === 'string') return v.trim();
  if (v._) return v._.trim();
  return '';
}
function stripHtml(h) { return String(h).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim(); }
function extractImgSrc(html) {
  const m = String(html || '').match(/<img[^>]+src=["']([^"']+)["']/i);
  return m ? m[1] : null;
}

async function parseRSSImages(xml, source, label) {
  const parser = new xml2js.Parser({ explicitArray: false, ignoreAttrs: false });
  const result = await parser.parseStringPromise(xml);
  const channel = result?.rss?.channel;
  if (!channel) return [];

  const items = [].concat(channel.item || []);
  const out = [];
  for (const item of items) {
    const imgUrl =
      item['media:content']?.$?.url    ||
      item['media:thumbnail']?.$?.url  ||
      item.enclosure?.$?.url           ||
      extractImgSrc(item.description || '') ||
      extractImgSrc(item['content:encoded'] || '');

    out.push({
      source, label,
      title:       getText(item.title),
      pubDate:     getText(item.pubDate),
      link:        getText(item.link) || '#',
      description: stripHtml(getText(item.description || '')).slice(0, 200),
      imgUrl: imgUrl || null,
    });
  }
  return out;
}

// 단일 피드 로딩 (병렬 처리용)
async function loadOneFeed(feed) {
  try {
    const xml = await fetchUrl(feed.url);
    const photos = await parseRSSImages(xml, feed.source, feed.label);
    console.log(`  ✅ ${feed.url.split('/').pop()} → ${photos.length}건`);
    return { ok: true, photos };
  } catch (e) {
    console.warn(`  ❌ ${feed.url.split('/').pop()} → ${e.message}`);
    return { ok: false, photos: [] };
  }
}

// ─────────────── 네이버 API 보완 검색 ───────────────
// 네이버 이미지 검색 — 연합뉴스·뉴스1 포함 전체 한국 뉴스 이미지 (무료, 일 25,000회)
function searchNaverImages(query, display = 40) {
  return new Promise(resolve => {
    if (!NAVER_CLIENT_ID || !NAVER_CLIENT_SECRET) return resolve([]);
    const qs = 'query=' + encodeURIComponent(query) +
               '&display=' + display + '&filter=news&sort=sim';
    const req = https.get({
      hostname: 'openapi.naver.com',
      path:     '/v1/search/image.json?' + qs,
      headers:  {
        'X-Naver-Client-Id':     NAVER_CLIENT_ID,
        'X-Naver-Client-Secret': NAVER_CLIENT_SECRET,
        'User-Agent': 'news-matcher/1.0',
      },
    }, (res) => {
      const chunks = [];
      res.on('data', c => chunks.push(c));
      res.on('end', () => {
        try {
          const data = JSON.parse(Buffer.concat(chunks).toString('utf-8'));
          if (data.errorCode) {
            console.warn(`  [Naver 이미지 API 오류] ${data.errorCode}: ${data.errorMessage}`);
            return resolve([]);
          }
          const photos = (data.items || []).map(item => {
            const thumbUrl = item.thumbnail || null; // b150 프록시 — 카드 썸네일용 (안정적)
            // 원본 이미지 URL 추출 (모달 대형 표시용)
            let imgUrl = thumbUrl;
            if (thumbUrl) {
              const srcMatch = thumbUrl.match(/[?&]src=([^&]+)/);
              imgUrl = srcMatch ? decodeURIComponent(srcMatch[1]) : thumbUrl;
            }
            return {
              source:      'naver',
              label:       '네이버',
              title:       (item.title || '').replace(/<[^>]+>/g, '')
                             .replace(/&quot;/g, '"').replace(/&amp;/g, '&')
                             .replace(/&lt;/g, '<').replace(/&gt;/g, '>'),
              pubDate:     '',
              link:        item.link || '#',
              description: (item.title || '').replace(/<[^>]+>/g, ''),
              imgUrl,      // 원본 대형 URL (모달용)
              thumbUrl,    // b150 프록시 URL (카드 썸네일용)
              imgWidth:    parseInt(item.sizewidth  || 0),
              imgHeight:   parseInt(item.sizeheight || 0),
            };
          }).filter(p => p.imgUrl);
          console.log(`  ✅ [Naver 이미지] "${query}" → ${photos.length}건`);
          resolve(photos);
        } catch (e) {
          console.warn('  ❌ [Naver 이미지 파싱 오류]', e.message);
          resolve([]);
        }
      });
    });
    req.setTimeout(8000, () => { req.destroy(); resolve([]); });
    req.on('error', () => resolve([]));
  });
}

// 네이버 뉴스 검색 — 기사 제목·출처 정보 (이미지는 별도 보완)
function searchNaverNews(query, display = 30) {
  return new Promise(resolve => {
    if (!NAVER_CLIENT_ID || !NAVER_CLIENT_SECRET) return resolve([]);
    const qs = 'query=' + encodeURIComponent(query) +
               '&display=' + display + '&sort=date';
    const req = https.get({
      hostname: 'openapi.naver.com',
      path:     '/v1/search/news.json?' + qs,
      headers:  {
        'X-Naver-Client-Id':     NAVER_CLIENT_ID,
        'X-Naver-Client-Secret': NAVER_CLIENT_SECRET,
        'User-Agent': 'news-matcher/1.0',
      },
    }, (res) => {
      const chunks = [];
      res.on('data', c => chunks.push(c));
      res.on('end', () => {
        try {
          const data = JSON.parse(Buffer.concat(chunks).toString('utf-8'));
          if (data.errorCode) return resolve([]);
          const articles = (data.items || []).map(item => ({
            source:      'naver_news',
            label:       '네이버뉴스',
            title:       (item.title || '').replace(/<[^>]+>/g, '')
                           .replace(/&quot;/g, '"').replace(/&amp;/g, '&'),
            pubDate:     item.pubDate || '',
            link:        item.originallink || item.link || '#',
            description: (item.description || '').replace(/<[^>]+>/g, '').slice(0, 200),
            imgUrl:      null,
          }));
          resolve(articles);
        } catch (e) { resolve([]); }
      });
    });
    req.setTimeout(8000, () => { req.destroy(); resolve([]); });
    req.on('error', () => resolve([]));
  });
}

// GET /api/photos?q=검색어&source=all|yonhap|news1
app.get('/api/photos', requireAuth, async (req, res) => {
  const source   = req.query.source || 'all';
  const query    = (req.query.q || '').trim().toLowerCase();
  const cacheKey = 'photos:' + source;
  const cached   = cache.get(cacheKey);

  let allPhotos = (cached && Date.now() - cached.ts < CACHE_TTL) ? cached.data : null;

  if (!allPhotos) {
    console.log(`\n[/api/photos] 전체 피드 병렬 로딩 시작 (source=${source})`);
    const targets = FEEDS.filter(f => source === 'all' || f.source === source);

    // 모든 피드 병렬 로딩
    const results = await Promise.all(targets.map(f => loadOneFeed(f)));

    const seen = new Set();
    allPhotos = [];
    for (const r of results) {
      for (const p of r.photos) {
        const k = p.imgUrl || p.link;
        if (!seen.has(k)) { seen.add(k); allPhotos.push(p); }
      }
    }

    allPhotos.sort((a, b) => new Date(b.pubDate) - new Date(a.pubDate));
    cache.set(cacheKey, { ts: Date.now(), data: allPhotos });
    console.log(` [총합] ${allPhotos.length}건 캐시 완료\n`);
  } else {
    console.log(`[/api/photos] 캐시 히트 (${allPhotos.length}건)`);
  }

  // ① RSS 필터링
  const rssFiltered = query
    ? allPhotos.filter(p =>
        (p.title || '').toLowerCase().includes(query) ||
        (p.description || '').toLowerCase().includes(query))
    : allPhotos;

  // ② 네이버 보완 검색 (query 있을 때만, API 키 설정된 경우)
  let naverImgPhotos = [];
  let naverNewsItems = [];
  if (query && NAVER_CLIENT_ID && NAVER_CLIENT_SECRET) {
    console.log(`[Naver 보완검색] "${query}" 이미지+뉴스 병렬 요청`);
    [naverImgPhotos, naverNewsItems] = await Promise.all([
      searchNaverImages(query, 40),
      searchNaverNews(query, 30),
    ]);
  }

  // ③ 중복 제거 후 병합 (RSS 우선 → Naver 이미지 → Naver 뉴스)
  const seenUrls = new Set([
    ...rssFiltered.filter(p => p.imgUrl).map(p => p.imgUrl),
  ]);
  const uniqueNaverImgs  = naverImgPhotos.filter(p => !seenUrls.has(p.imgUrl));
  const uniqueNaverNews  = naverNewsItems.filter(p => p.title &&
    !rssFiltered.some(r => r.title === p.title));

  // 이미지 크기 큰 것 우선 정렬 (imgWidth*imgHeight 내림차순, 크기 정보 없으면 뒤로)
  const filtered = [...rssFiltered, ...uniqueNaverImgs, ...uniqueNaverNews]
    .sort((a, b) => {
      const sizeA = (a.imgWidth || 0) * (a.imgHeight || 0);
      const sizeB = (b.imgWidth || 0) * (b.imgHeight || 0);
      if (sizeB !== sizeA) return sizeB - sizeA;
      return 0; // 크기 정보 없으면 순서 유지
    });

  res.json({
    ok: filtered.length > 0,
    count: filtered.length,
    photos: filtered,
    debug: {
      totalRss:        allPhotos.length,
      rssMatched:      rssFiltered.length,
      naverImgAdded:   uniqueNaverImgs.length,
      naverNewsAdded:  uniqueNaverNews.length,
      naverConfigured: !!(NAVER_CLIENT_ID && NAVER_CLIENT_SECRET),
    },
  });
});

// OpenAI API 호출 헬퍼 (gpt-4o-mini, JSON 모드)
function callOpenAI(messages, maxTokens = 800) {
  return new Promise((resolve, reject) => {
    if (!OPENAI_API_KEY) return reject(new Error('OpenAI API 키가 서버에 설정되지 않았습니다'));
    const body = JSON.stringify({
      model: 'gpt-4o-mini',
      max_tokens: maxTokens,
      response_format: { type: 'json_object' },
      messages,
    });
    const req = https.request({
      hostname: 'api.openai.com',
      path: '/v1/chat/completions',
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer ' + OPENAI_API_KEY,
        'Content-Length': Buffer.byteLength(body),
      },
    }, (res) => {
      const chunks = [];
      res.on('data', c => chunks.push(c));
      res.on('end', () => {
        try {
          const data = JSON.parse(Buffer.concat(chunks).toString('utf-8'));
          if (data.error) return reject(new Error(data.error.message));
          resolve(data.choices[0].message.content);
        } catch (e) { reject(e); }
      });
    });
    req.on('error', reject);
    req.write(body);
    req.end();
  });
}

// POST /api/analyze — OpenAI gpt-4o-mini로 기사 분석 (인물·톤 자동 추출)
app.post('/api/analyze', requireAuth, async (req, res) => {
  const { articleText } = req.body;
  if (!articleText) return res.status(400).json({ ok: false, error: 'articleText 필요' });

  const prompt = `당신은 뉴스 편집 AI입니다. 아래 한국어 기사를 분석해 JSON만 반환하세요.

기사:
${articleText.slice(0, 1500)}

반환 JSON:
{
  "persons": [{"name": "이름만 (직함·소속 제외)", "title": "소속 정당·기관과 직함 (예: '더불어민주당 대표', '전 합참의장', '삼성전자 회장'. 없으면 빈 문자열)"}],
  "tone": "positive 또는 neutral 또는 serious 또는 negative 또는 crime 중 하나",
  "tone_reason": "톤 판단 이유 한 줄",
  "is_crime": false,
  "keywords": ["핵심 키워드 최대 5개"],
  "summary": "핵심 내용 1~2문장"
}`;

  try {
    const content = await callOpenAI([{ role: 'user', content: prompt }]);
    const analysis = JSON.parse(content);
    console.log(`[/api/analyze] 인물: ${(analysis.persons || []).map(p => typeof p === 'string' ? p : `${p.name}(${p.title})`).join(', ')} / 톤: ${analysis.tone}`);
    res.json({ ok: true, ...analysis });
  } catch (e) {
    console.error('[/api/analyze 오류]', e.message);
    res.status(500).json({ ok: false, error: e.message });
  }
});

// 디버그: 어떤 RSS가 살아있는지 한번에 점검
app.get('/api/debug-feeds', async (_, res) => {
  const results = await Promise.all(FEEDS.map(async feed => {
    try {
      const xml    = await fetchUrl(feed.url, 8000);
      const photos = await parseRSSImages(xml, feed.source, feed.label);
      return { url: feed.url, ok: true, count: photos.length, withImage: photos.filter(p => p.imgUrl).length };
    } catch (e) {
      return { url: feed.url, ok: false, error: e.message };
    }
  }));
  res.json({
    feeds: results,
    naver: { configured: !!(NAVER_CLIENT_ID && NAVER_CLIENT_SECRET) },
  });
});

// ─────────────── 이미지 프록시 (CORS 우회) ───────────────
// 브라우저에서 직접 fetch 불가한 외부 이미지를 서버 경유 다운로드
function fetchImageBinary(url, timeout = 15000, depth = 0) {
  return new Promise((resolve, reject) => {
    if (depth > 5) return reject(new Error('리다이렉트 초과'));
    const client = url.startsWith('https') ? https : http;
    const req = client.get(url, {
      headers: {
        'User-Agent':  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        'Referer':     'https://search.naver.com/',
        'Accept':      'image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
      },
    }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        const next = res.headers.location.startsWith('http')
          ? res.headers.location
          : new URL(res.headers.location, url).href;
        return fetchImageBinary(next, timeout, depth + 1).then(resolve).catch(reject);
      }
      if (res.statusCode !== 200) return reject(new Error('HTTP ' + res.statusCode));
      const chunks = [];
      res.on('data', c => chunks.push(c));
      res.on('end', () => resolve({
        buffer:      Buffer.concat(chunks),
        contentType: res.headers['content-type'] || 'image/jpeg',
      }));
    });
    req.setTimeout(timeout, () => { req.destroy(); reject(new Error('Timeout')); });
    req.on('error', reject);
  });
}

app.get('/api/proxy-image', requireAuth, async (req, res) => {
  const url = decodeURIComponent(req.query.url || '');
  if (!url || !/^https?:\/\//.test(url)) {
    return res.status(400).json({ ok: false, error: 'url 파라미터 필요' });
  }
  try {
    const { buffer, contentType } = await fetchImageBinary(url);
    res.setHeader('Content-Type', contentType);
    res.setHeader('Cache-Control', 'private, max-age=300');
    res.send(buffer);
    console.log(`[proxy-image] OK ${url.slice(0, 60)}...`);
  } catch (e) {
    console.warn(`[proxy-image] 실패: ${e.message} — ${url.slice(0, 60)}`);
    res.status(502).json({ ok: false, error: e.message });
  }
});

app.get('/api/health', (_, res) => res.json({ ok: true, time: new Date().toISOString() }));

app.listen(PORT, () => {
  console.log('\n✅ 서버 시작 → http://localhost:' + PORT);
  console.log('\n   GET  /api/photos?q=이름&source=all  사진 검색');
  console.log('   POST /api/analyze                    Claude 분석');
  console.log('   GET  /api/debug-feeds                RSS 상태 점검 (어떤 URL이 살아있는지)');
  console.log('   GET  /api/health                     서버 상태\n');
});
