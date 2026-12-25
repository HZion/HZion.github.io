---
title: '🌐 [Network] DHCP 동작 원리: IP 자동 할당(DORA)과 임대, 예약, 고정 IP 선택 기준'
description: 'DHCP가 IP를 나눠 주는 DORA 과정, 임대 기간과 갱신(T1, T2), 예약과 고정 IP 중 무엇을 쓸지, DHCP 릴레이, 엉뚱한 DHCP 서버 문제까지 실무 기준으로 정리해요.'
pubDate: 2026-12-30
category: infra
tags: ['network', 'dhcp', 'til']
series: 사내 서버망 구축 공부
draft: false
---

금요일 저녁에 DHCP 서버가 멈췄는데, 주말 동안 아무 문제가 없었어요. 그런데 월요일 오전부터 PC들이 하나둘씩 인터넷이 안 된다고 연락이 와요. 서버가 멈춘 건 사흘 전인데 왜 이제야 문제가 터질까요?

[2편](/ko/blog/ip-subnet-cidr/)에서 IP, 마스크, 게이트웨이를 손으로 넣는 법을 봤어요. 사무실 PC 수십 대에 이걸 일일이 넣을 수는 없겠죠. 이 일을 대신해 주는 게 **DHCP**예요. 이번 글에서는 DHCP가 IP를 나눠 주는 과정과, 공장에서 DHCP를 쓸지 고정 IP를 쓸지 정하는 기준을 정리해 볼게요.

## 이 글에서 다룰 것

- DHCP가 하는 일과 나눠 주는 정보
- IP를 받는 네 단계: DORA
- 임대 기간과 갱신 (T1, T2)
- 예약과 고정 IP, 무엇을 언제 쓸까
- 라우터를 넘어 DHCP를 쓰는 법: DHCP 릴레이
- 누군가 꽂은 공유기가 망을 망가뜨리는 이유
- `ipconfig /release`, `/renew`로 확인하기

## DHCP: IP를 빌려주는 서버

<strong>DHCP(Dynamic Host Configuration Protocol)</strong>는 장비가 망에 들어오면 IP 주소와 네트워크 설정을 자동으로 나눠 주는 프로토콜이에요. 도서관에 비유하면 이해가 쉬워요. DHCP 서버는 IP 주소라는 책을 **빌려주고(임대)**, 기간이 끝나기 전에 연장하지 않으면 돌려받아서 다른 사람에게 빌려줘요.

DHCP는 IP 주소만 주는 게 아니에요. 한 번에 이런 정보를 같이 줘요.

| 정보 | DHCP 옵션 번호 | 예시 |
|---|---|---|
| IP 주소 | (기본) | `192.168.10.50` |
| 서브넷 마스크 | 1 | `255.255.255.0` |
| 기본 게이트웨이 (라우터) | 3 | `192.168.10.1` |
| DNS 서버 | 6 | `192.168.10.5` |
| DNS 도메인 이름 | 15 | `corp.example.com` |
| 임대 기간 | 51 | 8일 |

DHCP 서버에는 나눠 줄 IP 범위를 정해 둬요. 이걸 **범위(Scope)** 또는 <strong>풀(Pool)</strong>이라고 해요. 예를 들어 `192.168.10.0/24` 중 `.100 ~ .200`만 나눠 주고, 나머지는 서버와 네트워크 장비용 고정 IP로 남겨 두는 식이에요.

## IP를 받는 네 단계: DORA

IP가 없는 새 PC가 망에 연결되면 네 번 주고받아요. 앞 글자를 따서 **DORA**라고 불러요.

![IP가 없는 PC가 Discover를 브로드캐스트하고, DHCP 서버가 Offer로 IP를 제안하고, PC가 Request로 수락하고, 서버가 Ack로 확정하는 DORA 과정](/images/dhcp-basics/dora.svg)

1. **Discover** (PC → 모두, 브로드캐스트): “DHCP 서버 있어요? IP 하나 주세요.” PC는 아직 IP가 없어서 출발지를 `0.0.0.0`으로, 목적지를 브로드캐스트로 보내요.
2. **Offer** (서버 → PC): “`192.168.10.50` 어때요? 마스크, 게이트웨이, DNS는 이거예요.”
3. **Request** (PC → 모두, 브로드캐스트): “`192.168.10.50` 쓸게요.” 브로드캐스트로 보내는 이유는, 서버가 여러 대라 여러 Offer를 받았을 때 **어느 서버의 제안을 골랐는지 다른 서버들에게도 알리기 위해서**예요.
4. **Ack** (서버 → PC): “확정이에요. 8일 동안 쓰세요.”

