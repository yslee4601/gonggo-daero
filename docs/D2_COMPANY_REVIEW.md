# D2 현장 채용상담관 18개 부스 원문 확인표

2026-11-21 조사. **18개 부스, 20개 법인, 73개 사실 후보. 사람 확인과 앱 등록은 각각 0건이다.** 현장 채용상담관의 카드 24개에서 D1의 6개를 제외했다. 제뉴원·제뉴파마, 한미약품·한미사이언스는 각 두 법인이 한 부스를 쓴다. [박람회 현장 명단](https://korcham-careerfair.com/offline) · [D1 확인표](D1_COMPANY_REVIEW.md)

## 원문을 확인할 순서

1. 아래 분담안에서 부스를 골라 행사 카드의 이름과 태그를 확인한다. 공동 부스는 공고의 채용 법인을 먼저 고른다.
2. 각 행의 링크를 열고 표에 적힌 절에서 값·법인·기준일·단위를 대조한다. 확인한 행에만 각자 이름과 확인일을 적는다. 원문이나 값이 바뀌면 그 행을 다시 확인한다.
3. 각 값의 출처에서 공개 재배포를 허용하는 범위를 확인하고 그 근거를 [D2 이용 조건 표](THIRD_PARTY.md#d2-회사-자료)에 적는다. 두 사람이 원문을 확인했고 공개할 수 있는 행을 [D1의 이동 절차](D1_COMPANY_REVIEW.md#사람이-할-확인)에 따라 정식 자료와 등록부에 반영한다. 별칭과 행사 태그도 함께 확인한다. 자료를 옮긴 뒤 `npm run check:data`와 `npm test`를 실행한다.

| 먼저 볼 사람 (분담안) | 부스 | 확인할 법인 | 사실 후보 |
|---|---|---:|---:|
| 현준 | [대구경북첨단의료산업진흥재단](#booth-1) | 1 | 5 |
| 현준 | [트랜스코스모스코리아](#booth-2) | 1 | 4 |
| 현준 | [쎄트렉아이](#booth-3) | 1 | 6 |
| 현준 | [제뉴원사이언스 · 제뉴파마](#booth-4) | 2 | 7 |
| 현준 | [유니테크쓰리디피](#booth-5) | 1 | 3 |
| 현준 | [어드밴텍케이알](#booth-6) | 1 | 2 |
| 현준 | [오토닉스](#booth-7) | 1 | 2 |
| 현준 | [미래컴퍼니](#booth-8) | 1 | 7 |
| 현준 | [한미그룹(한미약품/한미사이언스)](#booth-9) | 2 | 13 |
| 예소 | [남해화학](#booth-10) | 1 | 6 |
| 예소 | [Luxury Business Group](#booth-11) | 1 | 1 |
| 예소 | [세이가쿠샤코리아](#booth-12) | 1 | 2 |
| 예소 | [케어마인더](#booth-13) | 1 | 1 |
| 예소 | [쌍용건설](#booth-14) | 1 | 2 |
| 예소 | [메리츠캐피탈](#booth-15) | 1 | 4 |
| 예소 | [지란지교소프트](#booth-16) | 1 | 2 |
| 예소 | [CAL](#booth-17) | 1 | 3 |
| 예소 | [선일다이파스](#booth-18) | 1 | 3 |

## 값과 날짜를 읽는 법

- 18개 부스 중 15곳에서 본사·사업장 주소 36건을 확보했다. 판정용 분류는 본사 11건, 사업장 25건이다. 럭셔리비지니스그룹·세이가쿠샤코리아·케어마인더는 연락처 주소까지만 찾았다. 이 세 곳의 문의처와 CAL의 서울 채용센터는 `contact_address`로 기록했다. 이 4건은 근무지 판정용 주소로 옮기지 않는다.
- 상장사 5곳은 2025년 사업보고서 직원 표의 합계 행을 사용했다. 직원 1인 평균급여와 신입 초봉은 적용 대상이 다르다. 원문의 백만원은 1,000,000배, 천원은 1,000배로 환산했다. 공공기관은 2025년 결산과 2026년 예산 열을 구분했다.
- 일반 웹페이지의 2026-11-21은 자료를 읽은 날이다. 공시의 결산일, 직원 집계일, 이전일 등이 있으면 해당 날짜를 행에 적었다. 설립일은 값 칸에, 그 값을 뒷받침한 자료의 기준일은 옆 칸에 있다.
- 법인 유형은 ALIO·DART·KIND와 회사 소개를 대조한 수집안이다. 국내 법인의 비상장 여부는 한국거래소 상장법인목록에서 대조했다. 외국계 한국 법인과 일본 법인은 구분했다. 부스의 면접·온라인 표시는 행사 카드에서 읽었다. [한국거래소 상장법인목록](https://kind.krx.co.kr/corpgeneral/corpList.do?method=download)
- 자료가 없는 직원 수·보수는 비워 뒀다. 확인할 사업장이 목록에 없으면 공고에 적힌 지역과 부서부터 묻는다. [원문 55건의 URL과 수집 기록](research/d2-sources.json) · [이용 조건 확인 상태](THIRD_PARTY.md#d2-회사-자료)
- 채용용 본사 안내 주소는 한미약품·한미사이언스의 서울 송파구 위례성대로 14, 남해화학의 여수시 여수산단로 1384로 정했다. 세 법인은 공식 사업장 안내의 본사와 공시 본점이 다르다. 현 판정기는 한쪽만 `hq_address`로 넣으면 다른 쪽을 ‘본사’라고 적은 공고에 ②를 낸다. 따라서 세 주소는 정식 자료로 옮길 때도 `site_address`로 대조하고, 회사가 부르는 본사라는 설명은 출처명에 보존한다. ‘지역 + 본사’ 공고는 실제 배치 사업장을 확인한다. [한미 두 법인](#booth-9) · [남해화학](#booth-10)

<a id="booth-1"></a>

## 대구경북첨단의료산업진흥재단

공공기관 / 연구개발목적기관 #상담 · [행사 카드가 연결한 페이지](https://kmedihub.recruiter.co.kr/career/home)

공공기관 · [법인별 후보 파일](../data/company-candidates/d2/kmedihub.json)

기관번호 C0894. 초임은 대졸·사무직·군미필·무경력의 대졸 최하위 직급을 연간 환산한 값이다. 인턴·계약직 보수와 대조할 때 고용형태를 확인한다. [ALIO 재단 기관별 공시](https://www.alio.go.kr/organ/organDisclosureDtl.do?apbaId=C0894) · [재단 경영공시](https://www.kmedihub.re.kr/index.do?menu_id=00000069) · [ALIO 재단 일반현황](https://www.alio.go.kr/organ/findOrganApbaDtl.json?apbaId=C0894)

| 항목 | 수집한 값 | 기준일 | 원문에서 찾을 곳 | 첫 확인자·날짜 | 두 번째 확인자·날짜 |
|---|---|---|---|---|---|
| 본사 주소 | 대구광역시 동구 동내로88 | 2026-11-21 | [주소(addrCd, addr1)](https://www.alio.go.kr/organ/findOrganApbaDtl.json?apbaId=C0894) | ☐ | ☐ |
| 설립 | 2010-12-14 | 2026-11-21 | [설립일(fdate)](https://www.alio.go.kr/organ/findOrganApbaDtl.json?apbaId=C0894) | ☐ | ☐ |
| 신입 초임 | 2025년 결산 신입사원 초임 연 37,100,000원 (37,100천원) | 2025-12-31 | [2. 신입사원 초임 · 2025년 결산 합계](https://www.alio.go.kr/item/itemReportRight.do?disclosureNo=2026041303149103) | ☐ | ☐ |
| 직원 평균보수 | 2025년 결산 일반정규직 1인당 평균 보수액 연 62,693,000원 (62,693천원) | 2025-12-31 | [1. 직원 평균보수 · 일반정규직 2025년 결산](https://www.alio.go.kr/item/itemReportRight.do?disclosureNo=2026041303149103) | ☐ | ☐ |
| 직원 수 | 일반정규직 현원 359명 (전일제 359명, 단시간 0명) | 2026-09-30 | [1. 임직원수 · 일반정규직 현원 계, 2026년 3/4분기](https://www.alio.go.kr/item/itemReportRight.do?disclosureNo=2026101403253370) | ☐ | ☐ |

<a id="booth-2"></a>

## 트랜스코스모스코리아

중견기업 / 텔레마케팅, 고객관계관리구축 #상담 #온라인 · [행사 카드가 연결한 페이지](https://korcham-careerfair.com/jobs/RC20261111039107)

비상장 · [법인별 후보 파일](../data/company-candidates/d2/transcosmos-korea.json)

센터가 여러 지역에 있다. 공고에 고객사명만 있으면 아래 주소 중 어느 센터에 배치되는지 확인한다. [DART 트랜스코스모스코리아 기업개황](https://dart.fss.or.kr/dsae001/selectPopup.ax?selectKey=00408141)

| 항목 | 수집한 값 | 기준일 | 원문에서 찾을 곳 | 첫 확인자·날짜 | 두 번째 확인자·날짜 |
|---|---|---|---|---|---|
| 본사 주소 | 서울시 영등포구 여의대로 24 FKI타워 35층 | 2026-11-21 | [본사](https://www.trans-cosmos.co.kr/ko/company/location) | ☐ | ☐ |
| 사업장 주소 | 서울시 영등포구 국제금융로8길 31(여의도동, SK증권빌딩) 11층 | 2026-11-21 | [기업부설연구소 (여의도)](https://www.trans-cosmos.co.kr/ko/company/location) | ☐ | ☐ |
| 사업장 주소 | 부산광역시 중구 충장대로 6(중앙동4가, HJ중공업 알앤디센터) 1, 12, 15, 16, 17층 | 2026-11-21 | [CX SQUARE 부산1](https://www.trans-cosmos.co.kr/ko/company/location) | ☐ | ☐ |
| 설립 | 2001-05-22 | 2026-11-21 | [설립일](https://dart.fss.or.kr/dsae001/selectPopup.ax?selectKey=00408141) | ☐ | ☐ |

<a id="booth-3"></a>

## 쎄트렉아이

대기업 / 제조업 #상담 · [행사 카드가 연결한 페이지](https://satreci.careerlink.kr/)

상장 · [법인별 후보 파일](../data/company-candidates/d2/satrec-initiative.json)

법인과 연구소를 사업보고서와 대조했다. 직원 수와 급여는 보고서의 직원 표 합계다. 표에 따로 실린 소속 외 근로자는 제외했다. [KIND 쎄트렉아이 제27기 정정 사업보고서](https://kind.krx.co.kr/external/2026/04/06/000974/20260406002609/11011.htm)

| 항목 | 수집한 값 | 기준일 | 원문에서 찾을 곳 | 첫 확인자·날짜 | 두 번째 확인자·날짜 |
|---|---|---|---|---|---|
| 본사 주소 | 대전 유성구 엑스포로 441 | 2026-11-21 | [문지연구소 (본사)](https://www.satreci.com/kr/page/14) | ☐ | ☐ |
| 사업장 주소 | 대전 유성구 유성대로 1628번길 21 | 2026-11-21 | [전민연구소](https://www.satreci.com/kr/page/14) | ☐ | ☐ |
| 설립 | 1999-12-29 | 2025-12-31 | [I. 회사의 개요 · 설립일자](https://kind.krx.co.kr/external/2026/04/06/000974/20260406002609/11011.htm) | ☐ | ☐ |
| 상장시장 | 코스닥 (2008-06-13 상장) | 2025-12-31 | [I. 회사의 개요 · 설립일자와 상장](https://kind.krx.co.kr/external/2026/04/06/000974/20260406002609/11011.htm) | ☐ | ☐ |
| 직원 수 | 직원 513명 (기간의 정함이 없는 근로자 475명, 기간제 38명) | 2025-12-31 | [VIII. 직원 등 현황 · 합계](https://kind.krx.co.kr/external/2026/04/06/000974/20260406002609/11011.htm) | ☐ | ☐ |
| 직원 평균보수 | 2025년 직원 1인 평균 급여액 80,000,000원 (80백만원) | 2025-12-31 | [VIII. 직원 등 현황 · 1인평균 급여액 합계](https://kind.krx.co.kr/external/2026/04/06/000974/20260406002609/11011.htm) | ☐ | ☐ |

<a id="booth-4"></a>

## 제뉴원사이언스 · 제뉴파마

중견기업 / 도매 및 소매업 #상담 · [행사 카드가 연결한 페이지](https://genuone.recruiter.co.kr/career/home)

### 제뉴원사이언스

비상장 · [법인별 후보 파일](../data/company-candidates/d2/genuone-sciences.json)

공동 부스의 서울 본사·화성 중앙연구소·세종사업장이다. 제천은 제뉴파마 본사로 별도 기록했다. [DART 제뉴원사이언스 기업개황](https://dart.fss.or.kr/dsae001/selectPopup.ax?selectKey=01560350) · [제뉴원사이언스 회사위치](https://www.genuonesciences.com/contact/location/)

회사 안내는 중앙연구소 주소를 ‘화성시 삼성1로2길 16’으로 표기한다. 현재 근무지 판정은 공고와 확인된 주소에 모두 ‘화성시’가 있으면 시 단위 일치로 ①을 낸다. 두 주소에 서로 다른 일반구가 적혀 있어도 같다. 공고에 시 이름 없이 ‘만세구’만 적히면, 구 표기가 없는 이 연구소 주소로는 근거가 부족해 ④가 된다. [근무지 비교 테스트](../src/engine/region.test.ts)

| 항목 | 수집한 값 | 기준일 | 원문에서 찾을 곳 | 첫 확인자·날짜 | 두 번째 확인자·날짜 |
|---|---|---|---|---|---|
| 본사 주소 | 서울 중구 세종대로 39 서울상공회의소 5층 | 2026-11-21 | [서울 본사](https://www.genuonesciences.com/contact/location/) | ☐ | ☐ |
| 사업장 주소 | 경기도 화성시 삼성1로2길 16 | 2026-11-21 | [중앙연구소](https://www.genuonesciences.com/contact/location/) | ☐ | ☐ |
| 사업장 주소 | 세종시 전의면 산단길 245 | 2026-11-21 | [세종사업장](https://www.genuonesciences.com/contact/location/) | ☐ | ☐ |
| 설립 | 2020-11-20 | 2026-11-21 | [설립일](https://dart.fss.or.kr/dsae001/selectPopup.ax?selectKey=01560350) | ☐ | ☐ |

### 제뉴파마

비상장 · [법인별 후보 파일](../data/company-candidates/d2/genu-pharma.json)

제뉴파마는 제천을 본사, 서울을 지사로 안내한다. 서울 건물만으로 같은 부스의 두 법인을 구분할 수 없다. [DART 제뉴파마 기업개황](https://dart.fss.or.kr/dsae001/selectPopup.ax?selectKey=01591022) · [제뉴파마 사업장](https://www.genupharma.com/about/location.php)

| 항목 | 수집한 값 | 기준일 | 원문에서 찾을 곳 | 첫 확인자·날짜 | 두 번째 확인자·날짜 |
|---|---|---|---|---|---|
| 본사 주소 | 충청북도 제천시 바이오밸리 2로 93 (왕암동) | 2026-11-21 | [제천본사](https://www.genupharma.com/about/location.php) | ☐ | ☐ |
| 사업장 주소 | 서울특별시 중구 세종대로 39, 대한상공회의소 5층 | 2026-11-21 | [서울지사](https://www.genupharma.com/about/location.php) | ☐ | ☐ |
| 설립 | 2021-08-19 | 2026-11-21 | [설립일](https://dart.fss.or.kr/dsae001/selectPopup.ax?selectKey=01591022) | ☐ | ☐ |

<a id="booth-5"></a>

## 유니테크쓰리디피

중소기업 / 제조업 #상담 #면접 · [행사 카드가 연결한 페이지](https://korcham-careerfair.com/jobs/RC20261111039133)

비상장 · [법인별 후보 파일](../data/company-candidates/d2/unitech3dp.json)

행사 카드는 면접을 표시한다. 회사는 같은 도로명에 사무실과 연구개발·제조 공간을 따로 안내한다. 부서별 건물과 호수를 대조한다. [유니테크쓰리디피 회사 홈페이지](https://www.unitech3dp.com/) · [한국거래소 KIND 상장법인목록](https://kind.krx.co.kr/corpgeneral/corpList.do?method=download)

| 항목 | 수집한 값 | 기준일 | 원문에서 찾을 곳 | 첫 확인자·날짜 | 두 번째 확인자·날짜 |
|---|---|---|---|---|---|
| 사업장 주소 | 대전시 유성구 문지로 193, KAIST 문지캠퍼스 창조관 2221,2222호 | 2026-11-21 | [하단 사무실](https://www.unitech3dp.com/) | ☐ | ☐ |
| 사업장 주소 | 대전시 유성구 문지로 193, KAIST 문지캠퍼스 부속 2동 101,102호 | 2026-11-21 | [하단 연구개발부서 & 제조 센터 · 부속 2동](https://www.unitech3dp.com/) | ☐ | ☐ |
| 사업장 주소 | 대전시 유성구 문지로 193, KAIST 문지캠퍼스 부속 1동 105, 106호 | 2026-11-21 | [하단 연구개발부서 & 제조 센터 · 부속 1동](https://www.unitech3dp.com/) | ☐ | ☐ |

<a id="booth-6"></a>

## 어드밴텍케이알

외국계 법인 / 정보통신업 #상담 #온라인 · [행사 카드가 연결한 페이지](https://korcham-careerfair.com/jobs/RC20261111039105)

비상장 · [법인별 후보 파일](../data/company-candidates/d2/advantech-kr.json)

산업통상부의 국내 법인 주소와 회사가 공고에 적은 근무 장소가 강서로 463으로 일치한다. DART 기업개황에는 강서로 468이 남아 있다. 463은 사업장 주소로만 기록하고, 본점 이전 시점은 보류한다. [산업통상부 어드밴텍케이알 외국인투자기업정보](https://insc.kisc.org/motie/cor2/cor_view.jsp?corp_id=K0282121) · [DART 어드밴텍케이알 기업개황](https://dart.fss.or.kr/dsae001/selectPopup.ax?selectKey=00919841) · [어드밴텍 한국법인 엔지니어 채용 안내](https://www.advantech.com/ko-kr/careers/job-search/4707eb5c-abe2-486d-b1f0-5c85d0827cd9)

| 항목 | 수집한 값 | 기준일 | 원문에서 찾을 곳 | 첫 확인자·날짜 | 두 번째 확인자·날짜 |
|---|---|---|---|---|---|
| 사업장 주소 | 서울특별시 강서구 강서로 463(마곡동) 4층 (마곡동, 새싹타워) | 2026-11-21 | [국내 법인 주소](https://insc.kisc.org/motie/cor2/cor_view.jsp?corp_id=K0282121) | ☐ | ☐ |
| 설립 | 2009-02-06 | 2026-11-21 | [설립일](https://dart.fss.or.kr/dsae001/selectPopup.ax?selectKey=00919841) | ☐ | ☐ |

<a id="booth-7"></a>

## 오토닉스

중견기업 / 제조업 #상담 #온라인 · [행사 카드가 연결한 페이지](https://autonics.career.greetinghr.com/ko/autonics)

비상장 · [법인별 후보 파일](../data/company-candidates/d2/autonics.json)

박람회가 연결한 채용 사이트로 참가사를 식별했다. 회사소개에 부산 석대 본사 이전 이력이 있고 하단 주소는 부산 법인 공시와 같다. 서울 R&D센터는 병무청의 지정업체 주소로 대조했다. 충북 진천의 동명 법인은 별도다. [오토닉스 공식 채용 홈페이지](https://autonics.career.greetinghr.com/ko/autonics) · [DART 부산 오토닉스 기업개황](https://dart.fss.or.kr/dsae001/selectPopup.ax?selectKey=00141972) · [DART 충북 진천 오토닉스 기업개황](https://dart.fss.or.kr/dsae001/selectPopup.ax?selectKey=01452389)

| 항목 | 수집한 값 | 기준일 | 원문에서 찾을 곳 | 첫 확인자·날짜 | 두 번째 확인자·날짜 |
|---|---|---|---|---|---|
| 본사 주소 | 부산광역시 해운대구 반송로 513번길 18 | 2026-11-21 | [연혁 2014.08 본사 이전 · 하단 주소](https://www.autonics.com/kr/company/information/overview) | ☐ | ☐ |
| 사업장 주소 | 서울특별시 강서구 마곡중앙5로1길39 (주) 오토닉스R&D센터 | 2026-11-21 | [지정업체정보 · (주)오토닉스 R&D센터 주소](https://work.mma.go.kr/caisBYIS/search/byjjecgeomsaekView.do?byjjeopche_cd=220240069) | ☐ | ☐ |

<a id="booth-8"></a>

## 미래컴퍼니

중소기업 / 제조업 #상담 #온라인 · [행사 카드가 연결한 페이지](https://korcham-careerfair.com/jobs/RC20261111039129)

상장 · [법인별 후보 파일](../data/company-candidates/d2/meerecompany.json)

1984년 미래엔지니어링 창업과 1992년 법인전환을 구분한다. 본사 주소는 2026년 3월 제출한 보고서 표지의 만세구 표기를 사용했다. [KIND 미래컴퍼니 제33기 사업보고서](https://kind.krx.co.kr/external/2026/03/20/001562/20260320005568/11011.htm) · [미래컴퍼니 Contact Us](https://www.meerecompany.com/ko/pages/contact-us/)

| 항목 | 수집한 값 | 기준일 | 원문에서 찾을 곳 | 첫 확인자·날짜 | 두 번째 확인자·날짜 |
|---|---|---|---|---|---|
| 본사 주소 | 경기도 화성시 만세구 양감면 정문송산로 69-12 | 2026-03-20 | [표지 · 본점 소재지 (제출일 표기)](https://kind.krx.co.kr/external/2026/03/20/001562/20260320005568/11011.htm) | ☐ | ☐ |
| 사업장 주소 | 서울특별시 송파구 송파대로 155 송파농협 3층 | 2026-11-21 | [서울사무소](https://www.meerecompany.com/ko/pages/contact-us/) | ☐ | ☐ |
| 사업장 주소 | 충청남도 천안시 서북구 백석공단1로 10 천안미래에이스하이테크시티 A동 701호 | 2026-11-21 | [천안 Office](https://www.meerecompany.com/ko/pages/contact-us/) | ☐ | ☐ |
| 설립 | 1992-12-30 (법인전환) | 2025-12-31 | [I. 회사의 개요 · 설립 일자 및 존속 기간](https://kind.krx.co.kr/external/2026/03/20/001562/20260320005568/11011.htm) | ☐ | ☐ |
| 상장시장 | 코스닥 (2005-01-04 상장) | 2025-12-31 | [I. 주권상장 현황 및 일자](https://kind.krx.co.kr/external/2026/03/20/001562/20260320005568/11011.htm) | ☐ | ☐ |
| 직원 수 | 직원 364명 (기간의 정함이 없는 근로자 359명, 기간제 5명) | 2025-12-31 | [VIII. 직원 등 현황 · 합계](https://kind.krx.co.kr/external/2026/03/20/001562/20260320005568/11011.htm) | ☐ | ☐ |
| 직원 평균보수 | 2025년 직원 1인 평균 급여액 63,000,000원 (63백만원) | 2025-12-31 | [VIII. 직원 등 현황 · 1인평균 급여액 합계](https://kind.krx.co.kr/external/2026/03/20/001562/20260320005568/11011.htm) | ☐ | ☐ |

<a id="booth-9"></a>

## 한미그룹(한미약품/한미사이언스)

중견기업 / 제조업 #상담 · [행사 카드가 연결한 페이지](https://korcham-careerfair.com/jobs/RC20261111039157)

### 한미약품

상장 · [법인별 후보 파일](../data/company-candidates/d2/hanmi-pharm.json)

사업보고서 본점은 화성시 만세구 팔탄면 무하로 214다. 회사 길 안내는 서울을 본사, 팔탄을 사업장으로 부른다. 공고가 ‘본사’라고만 적으면 법인과 배치 장소를 확인한다. [KIND 한미약품 제16기 사업보고서](https://kind.krx.co.kr/external/2026/03/20/001525/20260320005475/11011.htm) · [한미약품 찾아오시는 길](https://hanmi.co.kr/about/hanmi-pharm/location.hm)

| 항목 | 수집한 값 | 기준일 | 원문에서 찾을 곳 | 첫 확인자·날짜 | 두 번째 확인자·날짜 |
|---|---|---|---|---|---|
| 사업장 주소 | 서울특별시 송파구 위례성대로 14 | 2026-11-21 | [본사 (회사 길 안내)](https://hanmi.co.kr/about/hanmi-pharm/location.hm) | ☐ | ☐ |
| 사업장 주소 | 경기도 화성시 만세구 팔탄면 무하로 214 | 2026-03-20 | [표지 · 본점 소재지 (회사 길 안내의 팔탄사업장)](https://kind.krx.co.kr/external/2026/03/20/001525/20260320005475/11011.htm) | ☐ | ☐ |
| 사업장 주소 | 경기도 평택시 팽성읍 추팔산단로 114 | 2026-11-21 | [평택사업장](https://hanmi.co.kr/about/hanmi-pharm/location.hm) | ☐ | ☐ |
| 설립 | 2010-07-01 (인적분할) | 2025-12-31 | [I. 회사의 개요 · 설립일자](https://kind.krx.co.kr/external/2026/03/20/001525/20260320005475/11011.htm) | ☐ | ☐ |
| 상장시장 | 유가증권시장 (2010-07-30 재상장) | 2025-12-31 | [I. 회사의 개요 · 주권상장](https://kind.krx.co.kr/external/2026/03/20/001525/20260320005475/11011.htm) | ☐ | ☐ |
| 직원 수 | 직원 2,382명 (기간의 정함이 없는 근로자 2,319명, 기간제 63명) | 2025-12-31 | [VIII. 직원 등 현황 · 합계](https://kind.krx.co.kr/external/2026/03/20/001525/20260320005475/11011.htm) | ☐ | ☐ |
| 직원 평균보수 | 2025년 직원 1인 평균 급여액 86,000,000원 (86백만원) | 2025-12-31 | [VIII. 직원 등 현황 · 1인평균 급여액 합계](https://kind.krx.co.kr/external/2026/03/20/001525/20260320005475/11011.htm) | ☐ | ☐ |

### 한미사이언스

상장 · [법인별 후보 파일](../data/company-candidates/d2/hanmi-science.json)

사업보고서 본점은 화성시 만세구 팔탄면 무하로 214다. 길 안내의 서울 본사 및 평택 송탄공장을 따로 대조한다. 직원·보수 표는 한미사이언스에만 적용한다. [KIND 한미사이언스 제53기 사업보고서](https://kind.krx.co.kr/external/2026/03/20/001590/20260320005666/11011.htm) · [한미사이언스 찾아오시는길](https://hanmiscience.co.kr/science/handler/Company-Map)

| 항목 | 수집한 값 | 기준일 | 원문에서 찾을 곳 | 첫 확인자·날짜 | 두 번째 확인자·날짜 |
|---|---|---|---|---|---|
| 사업장 주소 | 서울특별시 송파구 위례성대로 14 | 2026-11-21 | [한미사이언스 본사 (회사 길 안내)](https://hanmiscience.co.kr/science/handler/Company-Map) | ☐ | ☐ |
| 사업장 주소 | 경기도 평택시 산단로 106 | 2026-11-21 | [한미사이언스 송탄공장](https://hanmiscience.co.kr/science/handler/Company-Map) | ☐ | ☐ |
| 설립 | 1973-06-15 | 2025-12-31 | [I. 회사의 개요 · 설립일자](https://kind.krx.co.kr/external/2026/03/20/001590/20260320005666/11011.htm) | ☐ | ☐ |
| 상장시장 | 유가증권시장 (1988-06-20 상장, 인적분할 후 2010-07-30 재상장) | 2025-12-31 | [I. 주권상장 현황과 표 아래 주석](https://kind.krx.co.kr/external/2026/03/20/001590/20260320005666/11011.htm) | ☐ | ☐ |
| 직원 수 | 직원 489명 (기간의 정함이 없는 근로자 477명, 기간제 12명) | 2025-12-31 | [VIII. 직원 등 현황 · 합계](https://kind.krx.co.kr/external/2026/03/20/001590/20260320005666/11011.htm) | ☐ | ☐ |
| 직원 평균보수 | 2025년 직원 1인 평균 급여액 73,000,000원 (73백만원) | 2025-12-31 | [VIII. 직원 등 현황 · 1인평균 급여액 합계](https://kind.krx.co.kr/external/2026/03/20/001590/20260320005666/11011.htm) | ☐ | ☐ |

<a id="booth-10"></a>

## 남해화학

대기업 / 제조업 #상담 · [행사 카드가 연결한 페이지](https://korcham-careerfair.com/jobs/RC20261117039391)

상장 · [법인별 후보 파일](../data/company-candidates/d2/namhae-chemical.json)

사업보고서에 등기 본점(서울 강남구 테헤란로 113길 15)과 여수 본사가 따로 나온다. 서울사무소는 서대문구다. 공고에서 ‘본사’가 어느 주소를 뜻하는지 확인한다. 여수 주소의 행정구역은 회사 원문 표기를 유지했다. [KIND 남해화학 제52기 사업보고서](https://kind.krx.co.kr/external/2026/03/19/000831/20260319003629/11011.htm) · [남해화학 사업장소개](https://www.nhchem.co.kr/sub/company/place.html)

| 항목 | 수집한 값 | 기준일 | 원문에서 찾을 곳 | 첫 확인자·날짜 | 두 번째 확인자·날짜 |
|---|---|---|---|---|---|
| 사업장 주소 | 전남 여수시 여수산단로 1384 | 2026-11-21 | [본사 및 여수공장](https://www.nhchem.co.kr/sub/company/place.html) | ☐ | ☐ |
| 사업장 주소 | 서울시 서대문구 통일로 81 NH농협생명빌딩(서관) 3층 | 2026-11-21 | [서울사무소](https://www.nhchem.co.kr/sub/company/place.html) | ☐ | ☐ |
| 설립 | 1974-05-08 | 2025-12-31 | [I. 회사의 주요 연혁 · 남해화학주식회사 설립](https://kind.krx.co.kr/external/2026/03/19/000831/20260319003629/11011.htm) | ☐ | ☐ |
| 상장시장 | 유가증권시장 (1995-11-10 상장) | 2025-12-31 | [I. 주권상장 현황 및 일자](https://kind.krx.co.kr/external/2026/03/19/000831/20260319003629/11011.htm) | ☐ | ☐ |
| 직원 수 | 직원 587명 (기간의 정함이 없는 근로자 563명, 기간제 24명) | 2025-12-31 | [VIII. 직원 등 현황 · 합계](https://kind.krx.co.kr/external/2026/03/19/000831/20260319003629/11011.htm) | ☐ | ☐ |
| 직원 평균보수 | 2025년 직원 1인 평균 급여액 100,391,000원 (100,391천원) | 2025-12-31 | [VIII. 직원 등 현황 · 1인평균 급여액 합계, 단위 천원](https://kind.krx.co.kr/external/2026/03/19/000831/20260319003629/11011.htm) | ☐ | ☐ |

<a id="booth-11"></a>

## Luxury Business Group

외국계 법인 / 교육 서비스업 #상담 #면접 · [행사 카드가 연결한 페이지](https://korcham-careerfair.com/jobs/RC20261118039501)

비상장 · [법인별 후보 파일](../data/company-candidates/d2/luxury-business-group.json)

행사 영문명과 국내 법인명은 회사·산업통상부 양쪽의 사업자번호 211-88-27820으로 연결했다. 두 출처의 주소가 강남구와 중구로 갈린다. 서울 연락처만 보관하고 본점과 고객사 배치 장소는 보류한다. [산업통상부 럭셔리비지니스그룹 외국인투자기업정보](https://insc.kisc.org/motie/cor2/cor_view.jsp?corp_id=K0278759) · [LBG 오피스 정보](https://luxurybusiness-group.com/bbs/board.php?bo_table=location&lang=ko_KR) · [한국거래소 KIND 상장법인목록](https://kind.krx.co.kr/corpgeneral/corpList.do?method=download)

| 항목 | 수집한 값 | 기준일 | 원문에서 찾을 곳 | 첫 확인자·날짜 | 두 번째 확인자·날짜 |
|---|---|---|---|---|---|
| 연락처 주소 | 14F Yuwon Bldg, 116 Seosomun-ro Jung-gu, Seoul 04513, Korea | 2026-11-21 | [하단 LBG 서울 연락처](https://luxurybusiness-group.com/bbs/board.php?bo_table=location&lang=ko_KR) | ☐ | ☐ |

<a id="booth-12"></a>

## 세이가쿠샤코리아

외국계 법인 / 교육 서비스업 #상담 #면접 · [행사 카드가 연결한 페이지](https://korcham-careerfair.com/jobs/RC20261111039143)

비상장 · [법인별 후보 파일](../data/company-candidates/d2/seigakusha-korea.json)

교육·취업 알선 업체의 강남 문의처다. 알선받는 일본 회사의 근무지는 공고별로 확인한다. 회사 연혁에는 설립 연월까지 적혀 있다. 외투기업 등록일은 별도 날짜다. [산업통상부 세이가쿠샤코리아 외국인투자기업정보](https://insc.kisc.org/motie/cor2/cor_view.jsp?corp_id=K0307343) · [세이가쿠샤코리아 회사 소개](https://gangnamjapan.com/about-us/) · [한국거래소 KIND 상장법인목록](https://kind.krx.co.kr/corpgeneral/corpList.do?method=download)

| 항목 | 수집한 값 | 기준일 | 원문에서 찾을 곳 | 첫 확인자·날짜 | 두 번째 확인자·날짜 |
|---|---|---|---|---|---|
| 연락처 주소 | 서울시 강남구 논현로85길 23 영원빌딩 502호 | 2026-11-21 | [문의 · 주소](https://gangnamjapan.com/contact-us/) | ☐ | ☐ |
| 설립 | 2018년 11월 (일자 미기재) | 2026-11-21 | [회사 연혁 · 2018년 11월](https://gangnamjapan.com/about-us/) | ☐ | ☐ |

<a id="booth-13"></a>

## 케어마인더

중소기업 / 정보통신업 #상담 · [행사 카드가 연결한 페이지](https://korcham-careerfair.com/jobs/RC20261111039159)

비상장 · [법인별 후보 파일](../data/company-candidates/d2/careminder.json)

회사 홈페이지와 회사가 직접 게시한 케어노트 앱 소개의 수원 주소가 일치한다. 두 자료 모두 본사나 공고의 근무지라고 명시하지 않아 연락처로만 기록했다. [케어마인더 공식 홈페이지](https://careminder.biz/ko) · [케어마인더가 게시한 케어노트 앱 소개](https://play.google.com/store/apps/details?id=com.careminder.carenote.app&hl=ko) · [한국거래소 KIND 상장법인목록](https://kind.krx.co.kr/corpgeneral/corpList.do?method=download)

| 항목 | 수집한 값 | 기준일 | 원문에서 찾을 곳 | 첫 확인자·날짜 | 두 번째 확인자·날짜 |
|---|---|---|---|---|---|
| 연락처 주소 | 경기도 수원시 장안구 서부로2066 23101호 | 2026-11-21 | [하단 주식회사 케어마인더 주소](https://careminder.biz/ko) | ☐ | ☐ |

<a id="booth-14"></a>

## 쌍용건설

중견기업 / 건설업 #상담 · [행사 카드가 연결한 페이지](https://ssyenc.com)

비상장 · [법인별 후보 파일](../data/company-candidates/d2/ssangyong-enc.json)

본사는 서울 송파구다. 건설 현장 배치 공고에는 현장 소재지가 따로 필요하다. 회사 연혁의 1977년 창립일은 DART 설립일과 일치한다. [쌍용건설 글로벌 네트워크](https://www.ssyenc.com/kr/company/global-network) · [쌍용건설 연혁](https://www.ssyenc.com/kr/company/history) · [DART 쌍용건설 기업개황](https://dart.fss.or.kr/dsae001/selectPopup.ax?selectKey=00138206)

| 항목 | 수집한 값 | 기준일 | 원문에서 찾을 곳 | 첫 확인자·날짜 | 두 번째 확인자·날짜 |
|---|---|---|---|---|---|
| 본사 주소 | 서울 송파구 올림픽로 299(신천동) | 2026-11-21 | [찾아오시는 길 · 쌍용건설 주소](https://www.ssyenc.com/kr/footer/locate) | ☐ | ☐ |
| 설립 | 1977-10-18 | 2026-11-21 | [1977.10 · 쌍용종합건설 창립](https://www.ssyenc.com/kr/company/history) | ☐ | ☐ |

<a id="booth-15"></a>

## 메리츠캐피탈

대기업 / 금융 및 보험업 #상담 · [행사 카드가 연결한 페이지](https://korcham-careerfair.com/jobs/RC20261111039163)

비상장 · [법인별 후보 파일](../data/company-candidates/d2/meritz-capital.json)

그룹 경영공시 89쪽 본점 현황의 메리츠캐피탈 행과 회사 길 안내에 Three IFC가 나온다. DART 기업개황에는 국제금융로2길 11이 남아 있어 설립일에만 사용했다. 지주·증권사의 직원 보수는 가져오지 않았다. [메리츠금융지주 2025년 경영공시](https://m.meritzgroup.com/FileDownload.do?orgFileName=CY2025%EB%85%84+%EA%B2%BD%EC%98%81%EA%B3%B5%EC%8B%9C_v1.0.pdf&path=%2Fhld%2Fattach%2F2026%2F20260331%2F202603311717578640001U.pdf) · [DART 메리츠캐피탈 기업개황](https://dart.fss.or.kr/dsae001/selectPopup.ax?selectKey=00933504) · [메리츠캐피탈 찾아오시는 길](https://www.meritzcapital.co.kr/cy/cy01010107V)

| 항목 | 수집한 값 | 기준일 | 원문에서 찾을 곳 | 첫 확인자·날짜 | 두 번째 확인자·날짜 |
|---|---|---|---|---|---|
| 본사 주소 | 서울특별시 영등포구 국제금융로 10 Three IFC 23층 | 2026-11-21 | [찾아오시는길 · 주소](https://www.meritzcapital.co.kr/cy/cy01010107V) | ☐ | ☐ |
| 사업장 주소 | 부산광역시 연제구 경기장로 15, 211호(사직오토랜드) | 2026-11-21 | [부산지점](https://www.meritzcapital.co.kr/cs/cs01010102V) | ☐ | ☐ |
| 사업장 주소 | 대전광역시 유성구 유성대로 510, 253호(복용동자동차매매센타) | 2026-11-21 | [대전영업소](https://www.meritzcapital.co.kr/cs/cs01010102V) | ☐ | ☐ |
| 설립 | 2012-03-20 | 2026-11-21 | [설립일](https://dart.fss.or.kr/dsae001/selectPopup.ax?selectKey=00933504) | ☐ | ☐ |

<a id="booth-16"></a>

## 지란지교소프트

중소기업 / 정보통신업 #상담 #온라인 · [행사 카드가 연결한 페이지](https://korcham-careerfair.com/jobs/RC20261118039491)

비상장 · [법인별 후보 파일](../data/company-candidates/d2/jiransoft.json)

회사 홈페이지 하단의 사업자번호 314-81-14867이 2026-07-06 공시의 보고자와 일치한다. 두 주소에 해당하는 사업장 이름은 채용 페이지의 판교사옥·대전사무소 표기와 대조했다. 지란지교시큐리티는 공시의 발행회사다. [지란지교소프트 채용 홈페이지](https://career.jiransoft.co.kr/) · [KIND 지란지교소프트 주식등의 대량보유상황보고서](https://kind.krx.co.kr/external/2026/07/06/000326/20260706000720/00636.htm) · [한국거래소 KIND 상장법인목록](https://kind.krx.co.kr/corpgeneral/corpList.do?method=download)

| 항목 | 수집한 값 | 기준일 | 원문에서 찾을 곳 | 첫 확인자·날짜 | 두 번째 확인자·날짜 |
|---|---|---|---|---|---|
| 사업장 주소 | 경기도 성남시 수정구 금토로 80번길 37 (금토동) 인피니티타워 W동 10층, 11층 | 2026-11-21 | [홈페이지 하단 · 성남 주소](https://www.jiransoft.co.kr/) | ☐ | ☐ |
| 사업장 주소 | 대전광역시 유성구 테크노3로 65 (관평동) 한신S메카 603호 | 2026-11-21 | [홈페이지 하단 · 대전 주소](https://www.jiransoft.co.kr/) | ☐ | ☐ |

<a id="booth-17"></a>

## CAL

외국 기업 / 정보통신업 #상담 #면접 #온라인 · [행사 카드가 연결한 페이지](https://korcham-careerfair.com/jobs/RC20261110039044)

외국 · [법인별 후보 파일](../data/company-candidates/d2/cal-japan.json)

회사 안내에서 도쿄는 本社, 오사카는 本店으로 구분한다. 서울은 한국 리크루트센터와 CAL KOREA의 공동 사무실이다. 일본 채용 직무의 배치 장소는 별도 확인한다. [キャル株式会社 会社案内](https://cal.co.jp/about/profile/) · [キャル株式会社 한국 리크루트센터 이전 공지](https://cal.co.jp/news/2096/)

| 항목 | 수집한 값 | 기준일 | 원문에서 찾을 곳 | 첫 확인자·날짜 | 두 번째 확인자·날짜 |
|---|---|---|---|---|---|
| 본사 주소 | 東京都千代田区神田相生町1 秋葉原フコク生命ビル 5F | 2026-11-21 | [プロフィール · 本社所在地 (도쿄 본사)](https://cal.co.jp/about/profile/) | ☐ | ☐ |
| 직원 수 | 직원 3,280명 (회사 안내 従業員数) | 2026-09-01 | [プロフィール · 従業員数 (2026年9月1日時点)](https://cal.co.jp/about/profile/) | ☐ | ☐ |
| 연락처 주소 | #303, 97 Toegye-ro, Jung-gu, Seoul 04535 | 2026-03-30 | [한국 채용센터·CAL KOREA 공동 사무실 이전일](https://cal.co.jp/news/2096/) | ☐ | ☐ |

<a id="booth-18"></a>

## 선일다이파스

중견기업 / 제조업 #상담 #면접 #온라인 · [행사 카드가 연결한 페이지](https://www.sunildyfas.com/bbs/board.php?bo_table=05sub01)

비상장 · [법인별 후보 파일](../data/company-candidates/d2/sunil-dyfas.json)

진천군 원본 CSV에서 선일다이파스를 찾으면 같은 사업장 주소가 여러 줄 나온다. 주소 한 건으로 셌다. 본사는 DART 기업개황의 성남 주소를 대조한다. [DART 선일다이파스 기업개황](https://dart.fss.or.kr/dsae001/selectPopup.ax?selectKey=00132071) · [진천군 사업장폐기물 신고현황](https://www.data.go.kr/data/15061975/fileData.do) · [진천군 사업장 신고현황 원본 CSV](https://www.data.go.kr/cmm/cmm/fileDownload.do?atchFileId=FILE_000000003596403&fileDetailSn=1)

| 항목 | 수집한 값 | 기준일 | 원문에서 찾을 곳 | 첫 확인자·날짜 | 두 번째 확인자·날짜 |
|---|---|---|---|---|---|
| 본사 주소 | 경기도 성남시 중원구 둔촌대로 555 (상대원동) | 2026-11-21 | [기업개황 · 법인 주소](https://dart.fss.or.kr/dsae001/selectPopup.ax?selectKey=00132071) | ☐ | ☐ |
| 사업장 주소 | 충청북도 진천군 광혜원면 광혜원산단2길 14 | 2026-01-16 | [원본 CSV · (주)선일다이파스 사업장 도로명주소](https://www.data.go.kr/data/15061975/fileData.do) | ☐ | ☐ |
| 설립 | 1983-09-12 | 2026-11-21 | [설립일](https://dart.fss.or.kr/dsae001/selectPopup.ax?selectKey=00132071) | ☐ | ☐ |
