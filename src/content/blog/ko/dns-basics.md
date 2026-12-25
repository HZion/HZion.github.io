---
title: '🌐 [Network] DNS 동작 원리: 이름이 IP 주소로 바뀌는 과정과 사내 DNS'
description: 'DNS가 이름을 IP로 바꾸는 과정, Windows의 이름 확인 순서(hosts 파일, 캐시, DNS 서버), A·CNAME·PTR 레코드, nslookup과 Resolve-DnsName 차이, 사내 DNS 이름 짓기까지 정리해요.'
pubDate: 2026-12-29
category: infra
tags: ['network', 'dns', 'til']
series: 사내 서버망 구축 공부
draft: false
---

DB 서버의 IP를 바꾸고 DNS에도 새 IP를 등록했는데, 어떤 PC는 새 서버로 붙고 어떤 PC는 계속 옛날 서버로 붙어요. 또 `nslookup`으로는 새 IP가 나오는데 프로그램은 옛날 IP로 접속해요. 둘 다 DNS를 조금만 알면 바로 이유가 보이는 문제예요.

[2편](/ko/blog/ip-subnet-cidr/)까지는 IP 주소로만 이야기했어요. 하지만 연결 문자열이나 설정 파일에는 `srv-db-01` 같은 **이름**을 쓰는 경우가 많아요. 이번 글에서는 이름을 IP로 바꿔 주는 **DNS**를 정리해 볼게요.

## 이 글에서 다룰 것

- DNS가 하는 일과 이름의 구조
- 인터넷 DNS가 답을 찾아가는 과정 (재귀 조회)
- Windows가 이름을 IP로 바꾸는 순서: hosts 파일, 캐시, DNS 서버
- 자주 쓰는 레코드: A, CNAME, PTR, SRV
- `nslookup`과 `Resolve-DnsName`의 결정적인 차이
- 사내 DNS 이름을 지을 때 주의할 점

## DNS: 인터넷의 전화번호부

사람은 `srv-db-01`이나 `example.com` 같은 이름을 기억하기 쉽고, 컴퓨터는 `192.168.10.30` 같은 IP 주소로만 통신해요. 그 사이를 이어 주는 게 <strong>DNS(Domain Name System)</strong>예요. 휴대폰 연락처에서 이름을 누르면 번호로 전화가 걸리는 것과 같아요.

이름을 IP로 바꾸면 좋은 점이 하나 더 있어요. **서버 IP가 바뀌어도 이름은 그대로 둘 수 있어요.** 프로그램 수십 개의 설정 파일에 IP를 박아 두면 서버를 옮길 때마다 전부 고쳐야 하지만, 이름을 써 두면 DNS 한 곳만 고치면 돼요.

DNS 이름은 점으로 나뉜 계층 구조예요. **오른쪽으로 갈수록 상위**예요.

> `srv-db-01` . `corp` . `example` . `com` . (루트)

맨 오른쪽 보이지 않는 점이 **루트(Root)**, 그 아래가 `.com` 같은 **최상위 도메인(TLD)**, 그 아래가 회사가 등록한 `example.com`, 그 아래는 회사가 마음대로 나눠 쓰는 하위 이름이에요.

## 인터넷 DNS가 답을 찾는 과정

PC가 직접 전 세계 DNS를 돌아다니지는 않아요. PC는 설정된 **DNS 서버에게 물어보기만** 하고, DNS 서버가 대신 찾아다녀요.

![PC가 DNS 서버에 묻고, DNS 서버가 루트, .com, example.com 담당 서버 순서로 찾아가 A 레코드를 얻는 재귀 조회 과정](/images/dns-basics/dns-hierarchy.svg)

1. PC → DNS 서버: “`www.example.com` IP가 뭐예요?” (보통 [UDP 53번 포트](/ko/blog/tcp-udp-ports/)로 물어요)
2. DNS 서버 → 루트 서버: “`.com`은 누가 담당해요?”
3. DNS 서버 → `.com` 서버: “`example.com`은 누가 담당해요?”
4. DNS 서버 → `example.com` 담당 서버(**권한 있는 서버, Authoritative**): “`www`의 IP는요?” → 답을 받아요.
5. DNS 서버가 답을 PC에게 돌려주고, **답을 캐시에 저장**해 둬요.

이렇게 대신 찾아 주는 걸 <strong>재귀 조회(Recursive Query)</strong>라고 해요. 한 번 찾은 답은 레코드에 적힌 **TTL(유지 시간)** 동안 캐시에 남아서, 같은 질문에는 바로 답해요.

## Windows가 이름을 IP로 바꾸는 순서

프로그램이 `srv-db-01`에 접속하려고 하면, Windows는 정해진 순서로 답을 찾아요. **처음 답이 나온 곳에서 멈춰요.**

![Windows가 이름을 확인할 때 hosts 파일, DNS 캐시, DNS 서버, LLMNR과 NetBIOS 순서로 찾아보고 처음 나온 답을 쓰는 흐름](/images/dns-basics/resolve-order.svg)

