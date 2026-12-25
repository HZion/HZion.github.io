---
title: '🌐 [Network] TCP와 UDP 차이, 포트 번호와 연결 상태(netstat) 이해하기'
description: 'TCP와 UDP의 차이, 3-way 핸드셰이크, 포트 번호 범위, netstat으로 보는 연결 상태(LISTENING, ESTABLISHED, CLOSE_WAIT)와 장비 통신에서 자주 겪는 문제를 정리해요.'
pubDate: 2026-12-28
category: infra
tags: ['network', 'tcp', 'udp', 'port', 'til']
series: 사내 서버망 구축 공부
draft: false
---

장비와 TCP로 통신하는 프로그램을 만들면 이런 일을 겪어요. 장비 쪽 케이블을 뽑았는데 프로그램은 몇 분째 “연결됨”으로 떠 있어요. 어떤 날은 연결이 바로 거부되고, 어떤 날은 20초 넘게 기다리다 실패해요. 둘 다 “연결 실패”인데 왜 다르게 실패할까요?

이번 글은 [1편](/ko/blog/osi-tcpip-layers/)에서 L4(전송 계층)라고 불렀던 부분, **TCP와 UDP, 그리고 포트**를 다뤄요. C#의 `TcpClient`, `Socket`이 실제로 무엇을 하는지 알면 이런 증상이 훨씬 잘 보여요.

## 이 글에서 다룰 것

- 포트 번호가 하는 일과 범위
- TCP와 UDP의 차이
- TCP 연결이 맺어지는 과정: 3-way 핸드셰이크
- 연결 상태: LISTENING, ESTABLISHED, TIME_WAIT, CLOSE_WAIT
- “거부”와 “시간 초과”가 다른 이유
- `netstat`, `Get-NetTCPConnection`으로 확인하기

## 포트 번호: 컴퓨터 안의 어느 프로그램인지

IP 주소가 건물 주소라면 **포트 번호(Port Number)는 그 건물의 호실**이에요. 서버 한 대에서 DB, 웹 서버, 원격 데스크톱이 동시에 돌아가도, 들어온 데이터가 어느 프로그램 몫인지 포트 번호로 구분해요.

포트는 0부터 65535까지 있고, IANA라는 기관이 범위를 셋으로 나눠 두었어요.

| 범위 | 이름 | 쓰임 |
|---|---|---|
| 0 ~ 1023 | 잘 알려진 포트 (Well-known) | HTTP 80, HTTPS 443, DNS 53, SMB 445 |
| 1024 ~ 49151 | 등록된 포트 (Registered) | MSSQL 1433, RDP 3389, 장비 통신 프로그램들 |
| 49152 ~ 65535 | 동적 포트 (Dynamic, Ephemeral) | 클라이언트가 접속할 때 OS가 임시로 고르는 번호 |

서버는 정해진 포트에서 기다리고, **클라이언트는 접속할 때마다 OS가 동적 포트 중 하나를 골라 출발 포트로 써요.** Windows는 기본으로 49152~65535를 써요. 그래서 하나의 연결은 다섯 가지 값으로 구분돼요.

> 프로토콜(TCP) + 내 IP + 내 포트 + 상대 IP + 상대 포트

같은 서버의 1433번 포트에 여러 PC가 동시에 붙을 수 있는 건, 이 다섯 값 중 출발지 쪽이 서로 다르기 때문이에요.

자주 보는 포트를 정리하면 이래요.

| 포트 | 프로토콜 | 서비스 |
|---|---|---|
| 53 | UDP / TCP | DNS |
| 67, 68 | UDP | DHCP (서버 67, 클라이언트 68) |
| 123 | UDP | NTP (시간 동기화) |
| 161 | UDP | SNMP (장비 모니터링) |
| 445 | TCP | Windows 파일 공유 (SMB) |
| 502 | TCP | Modbus TCP |
| 1433 | TCP | MSSQL 기본 인스턴스 |
| 3389 | TCP | 원격 데스크톱 (RDP) |

## TCP와 UDP: 등기 우편과 전단지

전송 계층의 대표 프로토콜은 두 개예요.

- <strong>TCP(Transmission Control Protocol)</strong>는 **등기 우편**이에요. 보내기 전에 상대와 연결을 맺고, 받았다는 확인(ACK)을 받고, 빠진 게 있으면 다시 보내고, 순서가 뒤바뀌면 바로잡아요.
- <strong>UDP(User Datagram Protocol)</strong>는 **전단지**예요. 연결 없이 그냥 던져요. 도착했는지, 순서가 맞는지 신경 쓰지 않아요. 대신 빠르고 가벼워요.

