---
title: '🌐 [Network] TCP vs UDP, Port Numbers, and Connection States (netstat)'
description: 'TCP vs UDP, the 3-way handshake, port ranges, connection states in netstat (LISTENING, ESTABLISHED, CLOSE_WAIT), and the problems you hit most often in equipment communication.'
pubDate: 2026-12-28
category: infra
tags: ['network', 'tcp', 'udp', 'port', 'til']
series: 사내 서버망 구축 공부
draft: false
---

Write a program that talks to equipment over TCP, and sooner or later this happens: you unplug the equipment's cable, and your program keeps showing "Connected" for minutes. Some days a connection is refused instantly; other days it waits over 20 seconds before failing. Both are "connection failed," so why do they fail differently?

This post covers what [part 1](/en/blog/osi-tcpip-layers/) called L4, the transport layer: **TCP, UDP, and ports.** Once you know what C#'s `TcpClient` and `Socket` are really doing, symptoms like these become much easier to read.

## What this post covers

- What port numbers do and their ranges
- The difference between TCP and UDP
- How a TCP connection is set up: the 3-way handshake
- Connection states: LISTENING, ESTABLISHED, TIME_WAIT, CLOSE_WAIT
- Why "refused" and "timed out" are different signals
- Checking with `netstat` and `Get-NetTCPConnection`

## Port numbers: which program on the computer

If an IP address is a building's address, **a port number is the room number inside it.** One server can run a database, a web server, and Remote Desktop at the same time; the port number tells which program incoming data is for.

Ports range from 0 to 65535, and IANA divides them into three ranges.

| Range | Name | Use |
|---|---|---|
| 0 – 1023 | Well-known ports | HTTP 80, HTTPS 443, DNS 53, SMB 445 |
| 1024 – 49151 | Registered ports | MSSQL 1433, RDP 3389, many equipment communication programs |
| 49152 – 65535 | Dynamic (ephemeral) ports | Temporary numbers the OS picks for the client side of a connection |

A server waits on a fixed port, and **every time a client connects, the OS picks one of the dynamic ports as the source port.** Windows uses 49152–65535 by default. So a single connection is identified by five values:

> Protocol (TCP) + my IP + my port + remote IP + remote port

Several PCs can connect to the same server's port 1433 at once because the source side of those five values is different for each.

Here are ports you'll see often.

| Port | Protocol | Service |
|---|---|---|
| 53 | UDP / TCP | DNS |
| 67, 68 | UDP | DHCP (server 67, client 68) |
| 123 | UDP | NTP (time sync) |
| 161 | UDP | SNMP (device monitoring) |
| 445 | TCP | Windows file sharing (SMB) |
| 502 | TCP | Modbus TCP |
| 1433 | TCP | MSSQL default instance |
| 3389 | TCP | Remote Desktop (RDP) |

## TCP and UDP: registered mail vs flyers

The transport layer has two main protocols.

- **TCP (Transmission Control Protocol)** is **registered mail.** It sets up a connection before sending, gets an acknowledgment (ACK) for what arrives, resends anything lost, and puts out-of-order data back in order.
- **UDP (User Datagram Protocol)** is **a flyer.** No connection; it just throws the data out. It doesn't care whether it arrives or in what order. In exchange, it's fast and lightweight.

| Aspect | TCP | UDP |
|---|---|---|
| Connection | Set up first | None |
| Delivery guarantee | ACKs, retransmission | None |
| Ordering | Guaranteed | None |
| Unit of data | Byte stream (no boundaries) | Datagram (one send = one chunk) |
| Broadcast | Not possible | Possible |
| Used for | Databases, file transfer, HSMS, Modbus TCP | DNS, DHCP, NTP, SNMP, device discovery |

Commands and data exchanged with equipment mostly use TCP, because nothing can go missing. When you don't know the other side's address, as in "every device on the network, please answer," you use UDP, which supports broadcast.

> [!NOTE]
> **UDP's "one send = one chunk" is the exact opposite of TCP.** In [part 1](/en/blog/osi-tcpip-layers/), we saw that TCP is a byte stream with no message boundaries, so `Read` may hand you half a message. With UDP, one `UdpClient.Receive` gets exactly what the other side sent in one `Send`, all of it. But if it's lost in transit, that whole chunk just vanishes, and nobody tells you. So when you send important data over UDP, the application has to build its own confirmation, such as numbering messages and waiting for replies.

