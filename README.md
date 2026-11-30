# Orange Music

Spotify 계정으로 로그인해서 쓰는, Apple Music 스타일의 웹 음악 플레이어입니다.
컴퓨터에서는 브라우저에서 바로 재생하고(Premium 필요), 휴대폰에서는 켜져 있는 Spotify 앱을 리모컨처럼 조작합니다.

## 기능

크로스페이드(https://github.com/Jason2538/crossfade)에 연결된 서비스들의 기능을 Apple Music 구조에 맞춰 넣었습니다.

| 어디서                     | 기능                                                                                                                                                                 | 가져온 곳    |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------ |
| 홈 (로그인 후)             | "{이름}의 스테이션"(별) · 나만을 위한 믹스 · 분위기별 음악 · 최신 발매 · 아티스트 피처링 카드. 많이 듣는 아티스트의 안 들어본 곡 + 잊고 있던 좋아요 곡으로 직접 추천 | Luma 방식    |
| 아래 탭 → 추천곡           | 이 계정에 맞춘 추천곡 목록 (재생 / 임의 재생 / 새로 고르기)                                                                                                          | Luma 방식    |
| 검색 → 카테고리 둘러보기   | 장르마다 두 가지 색 그라데이션과 아이콘, 기울어진 앨범 아트(장르별 검색으로 찾아 7일 저장). 누르면 그 장르 플레이리스트, 안 되면 검색                                |              |
| 홈·새로운 음악 → 새 앨범   | 내가 많이 듣거나 팔로우한 아티스트의 새 앨범·싱글만 최신순으로                                                                                                       |              |
| 재생 화면 별               | 듣는 곡을 즐겨찾기(Spotify 좋아요 표시한 곡)에 넣고 빼기(흰 별 = 추가됨), 보관함 > 노래에서 보기                                                                     | Aria         |
| 재생 화면 제목·아티스트    | 제목을 누르면 앨범, 아티스트 이름을 누르면 아티스트 페이지(여러 명이면 고르기)                                                                                       |              |
| 검색                       | 입력하는 대로 바로 검색, 추천 검색어 3개, Spotify / 보관함 탭, 인기 결과, 노래·아티스트·앨범·플레이리스트 필터, 최근 검색                                            |              |
| 아티스트 페이지            | 큰 사진과 이름·ⓘ·▶·☆(즐겨찾는 아티스트), 사진 색으로 물든 화면, 최신 발매·인기곡·앨범·싱글 및 EP·피처링·컴필레이션·아티스트 플레이리스트·유사한 아티스트             |              |
| 앨범·플레이리스트에서 재생 | 누른 곡부터 그 앨범·플레이리스트의 나머지 곡이 이어서 재생, 자동 재생이 켜져 있으면 끝난 뒤 추천곡                                                                   |              |
| 재생 화면 (가로·넓은 화면) | 왼쪽에 앨범 아트와 조작, 오른쪽에 싱크 가사가 늘 보임. 대기열을 열면 오른쪽이 대기열로 바뀜                                                                          | Aria         |
| 재생 화면                  | 외국어 가사 아래 한국어 번역 (설정에서 켜고 끔)                                                                                                                      | Aria         |
| 재생                       | 컴퓨터 브라우저에서 바로 재생 (Web Playback SDK), 재생 기기 고르기                                                                                                   | Aria, Luma   |
| 계정 버튼 → 청취 통계      | 오늘·이번 주·이번 달·30일 들은 시간, 요일/시간대 그래프, 많이 들은 곡·아티스트, 연속 기록, Spotify 순위                                                              | Luma         |
| 계정 버튼 → 친구 · 홈 화면 | 친구가 지금 듣는 곡, 이번 주 순위, 최근 활동, 우리가 많이 들은 곡·아티스트, 취향 궁합. 누르면 내 Spotify로 재생                                                      | 크로스페이드 |
| 계정 버튼 → 설정           | 재생 위치, 수면 타이머, 가사 번역·글자 크기, 크로스페이드 초대 코드, 기록 지우기, 로그아웃                                                                           | Luma, Aria   |

## 빠른 시작

```bash
npm install
npm run dev
```

브라우저에서 http://127.0.0.1:5173 을 열고 **Spotify로 로그인**을 누르세요.

> `localhost`가 아니라 **`127.0.0.1`** 로 열어야 합니다. Spotify는 `localhost` 리디렉션 URI를 허용하지 않습니다.

## Spotify 앱 설정 (최초 1회)

[Spotify Developer Dashboard](https://developer.spotify.com/dashboard) → 내 앱 → **Settings**

1. **Redirect URIs**에 아래 주소를 정확히(끝의 `/` 포함) 추가합니다.
   - 로컬 개발: `http://127.0.0.1:5173/`
   - GitHub Pages: `https://yoominjungpt.github.io/OrangeMusic/`
2. **APIs used**에서 *Web API*와 *Web Playback SDK*를 체크합니다. (브라우저에서 바로 재생하려면 Web Playback SDK가 필요합니다.)
3. 앱이 Development mode라면 **User Management**에 로그인할 Spotify 계정(이메일)을 추가해야 합니다.
   공동작업자도 각자 계정을 추가해야 로그인됩니다.

Client ID는 [`src/config.js`](src/config.js)에 들어 있습니다.
이 앱은 PKCE 방식이라 Client ID만 쓰고, Client ID는 원래 공개되는 값입니다.
**Client Secret은 절대 코드에 넣지 마세요.**

### 예비 키 (Too many requests 대비)

`src/config.js`의 `SPOTIFY_BACKUP_CLIENT_ID`는 두 번째 Spotify 앱의 Client ID입니다.
기본 키가 계속 "Too many requests"를 받으면 자동으로 예비 키로 바뀌고, `BACKUP_CLIENT_HOURS`(12시간) 뒤 기본 키로 돌아갑니다.
자동으로 안 바뀌면 **계정 → 설정 → Spotify 연결 키**에서 직접 바꿀 수 있습니다.
키를 바꿀 때마다 Spotify 로그인 화면을 잠깐 거칩니다.
**예비 앱에도 위 1~3번(Redirect URIs, APIs, User Management)을 똑같이 설정해야** 로그인이 됩니다.

## 명령어

| 명령어           | 설명                                                    |
| ---------------- | ------------------------------------------------------- |
| `npm run dev`    | 개발 서버 (저장하면 자동 새로고침)                      |
| `npm run lint`   | ESLint 검사. 정의 안 된 함수/변수, 빠진 import를 잡아줌 |
| `npm run format` | Prettier로 코드 정리                                    |
| `npm run build`  | `dist/`에 배포용 빌드                                   |
| `npm run check`  | lint + 포맷 확인 + 빌드를 한 번에 (커밋 전에 실행 권장) |

빌드 없이도 동작합니다. 브라우저 기본 ES 모듈만 쓰기 때문에, 저장소 루트를 그대로 GitHub Pages로 서비스해도 됩니다.

## 폴더 구조

```
index.html                 화면 마크업 (탭, 재생 화면, 모달)
src/
  main.js                  시작점: 모듈을 불러오고 setup()을 순서대로 실행
  config.js                Spotify Client ID, 권한(scope)
  state.js                 앱 전체가 공유하는 상태 (state.token, state.current …)
  spotify/auth.js          로그인(PKCE), 토큰 갱신, api() 호출, 설정 모달
  screens.js               홈 / 새로운 음악 / 보관함 / 검색 / 상세 화면, go()
  player.js                재생·일시정지·다음 곡·셔플·반복·대기열
  now-playing/transition.js 미니 플레이어 ↔ 전체 재생 화면 애니메이션
  now-playing/lyrics.js    가사 불러오기(lrclib 등), 싱크, 단어 하이라이트
  ui/render.js             카드·곡 목록 HTML 만들기, init()
  ui/controls.js           아이콘, 볼륨, 테마 색, 슬라이더, 재생 화면 제스처
  ui/gestures.js           탭바 알약, 스와이프로 곡 넘기기, 가장자리 뒤로가기
  utils/dom.js             $ / $$ 단축 함수
  settings.js              설정 저장 (재생 위치, 가사 번역, 크로스페이드 코드 …)
  features/
    crossfade.js           크로스페이드 그룹 기록 열기 (GitHub Pages의 암호화 파일, 초대 코드로 복호화)
    recommend.js           추천곡·스테이션·믹스 만들기 (Spotify 추천 API가 막혀 직접 계산)
    browse-art.js          검색 화면 카테고리 카드의 색·아이콘·앨범 아트
    history.js             내 청취 기록 (Spotify 최근 재생 50곡을 이 기기에 계속 쌓음)
    stats.js               청취 통계 계산 (기간별 시간, 그래프, 순위, 연속 기록)
    translate.js           가사 번역 (Google 번역, 실패하면 MyMemory)
    web-playback.js        브라우저에서 바로 재생 (Spotify Web Playback SDK)
  pages/
    home-picks.js          홈의 스테이션·추천 카드와 추천곡 목록
    account.js             계정 화면 (프로필 사진 버튼)
    stats.js               청취 통계 화면
    friends.js             친구 화면, 홈의 "친구가 듣는 중"
    settings.js            설정 화면, 수면 타이머
    ui.js                  화면 공용 조각 (구분 버튼, 그래프, 목록 줄, 설정 줄)
  now-playing/layout.js    가로 재생 화면 판단 (styles/features.css 와 같은 조건)
  styles/main.css          기본 스타일
  styles/features.css      새 화면들과 가로 재생 화면 스타일
  styles/home-cards.css    홈 카드(스테이션·믹스의 빛), 타일/리스트 보기
  styles/browse.css        검색 화면 카테고리 카드
  styles/wide.css          컴퓨터·가로 화면 배치
```

## 코드 작성 규칙

- 다른 파일의 함수를 쓰려면 `import`하고, 그 파일에서는 `export`해야 합니다.
  빠뜨리면 `npm run lint`가 `no-undef` 에러로 알려줍니다.
- 여러 파일이 같이 바꾸는 값은 `state.js`에 두고 `state.이름`으로 읽고 씁니다.
- 움직이는 효과는 `transform`·`opacity`로만 만드세요. `width`·`top`·`blur` 같은 값을 프레임마다 바꾸면
  브라우저가 매번 다시 배치하고 그려서 끊깁니다. 스크롤마다 실행되는 코드는 값이 바뀔 때만 스타일을 쓰고,
  크기를 먼저 모두 읽은 뒤 한꺼번에 써야 합니다.
- HTML의 `onclick="..."`에서 부르는 함수는 `src/main.js`의 `Object.assign(window, {...})`에도 등록해야 합니다.
- 공동작업은 `main`에 직접 올리지 말고 브랜치를 만들어 PR로 합쳐 주세요.

## 참고

- Spotify가 개발용 앱에서 막아 둔 API(추천 플레이리스트 등)는 자동으로 다른 방법으로 대체하거나 건너뜁니다.
- 가사는 lrclib.net에서 먼저 찾고, 없으면 다른 가사 사이트를 공개 CORS 프록시로 조회합니다.
- `streaming` 권한이 새로 추가됐습니다. 예전에 로그인했다면 한 번 로그아웃 후 다시 로그인해야 브라우저 재생이 됩니다.
- 친구 기록은 크로스페이드가 15분쯤마다 모아 GitHub Pages에 올린 파일을 읽습니다. 크로스페이드 중계 서버의 실시간 "지금 듣는 중"은
  크로스페이드 주소에서만 허용되어 있어 쓰지 않습니다.
- 청취 통계는 Spotify가 주는 최근 50곡을 이 기기에 계속 쌓아서 계산합니다. 앱을 자주 열수록 기록이 길어집니다.