| 항목 | TCP | UDP |
|---|---|---|
| 연결 | 먼저 연결을 맺음 | 연결 없음 |
| 도착 보장 | 확인 응답, 재전송 | 없음 |
| 순서 보장 | 있음 | 없음 |
| 데이터 단위 | 바이트 흐름 (경계 없음) | 데이터그램 (한 번 보낸 게 한 덩어리) |
| 브로드캐스트 | 불가 | 가능 |
| 쓰는 곳 | DB, 파일 전송, HSMS, Modbus TCP | DNS, DHCP, NTP, SNMP, 장비 검색 |

장비 통신에서 명령과 데이터를 주고받는 쪽은 대부분 TCP를 써요. 하나라도 빠지면 안 되니까요. 반대로 “망에 있는 장비 다 대답해 봐”처럼 상대 주소를 모르는 상황에서는 브로드캐스트가 되는 UDP를 써요.

> [!NOTE]
> **UDP의 “한 번 보낸 게 한 덩어리”는 TCP와 정반대의 성질이에요.** [1편](/ko/blog/osi-tcpip-layers/)에서 TCP는 메시지 경계가 없는 바이트 흐름이라 `Read`가 메시지를 반만 줄 수도 있다고 했어요. UDP는 `UdpClient.Receive` 한 번에 상대가 `Send` 한 번 한 데이터가 통째로 와요. 대신 중간에 잃어버리면 그 덩어리 전체가 그냥 사라지고, 아무도 알려 주지 않아요. 그래서 UDP로 중요한 데이터를 보낼 때는 번호를 붙이고 응답을 받는 식의 확인 절차를 응용 프로그램이 직접 만들어야 해요.

## 3-way 핸드셰이크: TCP 연결이 맺어지는 과정

TCP는 데이터를 보내기 전에 세 번 주고받으며 연결을 맺어요.

![클라이언트가 SYN을 보내고 서버가 SYN+ACK로 답한 뒤 클라이언트가 ACK를 보내 연결이 ESTABLISHED 상태가 되는 3-way 핸드셰이크](/images/tcp-udp-ports/handshake.svg)

1. **SYN**: 클라이언트 → 서버. “연결하고 싶어요.”
2. **SYN + ACK**: 서버 → 클라이언트. “좋아요, 저도 연결할게요.”
3. **ACK**: 클라이언트 → 서버. “확인했어요.”

C#에서 `tcpClient.Connect("192.168.10.30", 1433)` 한 줄이 끝났다는 건, 이 세 번의 교환이 성공했다는 뜻이에요. 끝낼 때는 양쪽이 각각 **FIN**을 보내고 ACK를 받는 과정을 거쳐요.

## 연결 상태 읽기

연결은 시점마다 상태 이름을 가져요. `netstat`에 나오는 이름들이에요.

| 상태 | 뜻 | 보통 어디서 |
|---|---|---|
| LISTENING | 접속을 기다리는 중 | 서버 프로그램이 포트를 열어 둔 상태 |
| SYN_SENT | SYN을 보내고 답을 기다리는 중 | 클라이언트가 접속 시도 중 |
| ESTABLISHED | 연결됨, 데이터 주고받는 중 | 양쪽 |
| CLOSE_WAIT | 상대가 끊었는데, 나는 아직 안 닫음 | 상대가 먼저 끊은 쪽의 반대편 |
| TIME_WAIT | 내가 먼저 끊고 잠시 대기 중 | 먼저 끊은 쪽 |

> [!WARNING]
> **CLOSE_WAIT가 계속 쌓이면 거의 항상 내 프로그램의 버그예요.** CLOSE_WAIT는 “상대는 이미 연결을 끊었는데, 내 쪽 코드가 아직 `Close()`(또는 `Dispose()`)를 부르지 않았다”는 상태예요. OS는 응용 프로그램이 닫아 주기 전까지 이 연결을 계속 들고 있어요. 장비 재접속 코드에서 예외가 나면 소켓을 닫지 않고 새로 만드는 경우가 흔한데, 그러면 CLOSE_WAIT가 수백 개씩 쌓이다 결국 자원이 바닥나요. `using`이나 `finally`에서 반드시 닫으세요. 반면 **TIME_WAIT는 정상**이에요. 먼저 끊은 쪽이 늦게 도착할 수 있는 패킷을 정리하려고 잠시(Windows 기본 약 2분) 기다리는 상태라 시간이 지나면 저절로 사라져요.