1. **hosts 파일** (`C:\Windows\System32\drivers\etc\hosts`): 이름과 IP를 직접 적어 두는 파일이에요. 여기 있으면 DNS에 묻지도 않아요. (Windows는 이 파일 내용을 미리 DNS 캐시에 올려 두고 써요.)
2. **DNS 캐시**: 최근에 받은 답이에요. TTL이 지나기 전까지는 여기서 답해요.
3. **DNS 서버**: `ipconfig /all`의 “DNS 서버”에 적힌 서버에 물어요.
4. **LLMNR / NetBIOS**: 점 없는 짧은 이름이고 DNS에서 답을 못 받았을 때, 같은 망에 브로드캐스트·멀티캐스트로 “이 이름 누구예요?”라고 물어요. [4편](/ko/blog/mac-arp-switch/)에서 본 것처럼 브로드캐스트는 라우터를 넘지 못하니, 같은 망 안의 장비만 이 방법으로 찾을 수 있어요.

> [!WARNING]
> **`nslookup`은 hosts 파일과 DNS 캐시를 보지 않고 DNS 서버에 직접 물어요.** 그래서 “`nslookup`에서는 새 IP가 나오는데 프로그램은 옛날 IP로 간다”는 일이 생겨요. 프로그램은 위 순서대로 hosts 파일이나 캐시에서 먼저 답을 찾기 때문이에요. 프로그램이 실제로 받는 답을 확인하려면 `Resolve-DnsName`을 쓰거나(기본으로 hosts 파일과 캐시를 거쳐요), 그냥 `ping srv-db-01`을 쳐서 첫 줄에 나오는 IP를 보세요. 누군가 테스트하려고 hosts 파일에 적어 두고 잊어버린 줄이 몇 년째 장애 원인으로 남아 있는 경우도 흔해요.

> [!TIP]
> **설비망처럼 DNS 서버가 없는 망에서 연결 문자열에 이름을 쓰면, 접속할 때마다 몇 초씩 느려질 수 있어요.** DNS 서버가 응답하지 않으면 Windows는 시간을 두고 재시도한 다음 LLMNR, NetBIOS까지 차례로 시도하고 나서야 포기하거나 답을 찾아요. 이 시간이 프로그램 시작이나 재접속 시간에 그대로 더해져요. DNS가 없는 망이라면 **IP를 직접 쓰거나, hosts 파일에 고정으로 적어 두는** 게 확실해요. hosts 파일을 쓴다면 어느 PC에 무엇을 적었는지 반드시 문서로 남기세요.

## 자주 쓰는 레코드

DNS 서버에는 이름마다 <strong>레코드(Record)</strong>가 저장돼 있어요. 종류별로 하는 일이 달라요.

| 레코드 | 뜻 | 예시 |
|---|---|---|
| A | 이름 → IPv4 주소 | `srv-db-01` → `192.168.10.30` |
| AAAA | 이름 → IPv6 주소 | |
| CNAME | 이름 → 다른 이름 (별명) | `mes-db` → `srv-db-01` |
| PTR | IP → 이름 (역방향) | `192.168.10.30` → `srv-db-01` |
| SRV | 서비스 위치 (어느 서버, 어느 포트) | Active Directory가 도메인 컨트롤러를 찾을 때 |
| MX | 메일 서버 | |

> [!TIP]
> **프로그램 설정에는 서버의 실제 이름 대신 역할 이름을 CNAME으로 만들어 쓰면 서버 교체가 쉬워져요.** 예를 들어 모든 프로그램이 `mes-db`라는 이름으로 접속하게 하고, DNS에서 `mes-db` → `srv-db-01`로 CNAME을 걸어 두는 거예요. 나중에 새 서버 `srv-db-02`로 옮길 때 CNAME 한 줄만 바꾸면 돼요. 이때 **TTL을 미리 짧게 줄여 두는 게 요령**이에요. TTL이 1시간이면 바꾼 뒤에도 최대 1시간 동안 PC들이 캐시의 옛날 답을 써요. 교체 하루 전에 TTL을 5분 정도로 내려 두고, 교체가 끝나면 다시 늘려요.

## 사내 DNS 이름 짓기

사내 서버들에게 이름을 붙이려면 <strong>사내 DNS 영역(Zone)</strong>을 만들어야 해요. 이때 어떤 도메인 이름을 쓸지가 생각보다 중요해요.

| 방식 | 예 | 평가 |
|---|---|---|
| 회사가 등록한 도메인의 하위 이름 | `corp.example.com` | 권장. 인터넷 이름과 절대 겹치지 않음 |
| `.local` | `example.local` | 피하는 게 좋음 (아래 참고) |
| 아무 이름이나 | `factory.lan`, `mes.corp` | 언젠가 실제 인터넷 도메인과 겹칠 위험 |

