---
title: '🌐 [Network] OSI and TCP/IP Layers, Explained for Real-World Work'
description: 'Understand the OSI 7-layer and TCP/IP 4-layer models with a parcel delivery analogy, then troubleshoot each layer with ipconfig, ping, and Test-NetConnection.'
pubDate: 2026-12-14
category: infra
tags: ['network', 'osi', 'tcp-ip', 'til']
series: 사내 서버망 구축 공부
draft: false
---

"I can't connect to the server." If you write software, you hear this all the time. But that one sentence tells you nothing about where the problem is. The cable might be unplugged. The IP settings might be wrong. A firewall might be blocking the port. Or the server program might simply not be running.

**A network layer model is a map that helps you split "where is the problem?" into smaller questions.** It can feel like something you memorize for an exam, but in practice it's a very handy tool: it tells you what to check, and in what order, when something breaks. In this post, the focus is on using the layers, not memorizing them.

## What this post covers

- Why networks are split into layers, using a parcel delivery analogy
- How the OSI 7-layer model and the TCP/IP 4-layer model relate
- The address and device that belong to each layer (MAC, IP, port)
- How data gets wrapped as it moves down the layers (encapsulation)
- Checking each layer with `ipconfig`, `ping`, and `Test-NetConnection`

## Why split it into layers? A parcel delivery analogy

Imagine you're sending a gift to a friend by courier.

1. **You pick a gift and write a card.** Only you and your friend care about what's inside.
2. **You box it up and write the recipient's address on it.** From here on, the courier doesn't need to know what's in the box. The address is all that matters.
3. **The courier routes it through regional hubs.** Which hubs it passes through is the courier's call.
4. **A truck actually drives it down the road.** The driver only needs to know the way to the next hub.

Each step **does its own job and hands off to the steps above and below in an agreed way.** If the truck is swapped for a plane, you, the one choosing the gift, don't have to care. Splitting roles like this means you can change or fix one part without disturbing the rest.

Networks work the same way. A program just says "send this data to that server," and the layers below share the work of adding addresses, finding a route, and turning everything into electrical signals. This division of labor is called a **layer model**.

> [!NOTE]
> **As a C# developer, the boundary you work at sits exactly between L4 and L7.** You hand `TcpClient` or `Socket` an IP and a port and write bytes; the OS does everything below that (L2 to L4): adding headers, finding the route, building frames. That's why the same code runs unchanged over wired Ethernet, Wi-Fi, or a VPN. The flip side: **anything that goes wrong below the socket usually gets squashed into a single `SocketException` or a timeout in your code.** That's why the exception message alone rarely tells you the cause, and why the layer-by-layer checks later in this post matter.

## The OSI 7-layer and TCP/IP 4-layer models

There are two well-known layer models.

- **OSI 7-layer model**: a reference model published by the International Organization for Standardization (ISO). Think of it as the shared vocabulary for describing networks. Terms like "L3 switch" and "L4 load balancer" come from here.
- **TCP/IP 4-layer model**: how the internet and company networks actually work today. It's described in RFC 1122, one of the internet standards documents.

![The OSI 7 layers and TCP/IP 4 layers side by side, with the address and device used at each layer](/images/osi-tcpip-layers/layers-compare.svg)

They aren't competitors. They're closer to **the same thing viewed at different resolutions.** TCP/IP folds OSI's top three layers (application, presentation, session) into a single application layer, and the bottom two (data link, physical) into a single link layer.

| OSI layer | TCP/IP layer | What it does | Data unit |
|---|---|---|---|
| L7 Application, L6 Presentation, L5 Session | Application | The content programs exchange | Data (message) |
| L4 Transport | Transport | Which program (port) to deliver to, and how reliably | Segment (TCP) / Datagram (UDP) |
| L3 Network | Internet | Which computer (IP) to deliver to, and by which route | Packet |
| L2 Data Link | Link | Hand-off to the next device on the same network (MAC) | Frame |
| L1 Physical | Link | Actual transmission as electrical, optical, or radio signals | Bits |

> [!TIP]
> **The layer number in a device's name tells you how far into the headers it reads to make a decision.** An L2 switch looks only as far as the MAC address and forwards within one network. An L3 switch reads the IP header and routes between networks. An L4 load balancer looks at the port to spread traffic across servers. With this in mind, you can answer questions like "why can't two different subnets talk on a network with only L2 switches?" right away: if nothing reads the IP header, nothing can carry traffic across networks.

## The address and device at each layer

Just as a parcel has both a "recipient address" and a "next hub," a network uses a different address at each layer. Telling these apart is the most important part in practice.

### L2: MAC addresses and switches