## “거부”와 “시간 초과”는 다른 신호예요

접속이 실패할 때 실패하는 모양이 두 가지예요. 이 둘을 구분하면 원인이 절반으로 줄어요.

![포트가 닫혀 있으면 서버가 즉시 RST로 거부해 10061 오류가 바로 나고, 방화벽이 패킷을 버리면 응답이 없어 약 21초 뒤 10060 시간 초과가 나는 차이](/images/tcp-udp-ports/refused-vs-timeout.svg)

- **바로 거부됨** (`SocketException` 10061, “대상 컴퓨터에서 연결을 거부했으므로 연결하지 못했습니다”): 서버 PC까지는 도착했어요. 그런데 그 포트에서 기다리는 프로그램이 없어서 서버 OS가 **RST**로 “여기 아무도 없어요”라고 답한 거예요. **네트워크는 정상이고, 서버 프로그램이 꺼져 있거나 포트 번호가 틀린** 경우예요.
- **한참 기다리다 실패** (`SocketException` 10060, 시간 초과): SYN을 보냈는데 아무 답도 없어서 몇 번 다시 보내다 포기한 거예요. Windows는 기본으로 약 21초 동안 재시도해요. **중간에서 누가 패킷을 버리고 있거나**(방화벽), 상대가 꺼져 있거나, [경로가 없는](/ko/blog/gateway-routing/) 경우예요.

> [!TIP]
> **Windows 방화벽은 막을 때 RST를 보내지 않고 조용히 버려요.** 그래서 서버 프로그램은 잘 떠 있는데 방화벽 인바운드 규칙이 없으면, 클라이언트 쪽에서는 “거부”가 아니라 “시간 초과”로 보여요. 반대로 “거부”가 바로 뜨면 방화벽은 통과했다는 뜻이니 방화벽 규칙을 뒤질 필요가 없어요. 다만 일부 방화벽 장비는 막을 때 일부러 RST를 돌려보내도록 설정하기도 하니, 중간에 방화벽 장비가 있다면 그 설정도 확인해 보세요.

## 끊긴 연결을 TCP는 바로 모를 수 있어요

처음 질문으로 돌아가 볼게요. 장비 케이블을 뽑았는데 프로그램이 계속 “연결됨”인 이유예요.

> [!WARNING]
> **TCP는 아무것도 보내지 않는 동안에는 상대가 사라져도 알 방법이 없어요.** 케이블이 뽑히거나 장비 전원이 갑자기 나가면 FIN도 RST도 오지 않아요. 내 쪽은 데이터를 보내 봐야 재전송이 계속 실패하면서 한참 뒤에야 끊김을 알고, **받기만 기다리는 쪽은 영원히 ESTABLISHED로 남을 수도 있어요.** 그래서 장비 통신 프로그램은 일정 간격으로 “살아 있니?”를 주고받는 <strong>하트비트(Heartbeat)</strong>를 직접 넣어요. SECS 통신의 HSMS가 Linktest 메시지를 주기적으로 보내는 것도 같은 이유예요. TCP Keep-Alive 옵션도 있지만 Windows 기본값은 2시간 동안 조용해야 첫 확인을 보내서, 설비 감시용으로는 너무 느려요. 간격을 직접 짧게 설정하거나 응용 계층 하트비트를 쓰세요.

## 직접 확인해 보기

> [!NOTE]
> 아래 출력은 형식을 보여 주기 위한 **예시**예요. 주소와 PID는 모두 예시 값이에요.

### netstat으로 연결 보기

```powershell
netstat -ano | findstr :1433
```

```text
  TCP    0.0.0.0:1433           0.0.0.0:0              LISTENING       4212
  TCP    192.168.10.30:1433     192.168.10.20:50123    ESTABLISHED     4212
  TCP    192.168.10.30:1433     192.168.10.21:50877    ESTABLISHED     4212
```

| 열 | 뜻 |
|---|---|
| 로컬 주소 | 내 IP:포트. `0.0.0.0`은 “내 모든 IP에서”라는 뜻 |
| 외부 주소 | 상대 IP:포트 |
| 상태 | 위 표의 상태 |
| PID | 이 연결을 가진 프로그램의 프로세스 번호 (작업 관리자 세부 정보 탭과 대조) |

첫 줄은 1433번에서 기다리는 중이고, 아래 두 줄은 PC 두 대가 각자 다른 출발 포트로 붙어 있는 모습이에요.

### PowerShell로 더 편하게