## The 3-way handshake: how a TCP connection is set up

Before sending data, TCP sets up a connection with three exchanges.

![The client sends SYN, the server answers with SYN+ACK, and the client sends ACK, putting the connection in the ESTABLISHED state](/images/tcp-udp-ports/handshake.svg)

1. **SYN**: client → server. "I'd like to connect."
2. **SYN + ACK**: server → client. "Sure, I'll connect too."
3. **ACK**: client → server. "Got it."

When `tcpClient.Connect("192.168.10.30", 1433)` returns in C#, it means these three exchanges succeeded. To close, each side sends a **FIN** and receives an ACK.

## Reading connection states

A connection has a state name at each stage. These are the names `netstat` shows.

| State | Meaning | Usually where |
|---|---|---|
| LISTENING | Waiting for connections | A server program has opened a port |
| SYN_SENT | Sent SYN, waiting for a reply | A client trying to connect |
| ESTABLISHED | Connected, data flowing | Both sides |
| CLOSE_WAIT | The other side closed, but I haven't yet | The side opposite the one that closed first |
| TIME_WAIT | I closed first and am waiting briefly | The side that closed first |

> [!WARNING]
> **A pile-up of CLOSE_WAIT connections is almost always a bug in your own program.** CLOSE_WAIT means "the other side has already closed the connection, but my code hasn't called `Close()` (or `Dispose()`) yet." The OS holds on to the connection until the application closes it. Reconnect logic for equipment often creates a new socket after an exception without closing the old one, and CLOSE_WAIT entries build up by the hundreds until resources run out. Always close sockets in `using` or `finally`. **TIME_WAIT, on the other hand, is normal.** The side that closed first waits a short while (about 2 minutes by default on Windows) to clean up any late packets, and the entry goes away on its own.

## "Refused" and "timed out" are different signals

A failed connection can fail in two ways. Telling them apart cuts the list of causes in half.

