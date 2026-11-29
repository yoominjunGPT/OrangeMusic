# Orange Music

Spotify 계정으로 로그인해서 쓰는, Apple Music 스타일의 웹 음악 플레이어입니다.
재생은 Spotify Connect로 내 기기(폰, PC의 Spotify 앱 등)를 원격 조작하는 방식입니다.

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
2. **APIs used**에서 *Web API*를 체크합니다.
3. 앱이 Development mode라면 **User Management**에 로그인할 Spotify 계정(이메일)을 추가해야 합니다.
   공동작업자도 각자 계정을 추가해야 로그인됩니다.

Client ID는 [`src/config.js`](src/config.js)에 들어 있습니다.
이 앱은 PKCE 방식이라 Client ID만 쓰고, Client ID는 원래 공개되는 값입니다.
**Client Secret은 절대 코드에 넣지 마세요.**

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
  styles/main.css          전체 스타일
```

## 코드 작성 규칙

- 다른 파일의 함수를 쓰려면 `import`하고, 그 파일에서는 `export`해야 합니다.
  빠뜨리면 `npm run lint`가 `no-undef` 에러로 알려줍니다.
- 여러 파일이 같이 바꾸는 값은 `state.js`에 두고 `state.이름`으로 읽고 씁니다.
- HTML의 `onclick="..."`에서 부르는 함수는 `src/main.js`의 `Object.assign(window, {...})`에도 등록해야 합니다.
- 공동작업은 `main`에 직접 올리지 말고 브랜치를 만들어 PR로 합쳐 주세요.

## 참고

- Spotify가 개발용 앱에서 막아 둔 API(추천 플레이리스트 등)는 자동으로 다른 방법으로 대체하거나 건너뜁니다.
- 가사는 lrclib.net에서 먼저 찾고, 없으면 다른 가사 사이트를 공개 CORS 프록시로 조회합니다.
