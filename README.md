# 도미노피자 재고·발주 자동화 시스템

재고 현황을 파악하고, 부족분에 대해 각 거래처 담당자에게 이메일로 발주 요청할 수 있는 웹 시스템입니다.

## 기능

- **재고 현황 파악**: 품목별 현재재고, 안전재고, MOQ 표시
- **부족분 계산**: 현재재고 < 안전재고 시 발주 필요로 판단
- **발주 권장 수량**: MAX(MOQ, 안전재고 - 현재재고) 자동 계산
- **담당자별 이메일 발송**: 거래처별로 그룹화하여 mailto 링크로 이메일 클라이언트 연동

## 프로젝트 구조

```
├── index.html      # 메인 페이지
├── style.css       # 스타일
├── app.js          # 앱 로직
├── data/
│   └── inventory.json   # 재고·거래처 데이터
├── 자료/                # 원본 xlsx 등
├── vercel.json     # Vercel 배포 설정
└── README.md
```

## 데이터 수정

`data/inventory.json` 파일을 편집하여 재고 데이터를 변경할 수 있습니다.

- **storeName**: 점포명
- **suppliers**: 거래처 목록 (name, manager, email, leadTimeDays, category)
- **inventory**: 재고 품목 (code, name, spec, unit, currentStock, safetyStock, moq, supplier)

## 로컬 실행

브라우저에서 `index.html`을 직접 열거나, 로컬 서버로 실행합니다.

```bash
# Python 3
python -m http.server 8080

# 또는 Node.js (npx)
npx serve .
```

http://localhost:8080 접속

## Vercel 배포

1. GitHub에 저장소 생성 후 프로젝트 푸시
2. [Vercel](https://vercel.com)에 로그인
3. "New Project" → GitHub 저장소 연결
4. 배포 (추가 설정 없이 자동 배포)

## 이메일 발송

두 가지 방식이 있습니다.

1. **이메일로 직접 발송** – Gmail SMTP를 통해 바로 발송 (Vercel 배포 후 사용 가능)
2. **이메일 클라이언트로 열기** – mailto 링크로 기본 이메일 앱 열기

### Gmail 직접 발송 설정 (Vercel)

1. Gmail에서 [앱 비밀번호](https://myaccount.google.com/apppasswords) 생성
2. Vercel 프로젝트 → **Settings** → **Environment Variables**
3. 아래 변수 추가:

| Name | Value |
|------|-------|
| `GMAIL_USER` | 발송자 Gmail 주소 (예: minostar@gmail.com) |
| `GMAIL_APP_PASSWORD` | Gmail 앱 비밀번호 (공백 없이 16자) |

4. 환경 변수 변경 후 **Redeploy** 실행