A **MAC address** is a unique number burned into a network interface card (NIC). It looks like `00-11-22-33-44-55`: six groups of hex digits, 48 bits in total. In a building analogy, it's like the unit number on a door inside one apartment block.

A **switch** reads this MAC address and decides which port to send a frame out of, within the same network. A switch can do its job without knowing anything about IP addresses.

### L3: IP addresses and routers

An **IP address** is a logical address like `192.168.10.20`. You can change it in your settings. The first part says "which network," and the rest says "which device on that network."

A **router** reads the IP address and finds the way to another network. When an office PC can reach a server on a different subnet, it's because a router (or an L3 switch) in between connects the two.

### L4: Port numbers and firewalls

If the IP address says "which computer," the **port number** says "which program on that computer." Ports range from 0 to 65535, and many services have a well-known default. For example, MSSQL listens on 1433 by default, and Remote Desktop (RDP) uses 3389.

A **firewall** mostly looks at IPs and ports to allow or block traffic. So if "the IP is reachable but the program can't connect," the firewall is a good first suspect.

| Layer | Address | Example | Device that mainly uses it |
|---|---|---|---|
| L2 | MAC address | `00-11-22-33-44-55` | Switch |
| L3 | IP address | `192.168.10.20` | Router, L3 switch |
| L4 | Port number | `1433` | Firewall |

> [!WARNING]
> **Windows Firewall rules apply per network profile (Domain, Private, Public).** When Windows sees a network as "unidentified," as often happens with an equipment network that has no internet access, the profile frequently ends up as Public. An inbound rule you opened only for the Private profile then does nothing. If you're sure you added the rule and the port is still blocked, check the current profile first with `Get-NetConnectionProfile`. Also, firewalls are stateful: replies to connections you started go back in without any extra rule. What gets blocked is almost always **inbound**, where the other side opens the connection.

## Data gets wrapped as it moves down: encapsulation

Now let's see how data actually moves. On the sending side, data goes from the top layer down, and **each layer adds its own header in front.** This is called **encapsulation**.

![Application data gets a TCP header, then an IP header, then an Ethernet header, becoming a segment, a packet, and a frame](/images/osi-tcpip-layers/encapsulation.svg)

1. **Application layer**: the program creates the data to send, for example an SQL query request.
2. **Transport layer**: adds a TCP header containing the **source and destination ports**. Now it's a segment.
3. **Internet layer**: adds an IP header containing the **source and destination IP addresses**. Now it's a packet.
4. **Link layer**: adds an Ethernet header and a trailer (FCS, a value used for error checking). The header contains the **source and destination MAC addresses**. Now it's a frame, which is turned into electrical signals and sent down the cable.

The receiving side goes the other way, from the bottom up, stripping off one header at a time. This is called **decapsulation**. In the end, the receiving program gets only the data that was originally sent.

Here's an interesting detail. **The IP addresses stay the same from source to destination, but the MAC addresses change at every router.** A MAC address only gets you to the very next device. It's like a parcel: the recipient address on the box never changes, but it switches trucks at every hub.

> [!TIP]
> **Encapsulation explains a classic equipment-communication bug: "the data I receive arrives cut off."** An Ethernet frame usually carries an IP packet of up to 1500 bytes (the MTU). Take away 20 bytes each for the IP and TCP headers and you're left with about 1460 bytes of data. Larger messages get split across several segments, and several small messages can also arrive bundled together. **TCP is a byte stream; it does not preserve message boundaries.** So `NetworkStream.Read` can return fewer bytes than you asked for, and you must never assume that one read equals one message. This is exactly why HSMS, the transport standard for SECS equipment communication, puts a 4-byte length field in front of every message: the receiver keeps reading until it has that many bytes, and only then does it have a complete message.

## Try it yourself: commands to check each layer

Let's check each layer on Windows. Open Command Prompt (cmd) or PowerShell.

> [!NOTE]
> The output below is an **example** to show the format. All IP addresses, MAC addresses, and names are example values, and the real output will differ on your PC.

### L1 to L3: see your settings with ipconfig /all

```powershell
ipconfig /all
```

```text
Ethernet adapter Ethernet:

   Connection-specific DNS Suffix  . :
   Description . . . . . . . . . . . : (NIC name)
   Physical Address. . . . . . . . . : 00-11-22-33-44-55
   DHCP Enabled. . . . . . . . . . . : No
   IPv4 Address. . . . . . . . . . . : 192.168.10.20(Preferred)
   Subnet Mask . . . . . . . . . . . : 255.255.255.0
   Default Gateway . . . . . . . . . : 192.168.10.1
   DNS Servers . . . . . . . . . . . : 192.168.10.5
```

Here's how to read each line by layer.