DHCP는 UDP를 써요. 서버는 67번, 클라이언트는 68번 포트예요. [5편](/ko/blog/tcp-udp-ports/)에서 본 것처럼, IP도 없는 상태에서 연결을 맺을 수는 없으니 연결 없는 UDP 브로드캐스트로 시작하는 거예요.

> [!TIP]
> **Windows는 Ack를 받은 뒤 IP를 쓰기 전에 ARP로 “이 IP 쓰는 장비 있어요?”를 한 번 더 확인해요.** 누군가 그 IP를 고정으로 쓰고 있으면 Windows는 받은 IP를 거절(Decline)하고 다시 요청해요. DHCP 범위 안의 IP를 장비에 고정으로 넣어 두면 이런 충돌이 계속 생겨요. 그래서 **DHCP 범위와 고정 IP 구간은 반드시 겹치지 않게 나눠야 해요.** DHCP 서버에서 범위를 넓혔다가 기존 고정 IP 장비와 겹치는 사고가 흔해요.

## 임대와 갱신: 기간이 끝나기 전에 연장해요

DHCP로 받은 IP에는 <strong>임대 기간(Lease Time)</strong>이 있어요. Windows DHCP 서버의 기본값은 8일이에요. PC는 기간이 다 끝날 때까지 기다리지 않고 중간에 연장해요.

![임대 기간의 50% 시점(T1)에 원래 서버에 갱신을 요청하고, 87.5% 시점(T2)에는 아무 서버에나 브로드캐스트로 요청하며, 100%가 되면 IP를 잃는 임대 타임라인](/images/dhcp-basics/lease-timeline.svg)

| 시점 | 이름 | PC가 하는 일 |
|---|---|---|
| 50% | T1 (갱신) | IP를 준 서버에게 직접(유니캐스트) “연장해 주세요” |
| 87.5% | T2 (재바인딩) | 원래 서버가 답이 없으면 아무 DHCP 서버에게나 브로드캐스트로 요청 |
| 100% | 만료 | 그래도 답이 없으면 IP를 내려놓아요 |

PC를 재부팅하거나 케이블을 다시 꽂을 때도 갱신을 시도해요.

> [!WARNING]
> **DHCP 서버가 멈춰도 당장은 아무 일도 없어 보이는 이유가 임대 기간이에요.** 이미 IP를 받은 PC들은 임대가 끝날 때까지 그 IP를 계속 써요. 그러다 임대가 만료된 PC부터, 그리고 주말 동안 꺼져 있다가 월요일에 켠 PC부터 IP를 못 받아요. 그래서 **장애가 서버가 멈춘 시점이 아니라 며칠 뒤에, 그것도 PC마다 시간차를 두고 터져요.** 이런 식으로 원인과 증상의 시간이 벌어지면 원인을 찾기가 어려워요. DHCP 서버는 꼭 모니터링 대상에 넣고, 중요한 망이라면 DHCP 서버를 두 대로 나눠 운영(장애 조치, Failover)하는 걸 고려하세요. 임대 기간이 짧을수록 서버 장애가 빨리 드러나고, 길수록 서버 장애를 오래 버텨요. 어느 쪽이 나은지는 망의 성격에 따라 정해요.

## 예약과 고정 IP: 무엇을 언제 쓸까

서버나 장비처럼 **IP가 바뀌면 안 되는 대상**은 두 가지 방법이 있어요.

| 방식 | 설정 위치 | 장점 | 단점 |
|---|---|---|---|
| **고정 IP** (Static) | 장비 자체 | DHCP 서버가 없어도 동작. 설비망에 적합 | 장비마다 직접 설정. IP 관리가 흩어짐 |
| **DHCP 예약** (Reservation) | DHCP 서버 | 한 곳에서 관리. 게이트웨이·DNS 변경도 일괄 반영 | DHCP 서버에 의존. MAC이 바뀌면 예약이 빗나감 |

정리하면 이렇게 나누는 게 보통이에요.

