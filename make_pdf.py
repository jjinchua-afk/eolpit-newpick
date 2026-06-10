from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib.units import mm
from reportlab.lib import colors
from reportlab.platypus import (
    SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle,
    HRFlowable, PageBreak
)
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont

# 한글 폰트 등록
pdfmetrics.registerFont(TTFont("Malgun", "C:/Windows/Fonts/malgun.ttf"))
pdfmetrics.registerFont(TTFont("MalgunBd", "C:/Windows/Fonts/malgunbd.ttf"))

W, H = A4
ACCENT = colors.HexColor("#1A6FE8")
DARK   = colors.HexColor("#1A2233")
LIGHT  = colors.HexColor("#F0F4FB")
GRAY   = colors.HexColor("#6B7280")
WHITE  = colors.white
GREEN  = colors.HexColor("#16A34A")

def style(name, **kw):
    kw.setdefault("fontName", "Malgun")
    return ParagraphStyle(name, **kw)

COVER_TITLE   = style("ct", fontSize=28, leading=36, textColor=WHITE, fontName="MalgunBd", spaceAfter=6)
COVER_SUB     = style("cs", fontSize=14, leading=20, textColor=colors.HexColor("#C7D9F5"))
COVER_META    = style("cm", fontSize=11, leading=16, textColor=colors.HexColor("#A0B4D0"))
SEC_TITLE     = style("st", fontSize=18, leading=24, textColor=DARK, fontName="MalgunBd", spaceBefore=10, spaceAfter=6)
BODY          = style("bd", fontSize=11, leading=17, textColor=DARK)
BODY_SMALL    = style("bs", fontSize=9.5, leading=14, textColor=GRAY)
LABEL         = style("lb", fontSize=10, leading=14, textColor=ACCENT, fontName="MalgunBd")
BULLET        = style("bu", fontSize=11, leading=17, textColor=DARK, leftIndent=14, bulletIndent=0)
TABLE_HEADER  = style("th", fontSize=10, leading=13, textColor=WHITE, fontName="MalgunBd", alignment=1)
TABLE_CELL    = style("tc", fontSize=10, leading=14, textColor=DARK)
TABLE_CELL_C  = style("tcc", fontSize=10, leading=14, textColor=DARK, alignment=1)
CAPTION       = style("cap", fontSize=9, leading=13, textColor=GRAY, alignment=1)

def section_header(text):
    return [
        HRFlowable(width="100%", thickness=2, color=ACCENT, spaceAfter=4),
        Paragraph(text, SEC_TITLE),
        Spacer(1, 2),
    ]

def bullet(text):
    return Paragraph(f"• {text}", BULLET)