| Line | Layer | Meaning |
|---|---|---|
| Adapter missing, or "Media disconnected" | L1 | Cable unplugged, or no link |
| Physical Address | L2 | Your NIC's MAC address |
| IPv4 Address, Subnet Mask | L3 | Your IP, and the range of the network you're on |
| Default Gateway | L3 | The exit (router) used to reach other networks |
| DNS Servers | L7 | The server that turns names into IPs |

**If you see "Media disconnected," there's no point checking the layers above.** Start with the cable and the link light on the switch port.

### L2: see your neighbors with arp -a

```powershell
arp -a
```

The ARP table stores pairs that say "this IP belongs to the device with this MAC address." If you see a MAC address next to your gateway's IP, you've at least had L2 communication with the gateway on the same network.

### L3: check IP connectivity with ping

```powershell
ping 192.168.10.1
```

`ping` uses ICMP, an L3 protocol, to ask "are you there?" If a reply comes back, there's a path all the way to that IP.

> [!WARNING]
> **Don't trust a ping result on its own, in either direction.** Windows Firewall often doesn't accept ICMP echo requests by default (the rule is `File and Printer Sharing (Echo Request - ICMPv4-In)`), so ping can fail even when the server is perfectly fine. And a successful ping only proves L3; it doesn't mean the service port is open. Also, ping sends small packets, so MTU problems that only break large transfers won't show up with a plain ping. In that case, use something like `ping -f -l 1472 <IP>`, setting don't-fragment (-f) and size (-l), to see whether a full 1500-byte packet gets through intact.

### L4: check a port with Test-NetConnection

This is the most useful command when the IP is reachable but the program can't connect. Run it in PowerShell.

```powershell
Test-NetConnection 192.168.10.30 -Port 1433
```

```text
ComputerName     : 192.168.10.30
RemoteAddress    : 192.168.10.30
RemotePort       : 1433
InterfaceAlias   : Ethernet
SourceAddress    : 192.168.10.20
TcpTestSucceeded : True
```

The last line, `TcpTestSucceeded`, is what matters.

- **True**: a TCP connection to that port opens. The network is fine; if there's still a problem, it's at the application layer (accounts, settings, program errors).
- **False**: you can reach the IP, but the port is closed or blocked. Most likely the server program isn't running, it's using a different port, or a firewall is blocking it.

## On the floor: check from the bottom up

When communication between an equipment PC and a server drops, the order is the same. **Start at the bottom layer and work your way up.** If a lower layer is broken, nothing above it can work.

![The order of checks from L1 link up to L7 application, with how to check each layer](/images/osi-tcpip-layers/troubleshoot-order.svg)

1. **L1**: Is the cable plugged in, and is the switch port light on? Does `ipconfig` show "Media disconnected"?
2. **L2**: Does `arp -a` show the MAC address of the gateway or the other device?
3. **L3**: Are the IP and subnet mask set correctly? Does `ping` get through? (Remember the firewall may block it.)
4. **L4**: Does `Test-NetConnection` show the port is open?
5. **L7**: If everything up to here is fine, the network is innocent. Look at the service status, the program logs, and the connection settings.

On a factory floor, equipment is often in production, so you can't just restart things whenever you like. That's why **being able to say "everything is fine up to layer X" narrows things down dramatically when you talk to the equipment or network team.** "L3 works, but the port test is False" gets to a fix much faster than "it won't connect."

## Summary

- A layer model is a map that splits up the network's roles. Use it as **a tool that tells you where to look first when something breaks.**
- OSI 7 layers is the shared vocabulary; TCP/IP 4 layers is how things actually run.
- L2 is MAC addresses and switches, L3 is IP addresses and routers, L4 is port numbers and firewalls.
- When sending, headers are added (encapsulation); when receiving, they're removed (decapsulation).
- To find a problem, start at the bottom: link → `arp -a` → `ping` → `Test-NetConnection` → the program.

| Layer | Key question | How to check |
|---|---|---|
| L1 | Is the cable connected? | Cable, port light, `ipconfig` |
| L2 | Can I see neighbors on the same network? | `arp -a` |
| L3 | Is there a path to the other IP? | `ipconfig /all`, `ping` |
| L4 | Is that program's port open? | `Test-NetConnection -Port` |
| L7 | Is the program responding correctly? | Service status, logs, settings |

## References

- [RFC 1122 - Requirements for Internet Hosts: Communication Layers](https://www.rfc-editor.org/rfc/rfc1122)
- [ISO/IEC 7498-1: OSI Basic Reference Model](https://www.iso.org/standard/20269.html)
- [Microsoft Learn - ipconfig](https://learn.microsoft.com/en-us/windows-server/administration/windows-commands/ipconfig)
- [Microsoft Learn - Test-NetConnection](https://learn.microsoft.com/en-us/powershell/module/nettcpip/test-netconnection)