![If the port is closed, the server replies with RST at once and you get error 10061 immediately; if a firewall drops the packets, there's no answer and you get 10060 timed out after about 21 seconds](/images/tcp-udp-ports/refused-vs-timeout.svg)

- **Refused immediately** (`SocketException` 10061, "No connection could be made because the target machine actively refused it"): the packet reached the server PC. But no program is listening on that port, so the server's OS answered with **RST**: "nobody here." **The network is fine; the server program is down or the port number is wrong.**
- **Fails after a long wait** (`SocketException` 10060, timed out): the client sent SYN, got no answer at all, retried a few times, and gave up. By default Windows keeps retrying for about 21 seconds. **Someone in the middle is dropping the packets** (a firewall), the other side is off, or [there's no route](/en/blog/gateway-routing/).

> [!TIP]
> **Windows Firewall doesn't send an RST when it blocks; it drops silently.** So if the server program is running fine but there's no inbound firewall rule, the client sees "timed out," not "refused." Conversely, an immediate "refused" means you got through the firewall, so there's no need to dig through firewall rules. That said, some firewall appliances are configured to send RST deliberately when they block, so if there's a firewall appliance in between, check its settings too.

## TCP may not notice a dead connection

Back to the opening question: why does the program still say "Connected" after you unplug the equipment?

> [!WARNING]
> **While nothing is being sent, TCP has no way to know the other side has disappeared.** If a cable is pulled or a device loses power suddenly, no FIN or RST ever arrives. The side that sends data finds out only after retransmissions keep failing for a while, and **the side that only waits to receive can stay ESTABLISHED forever.** That's why equipment communication programs add their own **heartbeat**, exchanging "are you there?" at regular intervals. HSMS in SECS communication sends Linktest messages periodically for exactly this reason. TCP Keep-Alive exists, but on Windows it waits 2 hours of silence by default before the first probe, which is far too slow for monitoring equipment. Shorten the interval yourself or use an application-level heartbeat.

## Try it yourself

> [!NOTE]
> The output below is an **example** to show the format. Addresses and PIDs are example values.

### See connections with netstat

```powershell
netstat -ano | findstr :1433
```

```text
  TCP    0.0.0.0:1433           0.0.0.0:0              LISTENING       4212
  TCP    192.168.10.30:1433     192.168.10.20:50123    ESTABLISHED     4212
  TCP    192.168.10.30:1433     192.168.10.21:50877    ESTABLISHED     4212
```

| Column | Meaning |
|---|---|
| Local Address | My IP:port. `0.0.0.0` means "on all my IPs" |
| Foreign Address | Remote IP:port |
| State | A state from the table above |
| PID | Process ID of the program that owns the connection (match it in Task Manager's Details tab) |

The first line is waiting on port 1433; the next two are two PCs connected, each from its own source port.

### Easier in PowerShell

```powershell
# Only connections on port 1433
Get-NetTCPConnection -LocalPort 1433

# How many CLOSE_WAIT connections
(Get-NetTCPConnection -State CloseWait).Count

# Include the name of the program using the port
Get-NetTCPConnection -LocalPort 1433 -State Listen |
    ForEach-Object { Get-Process -Id $_.OwningProcess }
```

### Check that a port is open (TCP only)

```powershell
Test-NetConnection 192.168.10.30 -Port 1433
```

This is the command from [part 1](/en/blog/osi-tcpip-layers/). `Test-NetConnection` only tests TCP connections. **UDP has no connection, so you can't check whether it's "open" this way.** For UDP, send a real request and see whether a reply comes back: `Resolve-DnsName` for DNS, `w32tm /stripchart` for NTP, and so on.

## On the floor

- **Write down the exact error.** Knowing whether it's 10061 (refused) or 10060 (timed out) alone splits the problem into "server program side" or "network/firewall side."
- **On the server, check LISTENING first with `netstat -ano`.** If the server program isn't listening on the expected port, there's no point looking at the network. If it's listening only on `127.0.0.1:port`, connections work from the same PC but are refused from others.
- **If an equipment communication program gets slower the longer it runs, count its CLOSE_WAIT connections.** It's the most common trace of a socket leak.

> [!TIP]
> **If you exchange short commands with equipment frequently, consider `TcpClient.NoDelay = true`.** By default TCP uses the Nagle algorithm, which holds small packets briefly to send them together. That's efficient for bulk transfers, but in "send a command, wait for the reply" equipment communication it can interact with the other side's delayed ACK and add tens to hundreds of milliseconds per exchange. If responses are late by a suspiciously consistent amount, this combination is worth suspecting.

## Summary

- **A port says which program on the computer.** Servers use fixed ports; clients use dynamic ports chosen by the OS.
- **TCP is registered mail with connections, ACKs, retransmission, and ordering; UDP is a connectionless flyer.**
- A TCP connection is set up with SYN → SYN+ACK → ACK.
- **Piling-up CLOSE_WAIT means your code isn't closing sockets**; TIME_WAIT is normal.
- **For 10061 refused, look at the server program first; for 10060 timed out, look at the network or firewall first.**
- TCP may not notice a dead connection while idle. Equipment communication needs a heartbeat.

| To check | Command |
|---|---|
| Port connections and states | `netstat -ano`, `Get-NetTCPConnection` |
| Is the server listening? | `Get-NetTCPConnection -State Listen` |
| Can TCP reach a remote port? | `Test-NetConnection <IP> -Port <port>` |
| Which program owns a port | `OwningProcess` → `Get-Process` |

## References

- [RFC 9293 - Transmission Control Protocol (TCP)](https://www.rfc-editor.org/rfc/rfc9293)
- [RFC 768 - User Datagram Protocol](https://www.rfc-editor.org/rfc/rfc768)
- [IANA - Service Name and Transport Protocol Port Number Registry](https://www.iana.org/assignments/service-names-port-numbers/service-names-port-numbers.xhtml)
- [Microsoft Learn - netstat](https://learn.microsoft.com/en-us/windows-server/administration/windows-commands/netstat)
- [Microsoft Learn - Get-NetTCPConnection](https://learn.microsoft.com/en-us/powershell/module/nettcpip/get-nettcpconnection)
- [Microsoft Learn - Windows Sockets Error Codes](https://learn.microsoft.com/en-us/windows/win32/winsock/windows-sockets-error-codes-2)
