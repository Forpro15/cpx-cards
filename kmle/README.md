# 국시 카드

- 열기: https://forpro15.github.io/cpx-cards/kmle/ (처음 한 번 잠금 코드 입력)
- 카드 본문과 사진은 암호화된 상태(`deck.enc`, `img/*.enc`)로만 올라갑니다. 원본 apkg와 잠금 코드는 저장소에 올리지 않습니다.
- 수정한 카드와 학습 기록은 `kmle-data` 브랜치의 `state.enc`에 암호화되어 저장됩니다.

## 고칠 때

- 화면: `app.js`, `style.css`, `tools/index.src.html` 수정 후 `python3 tools/release.py`
- 덱 교체: `python3 -I tools/build_deck.py <apkg 푼 폴더> . <잠금 코드 파일>` 후 `python3 tools/release.py`
- 카드 번호(K0001 등)를 유지하면 기존 수정 내역과 학습 기록이 그대로 이어집니다.