```powershell
# 1433 포트 연결만
Get-NetTCPConnection -LocalPort 1433

# CLOSE_WAIT가 몇 개인지
(Get-NetTCPConnection -State CloseWait).Count

# 포트를 쓰는 프로그램 이름까지
Get-NetTCPConnection -LocalPort 1433 -State Listen |
    ForEach-Object { Get-Process -Id $_.OwningProcess }
```

### 포트가 열렸는지 확인 (TCP만)

```powershell
Test-NetConnection 192.168.10.30 -Port 1433
```

[1편](/ko/blog/osi-tcpip-layers/)에서 본 명령이에요. `Test-NetConnection`은 TCP 접속만 시험해요. **UDP는 연결이 없어서 “열렸는지”를 이런 식으로 확인할 수 없어요.** UDP는 실제 요청을 보내 보고 응답이 오는지로 판단해요. DNS라면 `Resolve-DnsName`, NTP라면 `w32tm /stripchart`처럼요.

## 현장에서는

- **접속 실패 메시지를 그대로 적어 두세요.** 10061(거부)인지 10060(시간 초과)인지만 알아도 “서버 프로그램 쪽”인지 “네트워크·방화벽 쪽”인지 갈라져요.
- **서버에서 `netstat -ano`로 LISTENING부터 확인하세요.** 서버 프로그램이 기대한 포트로 떠 있지 않으면 네트워크를 볼 필요가 없어요. `127.0.0.1:포트`로만 떠 있으면 같은 PC에서만 접속되고 다른 PC에서는 거부돼요.
- **장비 통신 프로그램이 오래 돌수록 느려지면 CLOSE_WAIT 개수를 세어 보세요.** 소켓 누수의 가장 흔한 흔적이에요.

> [!TIP]
> **장비와 짧은 명령을 자주 주고받는다면 `TcpClient.NoDelay = true`를 고려해 보세요.** TCP는 기본으로 작은 패킷을 바로 보내지 않고 조금 모았다 보내는 Nagle 알고리즘을 써요. 대용량 전송에는 효율적이지만, “명령 보내고 응답 기다리기”를 반복하는 장비 통신에서는 이게 상대의 지연 확인(Delayed ACK)과 겹쳐 한 번에 수십~수백 ms씩 지연이 생기기도 해요. 응답 시간이 이상하게 일정한 간격으로 늦다면 이 조합을 의심해 볼 만해요.

## 정리

- **포트는 컴퓨터 안의 어느 프로그램인지** 가리켜요. 서버는 고정 포트, 클라이언트는 OS가 고른 동적 포트를 써요.
- **TCP는 연결·확인·재전송·순서를 보장하는 등기 우편, UDP는 연결 없는 전단지**예요.
- TCP 연결은 SYN → SYN+ACK → ACK로 맺어요.
- **CLOSE_WAIT가 쌓이면 내 코드가 소켓을 안 닫은 것**, TIME_WAIT는 정상이에요.
- **10061 거부는 서버 프로그램 쪽, 10060 시간 초과는 네트워크·방화벽 쪽**을 먼저 봐요.
- TCP는 조용한 동안 끊김을 모를 수 있어요. 장비 통신에는 하트비트가 필요해요.

| 확인하고 싶은 것 | 명령 |
|---|---|
| 포트 연결과 상태 | `netstat -ano`, `Get-NetTCPConnection` |
| 서버가 포트를 열었나 | `Get-NetTCPConnection -State Listen` |
| 원격 포트까지 TCP가 되나 | `Test-NetConnection <IP> -Port <포트>` |
| 포트를 쓰는 프로그램 | `OwningProcess` → `Get-Process` |

## 참고 자료

- [RFC 9293 - Transmission Control Protocol (TCP)](https://www.rfc-editor.org/rfc/rfc9293)
- [RFC 768 - User Datagram Protocol](https://www.rfc-editor.org/rfc/rfc768)
- [IANA - Service Name and Transport Protocol Port Number Registry](https://www.iana.org/assignments/service-names-port-numbers/service-names-port-numbers.xhtml)
- [Microsoft Learn - netstat](https://learn.microsoft.com/en-us/windows-server/administration/windows-commands/netstat)
- [Microsoft Learn - Get-NetTCPConnection](https://learn.microsoft.com/en-us/powershell/module/nettcpip/get-nettcpconnection)
- [Microsoft Learn - Windows Sockets Error Codes](https://learn.microsoft.com/en-us/windows/win32/winsock/windows-sockets-error-codes-2)