def build():
    out = "발표자료_뉴스인물이미지매칭시스템.pdf"
    doc = SimpleDocTemplate(
        out, pagesize=A4,
        leftMargin=22*mm, rightMargin=22*mm,
        topMargin=20*mm, bottomMargin=20*mm,
    )
    story = []

    # ── 커버 페이지 ──────────────────────────────────────
    cover_table = Table(
        [[Paragraph("뉴스 인물 이미지<br/>자동매칭 시스템", COVER_TITLE)],
         [Paragraph("세계일보 편집부 내부 툴", COVER_SUB)],
         [Spacer(1, 8*mm)],
         [Paragraph("2026년 6월 | 개발 완료 보고", COVER_META)],
        ],
        colWidths=[W - 44*mm],
    )
    cover_table.setStyle(TableStyle([
        ("BACKGROUND",   (0,0), (-1,-1), DARK),
        ("ROWPADDING",   (0,0), (-1,-1), 10),
        ("LEFTPADDING",  (0,0), (-1,-1), 18),
        ("TOPPADDING",   (0,0), (0, 0),  26),
        ("BOTTOMPADDING",(0,-1),(-1,-1), 26),
        ("ROUNDEDCORNERS", [8]),
    ]))
    story.append(cover_table)
    story.append(Spacer(1, 8*mm))

    # 요약 박스
    summary_table = Table([[
        Paragraph(
            "편집기자가 기사를 붙여넣으면 AI가 인물을 태그하고, "
            "연합뉴스·뉴스1·네이버에서 최적 사진을 자동 추천합니다. "
            "1클릭으로 CUBE에 전송하는 워크플로우를 구현했습니다.",
            style("summ", fontSize=11, leading=17, textColor=DARK)
        )
    ]], colWidths=[W - 44*mm])
    summary_table.setStyle(TableStyle([
        ("BACKGROUND", (0,0), (-1,-1), LIGHT),
        ("LEFTPADDING", (0,0), (-1,-1), 14),
        ("RIGHTPADDING", (0,0), (-1,-1), 14),
        ("TOPPADDING", (0,0), (-1,-1), 12),
        ("BOTTOMPADDING", (0,0), (-1,-1), 12),
        ("ROUNDEDCORNERS", [6]),
    ]))
    story.append(summary_table)
    story.append(Spacer(1, 10*mm))

    # ── 1. 프로젝트 개요 ────────────────────────────────
    story += section_header("1. 프로젝트 개요")
    story.append(Paragraph("배경 및 목적", LABEL))
    story.append(Spacer(1, 2))
    for t in [
        "기존에는 편집기자가 기사에 맞는 사진을 수작업으로 검색·선택·첨부해야 했습니다.",
        "기사에 등장하는 인물을 자동으로 추출하고, 각 인물에 맞는 사진을 AI가 추천해줍니다.",
        "최종 선택한 사진과 캡션을 CUBE(CMS)에 원클릭으로 전송하는 흐름을 구현했습니다.",
    ]:
        story.append(bullet(t))
    story.append(Spacer(1, 4*mm))

    story.append(Paragraph("기술 스택", LABEL))
    story.append(Spacer(1, 2))
    tech = [
        ["구분", "사용 기술"],
        ["백엔드", "Node.js 18 + Express"],
        ["AI 분석", "OpenAI GPT-4o-mini (기사 인물 추출)"],
        ["사진 소스", "연합뉴스 RSS, 뉴스1 RSS, 네이버 이미지 API"],
        ["프론트엔드", "Vanilla JS + HTML/CSS (Single Page)"],
        ["인증", "세션 기반 로그인 (users.json)"],
    ]
    t = Table(tech, colWidths=[52*mm, W - 44*mm - 52*mm])
    t.setStyle(TableStyle([
        ("BACKGROUND",    (0,0), (-1,0),  ACCENT),
        ("TEXTCOLOR",     (0,0), (-1,0),  WHITE),
        ("FONTNAME",      (0,0), (-1,0),  "MalgunBd"),
        ("FONTSIZE",      (0,0), (-1,-1), 10),
        ("FONTNAME",      (0,1), (-1,-1), "Malgun"),
        ("BACKGROUND",    (0,1), (-1,-1), WHITE),
        ("ROWBACKGROUNDS",(0,1), (-1,-1), [WHITE, LIGHT]),
        ("GRID",          (0,0), (-1,-1), 0.5, colors.HexColor("#D1D5DB")),
        ("TOPPADDING",    (0,0), (-1,-1), 6),
        ("BOTTOMPADDING", (0,0), (-1,-1), 6),
        ("LEFTPADDING",   (0,0), (-1,-1), 10),
    ]))
    story.append(t)
    story.append(Spacer(1, 10*mm))

    # ── 2. 시스템 구조 ──────────────────────────────────
    story += section_header("2. 시스템 구조")

    flow = [
        ["① 기사 입력", "→", "② 인물 분석 (GPT-4o-mini)", "→", "③ 사진 검색"],
        ["④ 점수 계산", "→", "⑤ Top 3 추천", "→", "⑥ CUBE 전송", "", ""],
    ]
    ft = Table(flow, colWidths=[38*mm, 10*mm, 55*mm, 10*mm, 40*mm])
    ft.setStyle(TableStyle([
        ("FONTNAME",      (0,0), (-1,-1), "Malgun"),
        ("FONTSIZE",      (0,0), (-1,-1), 10),
        ("TEXTCOLOR",     (0,0), (-1,-1), DARK),
        ("BACKGROUND",    (0,0), (0,0),   LIGHT),
        ("BACKGROUND",    (2,0), (2,0),   LIGHT),
        ("BACKGROUND",    (4,0), (4,0),   LIGHT),
        ("BACKGROUND",    (0,1), (0,1),   LIGHT),
        ("BACKGROUND",    (2,1), (2,1),   LIGHT),
        ("BACKGROUND",    (4,1), (4,1),   LIGHT),
        ("ALIGN",         (1,0), (1,-1),  "CENTER"),
        ("ALIGN",         (3,0), (3,-1),  "CENTER"),
        ("TOPPADDING",    (0,0), (-1,-1), 8),
        ("BOTTOMPADDING", (0,0), (-1,-1), 8),
        ("LEFTPADDING",   (0,0), (-1,-1), 8),
        ("ROUNDEDCORNERS",[4]),
    ]))
    story.append(ft)
    story.append(Spacer(1, 4*mm))

    story.append(Paragraph("주요 파일 구성", LABEL))
    story.append(Spacer(1, 2))
    files = [
        ["파일", "역할"],
        ["server.js", "Express 서버 — RSS 수집, 네이버 API, 이미지 프록시"],
        ["public/index.html", "단일 페이지 앱 — 전체 UI + 매칭 로직"],
        ["persons.json", "인물 목록 (관리자 화면에서 추가/삭제)"],
        ["users.json", "기자 계정 관리 (기본 비밀번호: 1234)"],
    ]
    ft2 = Table(files, colWidths=[52*mm, W - 44*mm - 52*mm])
    ft2.setStyle(TableStyle([
        ("BACKGROUND",    (0,0), (-1,0),  ACCENT),
        ("TEXTCOLOR",     (0,0), (-1,0),  WHITE),
        ("FONTNAME",      (0,0), (-1,0),  "MalgunBd"),
        ("FONTSIZE",      (0,0), (-1,-1), 10),
        ("FONTNAME",      (0,1), (-1,-1), "Malgun"),
        ("ROWBACKGROUNDS",(0,1), (-1,-1), [WHITE, LIGHT]),
        ("GRID",          (0,0), (-1,-1), 0.5, colors.HexColor("#D1D5DB")),
        ("TOPPADDING",    (0,0), (-1,-1), 6),
        ("BOTTOMPADDING", (0,0), (-1,-1), 6),
        ("LEFTPADDING",   (0,0), (-1,-1), 10),
    ]))
    story.append(ft2)
    story.append(Spacer(1, 10*mm))

    # ── 3. 사진 매칭 점수 체계 ──────────────────────────
    story += section_header("3. 사진 매칭 점수 체계")
    story.append(Paragraph(
        "서혜진 차장의 요구사항('인물 중심 우선, 고해상도 우선')을 반영해 5개 항목으로 재설계했습니다.",
        BODY
    ))
    story.append(Spacer(1, 3*mm))

    scores = [
        ["항목", "배점", "세부 기준"],
        ["인물 중심", "0 ~ 40점", "세로비율 h/w≥1.3 → 30점, 단독/인터뷰 키워드 +12, 군중 키워드 -12"],
        ["해상도", "0 ~ 25점", "Full HD 이상 25점, HD 19점, SD+ 13점, 저해상도 5점, 정보없음 10점"],
        ["인물 일치", "0 ~ 20점", "사진 제목·설명에 인물명 포함 시 20점"],
        ["톤 일치", "0 ~ 10점", "기사 톤(긍정/진지/부정/중립) 키워드 매칭"],
        ["최신성", "0 ~ 4점", "30일마다 1점 감점"],
        ["합계", "max 99점", "상위 3장 반환"],
    ]
    st = Table(scores, colWidths=[35*mm, 28*mm, W - 44*mm - 63*mm])
    st.setStyle(TableStyle([
        ("BACKGROUND",    (0,0), (-1,0),  DARK),
        ("TEXTCOLOR",     (0,0), (-1,0),  WHITE),
        ("FONTNAME",      (0,0), (-1,0),  "MalgunBd"),
        ("FONTSIZE",      (0,0), (-1,-1), 10),
        ("FONTNAME",      (0,1), (-1,-1), "Malgun"),
        ("ROWBACKGROUNDS",(0,1), (-1,-1), [WHITE, LIGHT]),
        ("BACKGROUND",    (0,-1), (-1,-1), colors.HexColor("#E8F0FE")),
        ("FONTNAME",      (0,-1), (-1,-1), "MalgunBd"),
        ("GRID",          (0,0), (-1,-1), 0.5, colors.HexColor("#D1D5DB")),
        ("TOPPADDING",    (0,0), (-1,-1), 7),
        ("BOTTOMPADDING", (0,0), (-1,-1), 7),
        ("LEFTPADDING",   (0,0), (-1,-1), 10),
        ("ALIGN",         (1,0), (1,-1),  "CENTER"),
    ]))
    story.append(st)
    story.append(Spacer(1, 4*mm))

    story.append(Paragraph(
        "품질 뱃지: 인물중심 점수 ≥ 28점이면 [👤 인물중심], 해상도 점수 ≥ 19점이면 [📐 고화질] 배지를 카드에 자동 표시합니다.",
        BODY_SMALL
    ))
    story.append(Spacer(1, 10*mm))

    # ── 4. 주요 기능 ────────────────────────────────────
    story += section_header("4. 주요 기능")

    features = [
        ("기사 분석 & 인물 태그", [
            "기사 붙여넣기 → GPT-4o-mini가 인물 자동 추출",
            "범죄·민감 기사 감지 시 자동 매칭 차단, 편집장 승인 요구",
            "단일 인물 클릭으로 즉시 매칭, '전체 분석' 버튼으로 일괄 처리",
        ]),
        ("멀티소스 사진 검색", [
            "연합뉴스 RSS + 뉴스1 RSS + 네이버 이미지 API 동시 검색",
            "5분 캐시로 반복 요청 최소화",
            "이미지 프록시(/api/proxy-image)로 CORS·핫링크 차단 우회",
        ]),
        ("CUBE 원클릭 전송", [
            "자동 생성 캡션 → 클립보드 복사",
            "선택 사진 → 서버 프록시 경유 JPG 다운로드",
            "CUBE에서: 사진 첨부 → 캡션 Ctrl+V 두 단계로 완료",
        ]),
        ("외부 사진 라이브러리 연동", [
            "뉴스1 커넥트 — iframe 내장, 자동 키워드 검색",
            "헬로아카이브 — iframe 내장, 키워드 검색 지원",
        ]),
    ]
    for title, bullets in features:
        story.append(Paragraph(title, LABEL))
        story.append(Spacer(1, 2))
        for b in bullets:
            story.append(bullet(b))
        story.append(Spacer(1, 4*mm))

    story.append(Spacer(1, 4*mm))
    story.append(PageBreak())

    # ── 5. 작업 이력 ────────────────────────────────────
    story += section_header("5. 작업 이력 (주요 개선 내역)")

    history = [
        ["날짜", "항목", "내용"],
        ["2026-06-08", "점수 체계 재설계",
         "인물중심·해상도 항목 신설. 이전: 인물일치50+톤30+최신성20 → 이후: 인물중심40+해상도25+인물일치20+톤10+최신성4"],
        ["2026-06-08", "품질 배지 추가",
         "인물중심/고화질 조건 충족 시 갤러리 카드에 자동 배지 표시"],
        ["2026-06-08", "모달 이미지 수정",
         "핫링크 차단 사이트 대응 — 썸네일 프록시로 즉시 표시 후 백그라운드에서 원본 교체"],
        ["2026-06-08", "썸네일 object-fit 변경",
         "cover → contain: 세로형 인물 사진이 잘리지 않고 전체 표시"],
        ["2026-06-08", "이미지 다운로드 프록시",
         "/api/proxy-image 엔드포인트 추가 — CORS 차단 없이 서버 경유 JPG 다운로드"],
        ["2026-06-10", "뉴시스 탭 제거",
         "iframe 미지원으로 활용도 낮아 UI에서 탭·관련 코드 전체 제거"],
    ]
    ht = Table(history, colWidths=[28*mm, 38*mm, W - 44*mm - 66*mm])
    ht.setStyle(TableStyle([
        ("BACKGROUND",    (0,0), (-1,0),  DARK),
        ("TEXTCOLOR",     (0,0), (-1,0),  WHITE),
        ("FONTNAME",      (0,0), (-1,0),  "MalgunBd"),
        ("FONTSIZE",      (0,0), (-1,-1), 9.5),
        ("FONTNAME",      (0,1), (-1,-1), "Malgun"),
        ("ROWBACKGROUNDS",(0,1), (-1,-1), [WHITE, LIGHT]),
        ("GRID",          (0,0), (-1,-1), 0.5, colors.HexColor("#D1D5DB")),
        ("TOPPADDING",    (0,0), (-1,-1), 6),
        ("BOTTOMPADDING", (0,0), (-1,-1), 6),
        ("LEFTPADDING",   (0,0), (-1,-1), 8),
        ("VALIGN",        (0,0), (-1,-1), "TOP"),
    ]))
    story.append(ht)
    story.append(Spacer(1, 10*mm))

    # ── 6. API 엔드포인트 ───────────────────────────────
    story += section_header("6. API 엔드포인트")

    apis = [
        ["메서드", "경로", "역할"],
        ["GET", "/api/photos?q=이름&source=all", "RSS + 네이버 통합 사진 검색 (5분 캐시)"],
        ["GET", "/api/proxy-image?url=<URL>", "이미지 서버 프록시 (CORS·핫링크 우회)"],
        ["POST", "/api/analyze", "GPT-4o-mini 기사 분석 — 인물/톤/카테고리 추출"],
        ["GET", "/api/debug-feeds", "RSS URL 생존 여부 점검"],
    ]
    at = Table(apis, colWidths=[22*mm, 72*mm, W - 44*mm - 94*mm])
    at.setStyle(TableStyle([
        ("BACKGROUND",    (0,0), (-1,0),  ACCENT),
        ("TEXTCOLOR",     (0,0), (-1,0),  WHITE),
        ("FONTNAME",      (0,0), (-1,0),  "MalgunBd"),
        ("FONTSIZE",      (0,0), (-1,-1), 10),
        ("FONTNAME",      (0,1), (-1,-1), "Malgun"),
        ("ROWBACKGROUNDS",(0,1), (-1,-1), [WHITE, LIGHT]),
        ("GRID",          (0,0), (-1,-1), 0.5, colors.HexColor("#D1D5DB")),
        ("TOPPADDING",    (0,0), (-1,-1), 6),
        ("BOTTOMPADDING", (0,0), (-1,-1), 6),
        ("LEFTPADDING",   (0,0), (-1,-1), 10),
        ("ALIGN",         (0,0), (0,-1),  "CENTER"),
    ]))
    story.append(at)
    story.append(Spacer(1, 10*mm))

    # ── 7. 알려진 제약 & 향후 과제 ──────────────────────
    story += section_header("7. 알려진 제약 & 향후 과제")

    story.append(Paragraph("현재 제약 사항", LABEL))
    story.append(Spacer(1, 2))
    for t in [
        "회사 방화벽이 yna.co.kr, news1.kr RSS를 차단할 경우 IT팀에 허용 요청 필요",
        "네이버 API 키 미설정 시 RSS 결과만 제공 — 해상도·인물중심 점수 정확도 하락",
        "RSS 사진은 크기 정보 없어 해상도 점수가 중립(10점) 고정",
        "CUBE 직접 API 연동 불가 (외부 개발사 CMS) — 현재 우회 방식(다운로드+붙여넣기) 유지",
    ]:
        story.append(bullet(t))
    story.append(Spacer(1, 5*mm))

    story.append(Paragraph("향후 개선 아이디어", LABEL))
    story.append(Spacer(1, 2))
    for t in [
        "연합뉴스 API 직접 연동 → 실시간 속보 사진 즉시 반영",
        "사진 중복 제거 로직 강화 (perceptual hash 비교)",
        "사용자별 선택 이력 저장 → 개인화 추천 가중치 적용",
        "CUBE 플러그인 개발 의뢰 → 클립보드 우회 없이 직접 전송",
    ]:
        story.append(bullet(t))
    story.append(Spacer(1, 10*mm))

    # ── 푸터 라인 ───────────────────────────────────────
    story.append(HRFlowable(width="100%", thickness=1, color=colors.HexColor("#D1D5DB"), spaceAfter=6))
    story.append(Paragraph(
        "세계일보 편집부 내부 툴  |  2026.06  |  Node.js 18 + Express + OpenAI GPT-4o-mini",
        style("foot", fontSize=9, leading=13, textColor=GRAY, alignment=1)
    ))

    doc.build(story)
    print(f"PDF 생성 완료: {out}")

build()