- **고정 IP**: DHCP 서버, DNS 서버, 라우터·스위치, 그리고 **설비망의 PLC·장비** (DHCP 서버 장애가 생산에 영향을 주면 안 되니까요)
- **DHCP 예약**: 프린터, 사무실 공용 PC처럼 IP는 고정이어야 하지만 생산과 직접 관련 없는 것
- **일반 DHCP**: 사무용 PC, 노트북

> [!NOTE]
> **DHCP 예약은 MAC 주소로 장비를 알아봐요. 그래서 MAC이 바뀌면 예약이 소리 없이 빗나가요.** 랜카드를 교체했거나, 노트북을 유선에서 무선으로 바꿨거나(랜카드가 다르니 MAC도 다름), 가상 머신을 새로 만들면서 MAC이 새로 생성된 경우예요. 이때 장비는 예약된 IP가 아니라 범위 안의 아무 IP나 받아요. “어제까지 되던 프린터가 갑자기 안 된다”면 프린터의 현재 MAC과 예약에 등록된 MAC이 같은지부터 보세요. 요즘 Windows와 스마트폰은 무선망에서 **임의 MAC 주소** 기능을 쓰기도 해서, 무선 장비는 예약이 아예 안 맞을 수 있어요.

## DHCP 릴레이: 라우터 너머의 DHCP 서버

Discover는 브로드캐스트라고 했어요. [4편](/ko/blog/mac-arp-switch/)에서 본 것처럼 **라우터는 브로드캐스트를 넘기지 않아요.** 그러면 DHCP 서버는 망마다 하나씩 있어야 할까요?

그렇지 않아요. 라우터나 L3 스위치에 **DHCP 릴레이(DHCP Relay)** 기능을 켜면, 라우터가 그 망의 Discover를 받아서 다른 망에 있는 DHCP 서버에게 유니캐스트로 전달해 줘요. 이때 라우터는 “이 요청은 `192.168.20.0/24` 망에서 왔어요”라는 정보를 붙여 보내고, DHCP 서버는 그 정보를 보고 맞는 범위에서 IP를 골라 줘요. 장비 회사마다 이름이 달라서 Cisco에서는 `ip helper-address`라고 불러요.

그래서 망을 여러 개로 나눈 사내망에서도 DHCP 서버는 한두 대로 운영할 수 있어요.

## 엉뚱한 DHCP 서버: 누군가 꽂은 공유기

> [!DANGER]
> **누군가 집에서 쓰던 공유기를 사무실이나 설비망 랜 포트에 꽂으면 망 전체가 흔들릴 수 있어요.** 가정용 공유기는 기본으로 DHCP 서버가 켜져 있어요. 이 공유기가 진짜 DHCP 서버보다 먼저 Offer를 보내면, PC들이 `192.168.0.x` 같은 엉뚱한 IP와 게이트웨이를 받아요. 그러면 그 PC들은 사내 서버에도 인터넷에도 못 나가요. 증상은 “일부 PC만, 랜덤하게” 나타나서 찾기도 어려워요. `ipconfig /all`의 **DHCP 서버** 항목이 우리가 아는 서버 IP가 아니면 바로 의심하세요. 관리형 스위치에는 정해진 포트에서 오는 DHCP 응답만 허용하는 **DHCP 스누핑(DHCP Snooping)** 기능이 있어서, 이런 사고를 막을 수 있어요.

## 직접 확인해 보기

> [!NOTE]
> 아래 출력은 형식을 보여 주기 위한 **예시**예요. 주소와 날짜는 모두 예시 값이에요.

### 내가 받은 DHCP 정보 보기

```powershell
ipconfig /all
```

```text
이더넷 어댑터 이더넷:

   DHCP 사용 . . . . . . . . . : 예
   IPv4 주소 . . . . . . . . . : 192.168.10.150(기본 설정)
   서브넷 마스크 . . . . . . . : 255.255.255.0
   임대 시작 날짜. . . . . . . : 2026년 12월 21일 월요일 오전 8:58:12
   임대 만료 날짜. . . . . . . : 2026년 12월 29일 화요일 오전 8:58:12
   기본 게이트웨이 . . . . . . : 192.168.10.1
   DHCP 서버 . . . . . . . . . : 192.168.10.5
   DNS 서버. . . . . . . . . . : 192.168.10.5
```