> [!WARNING]
> **`.local`은 예전에 사내 도메인으로 많이 썼지만, 지금은 mDNS(멀티캐스트 DNS) 전용으로 예약돼 있어요(RFC 6762).** Apple 기기, 일부 Linux, 프린터, IoT 장비는 `.local`로 끝나는 이름을 DNS 서버가 아니라 같은 망 멀티캐스트로 찾으려고 해서, 사내 DNS에 등록한 `.local` 이름을 못 찾는 일이 생겨요. 새로 만든다면 회사 도메인의 하위 이름(`corp.example.com` 같은 형태)을 쓰는 게 안전해요. Microsoft도 Active Directory 도메인 이름으로 이 방식을 권장해요. 이미 `.local`을 쓰고 있다면 당장 바꿀 필요는 없지만, 그런 장비에서 이름이 안 풀리는 이유를 알고 있으면 돼요.

## 직접 확인해 보기

> [!NOTE]
> 아래 출력은 형식을 보여 주기 위한 **예시**예요. 이름과 주소는 모두 예시 값이에요.

### Resolve-DnsName: 프로그램이 받는 답 보기

```powershell
Resolve-DnsName srv-db-01.corp.example.com
```

```text
Name                           Type   TTL   Section    IPAddress
----                           ----   ---   -------    ---------
srv-db-01.corp.example.com     A      3600  Answer     192.168.10.30
```

`TTL`은 이 답을 캐시에 몇 초 동안 둘지예요. 위 예시라면 1시간이에요.

### nslookup: DNS 서버에 직접 묻기

```powershell
nslookup srv-db-01.corp.example.com
```

```text
서버:    dns01.corp.example.com
Address:  192.168.10.5

이름:    srv-db-01.corp.example.com
Address:  192.168.10.30
```

첫 두 줄은 **어느 DNS 서버가 답했는지**예요. 특정 DNS 서버에 물어보고 싶으면 `nslookup 이름 192.168.10.5`처럼 서버 IP를 뒤에 붙여요.

### 캐시 보기와 지우기

```powershell
ipconfig /displaydns   # 캐시 내용 보기
ipconfig /flushdns     # 캐시 비우기
Clear-DnsClientCache   # PowerShell 방식
```

DNS를 바꿨는데 PC가 옛날 IP로 가면, 그 PC에서 캐시를 비우고 다시 시도해 보세요. 실패한 조회 결과도 잠시 캐시에 남기 때문에, “아까는 이름이 없었는데 지금 등록했다”면 캐시를 비워야 바로 보여요.

### 역방향 조회

```powershell
Resolve-DnsName 192.168.10.30
```

IP로 이름을 찾는 거예요. PTR 레코드가 있어야 답이 나와요. 로그에 IP만 찍혀 있을 때 어느 서버인지 확인하는 데 유용해요.

## 현장에서는

- **이름으로 접속이 안 되면 IP로도 해 보세요.** IP로는 되고 이름으로만 안 되면 문제는 네트워크가 아니라 DNS예요.
- **`ping 이름`의 첫 줄 IP를 확인하세요.** 프로그램이 실제로 어디로 가는지 가장 빨리 보여 줘요. 예상과 다르면 hosts 파일과 캐시부터 의심해요.
- **서버를 교체할 때는 TTL을 미리 줄이세요.** 그리고 교체 직후 `ipconfig /flushdns`를 안내할 대상 PC 목록을 준비해 두면 마음이 편해요.

## 정리

- **DNS는 이름을 IP로 바꿔 주는 전화번호부**예요. 이름을 쓰면 서버 IP가 바뀌어도 설정을 안 고쳐도 돼요.
- PC는 DNS 서버에 묻기만 하고, DNS 서버가 루트부터 차례로 찾아 답하고 **TTL 동안 캐시**해요.
- Windows는 **hosts 파일 → 캐시 → DNS 서버 → LLMNR/NetBIOS** 순서로 찾아요.
- **`nslookup`은 hosts와 캐시를 건너뛰어요.** 프로그램이 받는 답은 `Resolve-DnsName`이나 `ping`으로 확인해요.
- 사내 DNS 이름은 `.local` 대신 **회사 도메인의 하위 이름**이 안전해요.

| 하고 싶은 것 | 명령 |
|---|---|
| 프로그램이 받는 답 | `Resolve-DnsName <이름>`, `ping <이름>` |
| DNS 서버에 직접 | `nslookup <이름> [DNS 서버]` |
| 캐시 보기 / 비우기 | `ipconfig /displaydns`, `ipconfig /flushdns` |
| IP로 이름 찾기 | `Resolve-DnsName <IP>` |
| hosts 파일 위치 | `C:\Windows\System32\drivers\etc\hosts` |

## 참고 자료

- [RFC 1034 - Domain Names: Concepts and Facilities](https://www.rfc-editor.org/rfc/rfc1034)
- [RFC 1035 - Domain Names: Implementation and Specification](https://www.rfc-editor.org/rfc/rfc1035)
- [RFC 6762 - Multicast DNS](https://www.rfc-editor.org/rfc/rfc6762)
- [Microsoft Learn - Resolve-DnsName](https://learn.microsoft.com/en-us/powershell/module/dnsclient/resolve-dnsname)
- [Microsoft Learn - nslookup](https://learn.microsoft.com/en-us/windows-server/administration/windows-commands/nslookup)
- [Microsoft Learn - Selecting the forest root domain](https://learn.microsoft.com/en-us/windows-server/identity/ad-ds/plan/selecting-the-forest-root-domain)