| 줄 | 확인할 것 |
|---|---|
| DHCP 사용 | “예”면 DHCP, “아니요”면 고정 IP |
| 임대 시작 / 만료 | 임대 기간 (위 예시는 8일) |
| DHCP 서버 | **IP를 준 서버. 우리가 아는 서버가 맞는지** |

### IP 다시 받기

```powershell
ipconfig /release   # 받은 IP를 반납
ipconfig /renew     # 새로 요청 (DORA 다시 진행)
```

> [!WARNING]
> **원격 데스크톱으로 접속한 PC에서 `ipconfig /release`를 치면 그 순간 연결이 끊기고 다시 들어갈 수 없어요.** IP를 반납하는 순간 그 PC는 망에서 사라지니까요. 원격에서는 `/release` 없이 `/renew`만 하거나, 두 명령을 한 줄로 이어서 실행하세요. 명령 프롬프트(cmd)에서는 `ipconfig /release && ipconfig /renew`, Windows PowerShell에서는 `ipconfig /release; ipconfig /renew`예요. 그래도 위험하니 가능하면 현장에서 하는 게 안전해요.

### 169.254가 나왔다면

`/renew` 뒤에 IP가 `169.254.x.x`로 나오면 DHCP 서버에게서 답을 못 받은 거예요. [2편](/ko/blog/ip-subnet-cidr/)에서 본 링크 로컬 주소예요. 케이블, 스위치 포트, DHCP 서버 상태, (다른 망이라면) DHCP 릴레이 설정 순서로 확인해요.

## 현장에서는

- **설비망 장비는 고정 IP가 기본이에요.** DHCP 서버 장애가 며칠 뒤 생산 장애로 번지는 걸 막으려면, 생산에 영향을 주는 장비는 DHCP에 의존하지 않는 게 안전해요.
- **DHCP 범위와 고정 IP 구간을 문서로 나눠 두세요.** 예: `.1~.19` 네트워크 장비, `.20~.99` 서버·고정 장비, `.100~.200` DHCP, `.201~.254` 예비. 이런 규칙을 IP 대장에 적어 두면 충돌이 확 줄어요.
- **“일부 PC만 랜덤하게 안 된다”면 `ipconfig /all`의 DHCP 서버부터 보세요.** 모르는 IP라면 엉뚱한 DHCP 서버가 있는 거예요.

## 정리

- **DHCP는 IP, 마스크, 게이트웨이, DNS를 한 번에 빌려주는 서버**예요.
- IP를 받는 과정은 <strong>Discover → Offer → Request → Ack (DORA)</strong>예요. 처음엔 IP가 없으니 브로드캐스트로 시작해요.
- 임대 기간의 **50%(T1)에 갱신, 87.5%(T2)에 재바인딩**을 시도해요. 그래서 DHCP 서버 장애는 며칠 뒤에 드러나요.
- 바뀌면 안 되는 대상은 <strong>고정 IP(설비망 장비)나 DHCP 예약(프린터 등)</strong>으로 관리해요. 범위와 고정 구간은 겹치면 안 돼요.
- 라우터 너머 DHCP 서버는 **DHCP 릴레이**로, 엉뚱한 DHCP 서버는 **DHCP 스누핑**으로 대응해요.

| 하고 싶은 것 | 명령 |
|---|---|
| 받은 IP와 DHCP 서버 확인 | `ipconfig /all` |
| IP 반납 / 다시 받기 | `ipconfig /release`, `ipconfig /renew` |
| PowerShell로 DHCP 여부 확인 | `Get-NetIPInterface -AddressFamily IPv4 \| Select InterfaceAlias, Dhcp` |

## 참고 자료

- [RFC 2131 - Dynamic Host Configuration Protocol](https://www.rfc-editor.org/rfc/rfc2131)
- [RFC 2132 - DHCP Options and BOOTP Vendor Extensions](https://www.rfc-editor.org/rfc/rfc2132)
- [RFC 3046 - DHCP Relay Agent Information Option](https://www.rfc-editor.org/rfc/rfc3046)
- [Microsoft Learn - Dynamic Host Configuration Protocol (DHCP) overview](https://learn.microsoft.com/en-us/windows-server/networking/technologies/dhcp/dhcp-top)
- [Microsoft Learn - ipconfig](https://learn.microsoft.com/en-us/windows-server/administration/windows-commands/ipconfig)
