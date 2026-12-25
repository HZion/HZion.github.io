---
title: '🌐 [Network] IP Addresses, Subnet Masks, and CIDR (/24) Explained'
description: 'Break an IP address down into binary, then learn how subnet masks and CIDR (/24, /26) decide whether two devices are on the same network, how many hosts fit, and which ranges are private.'
pubDate: 2026-12-25
category: infra
tags: ['network', 'ip', 'subnet', 'cidr', 'til']
series: 사내 서버망 구축 공부
draft: false
---

You change an equipment PC's IP from `192.168.1.50` to `192.168.10.50`, and suddenly it can't talk to the machine right next to it. Same cable, same switch. You only changed one number. Why?

The answer is the **subnet mask**. Whether two devices are on "the same network" isn't decided by the IP address alone; you have to look at the IP address and the subnet mask together. In the [previous post](/en/blog/osi-tcpip-layers/), we said L3 is the layer that deals with IP addresses. This time, let's take an IP address apart.

## What this post covers

- What an IP address really looks like (32 bits, binary)
- How a subnet mask separates the "neighborhood" from the "house number"
- How CIDR notation (/24, /16, /26) maps to masks
- Calculating how many devices fit on a network
- Private IP ranges and special addresses (169.254, 127)
- How a computer decides whether a destination is "on the same network"
- Checking your own PC's network range with commands

## An IP address is a 32-bit number

The four dot-separated numbers in `192.168.10.20` are just a human-friendly way to write it. Inside the computer, it's **32 ones and zeros (32 bits)**. Split those 32 bits into four groups of 8, convert each group to decimal, and join them with dots. That's why each group can only hold 0 to 255. Each group is called an **octet**.

| Decimal | 192 | 168 | 10 | 20 |
|---|---|---|---|---|
| Binary | 11000000 | 10101000 | 00001010 | 00010100 |

Like a street address, an IP address has two parts.

- **Network part**: which neighborhood. Devices in the same neighborhood can reach each other directly.
- **Host part**: which house in that neighborhood. It identifies each device within the network.

The catch is that **the IP address alone doesn't tell you where the neighborhood ends and the house number begins.** Is the neighborhood of `192.168.10.20` `192.168.10` or `192.168`? The IP address doesn't say. The subnet mask draws that line.

## The subnet mask: the line between network and host

A **subnet mask** is also 32 bits. It starts with a run of 1s and switches to 0s at some point, all the way to the end. **Positions with a 1 are the network part; positions with a 0 are the host part.**

Written in binary, `255.255.255.0` is 24 ones followed by 8 zeros. So the first three octets are the neighborhood, and the last octet is the house number.

The computer combines the IP address and the mask with a **bitwise AND** to get the neighborhood, called the **network address**. AND gives 1 only when both bits are 1. Where the mask is 1, the IP bit survives; where the mask is 0, it's wiped to 0.

![IP address 192.168.10.20 and subnet mask 255.255.255.0 written in binary and ANDed together to produce the network address 192.168.10.0](/images/ip-subnet-cidr/ip-mask-bits.svg)

The result, `192.168.10.0`, is the neighborhood this PC belongs to. If another PC gives `192.168.10.0` with the same mask, they're neighbors.

> [!TIP]
> **When a mask octet isn't 255 or 0, convert just that octet to binary.** A mask octet can only be one of nine values: 0, 128, 192, 224, 240, 248, 252, 254, 255 (the 1s have to be contiguous from the left). For example, in `255.255.255.192` the last octet is `11000000`, so the first two bits of that octet are network bits, and the last octet splits into blocks of 64: .0, .64, .128, .192. **Just remember "256 minus the mask value" is the block size for that octet**, and most of these become mental math (256 − 192 = 64).

## CIDR: writing the mask as /number

`255.255.255.0` is long, so people usually **count the 1s and write `/24`**. This is **CIDR notation** (Classless Inter-Domain Routing). Writing `192.168.10.20/24` gives the IP and the mask in one go.

| CIDR | Subnet mask | Addresses | Usable hosts |
|---|---|---|---|
| /16 | 255.255.0.0 | 65,536 | 65,534 |
| /23 | 255.255.254.0 | 512 | 510 |
| /24 | 255.255.255.0 | 256 | 254 |
| /25 | 255.255.255.128 | 128 | 126 |
| /26 | 255.255.255.192 | 64 | 62 |
| /27 | 255.255.255.224 | 32 | 30 |
| /30 | 255.255.255.252 | 4 | 2 |

**The bigger the number, the smaller the network.** A longer network part leaves fewer bits for host numbers.

## How many devices fit on one network?

If the host part has n bits, there are 2ⁿ addresses. A /24 has 8 host bits, so 2⁸ = 256 addresses. But **two of them can't be assigned to devices.**

- **Network address**: all host bits 0. It's the name of the neighborhood itself. (`192.168.10.0`)
- **Broadcast address**: all host bits 1. It means "everyone in this neighborhood." (`192.168.10.255`)

So the number of usable hosts is **2ⁿ − 2**: 254 for a /24, 62 for a /26.

![One 192.168.10.0/24 network split into two /25 networks and four /26 networks, with the address range of each](/images/ip-subnet-cidr/cidr-sizes.svg)

Split a /24 into four /26 networks, and even though they're all `192.168.10.x`, **.63 and .64 end up on different networks.** They're next to each other numerically, but traffic between them has to go through a router.

> [!NOTE]
> **The 2ⁿ − 2 rule has exceptions.** A /31 has only two addresses, so by the formula it would hold zero hosts. But on a point-to-point link between two routers, the standard allows using both addresses with no network or broadcast address (RFC 3021). A /32 is a one-address "network" used to point at a single host. In a firewall rule, `10.0.10.5/32` means "this one IP only." So don't be thrown when you see /32 in firewall or routing settings.

## Private IP ranges and special addresses

Public IPs used on the internet must be unique worldwide. Inside companies and factories, we use **private IP addresses** instead. Private IPs can't go straight out to the internet, but any company can reuse them freely. The standard document RFC 1918 defines three ranges.

| Range | CIDR | From – To | Typical use |
|---|---|---|---|
| 10.x.x.x | 10.0.0.0/8 | 10.0.0.0 – 10.255.255.255 | Large companies, many subnets |
| 172.16 – 172.31 | 172.16.0.0/12 | 172.16.0.0 – 172.31.255.255 | Mid-size networks, virtualization, containers |
| 192.168.x.x | 192.168.0.0/16 | 192.168.0.0 – 192.168.255.255 | Home routers, small offices |

> [!WARNING]
> **172.16.0.0/12 isn't just 172.16.x.x; it runs all the way to 172.31.x.x.** With /12, only the first 4 bits of the second octet are network bits, so 172.16 through 172.31 (16 values) form one range. Conversely, `172.32.x.x` is *not* private; it's public. Get this wrong in a network design and you may end up using a public range internally, which then makes real external servers in that range unreachable. Also, Docker uses `172.17.0.0/16` for its default bridge network, so if you put your company network on 172.17, routes from PCs running Docker to your internal servers can get tangled.

Besides private ranges, two special addresses are worth knowing.

- **127.0.0.1 (loopback)**: "myself." Used when programs on the same PC talk to each other. The whole `127.0.0.0/8` block is loopback.
- **169.254.x.x (link-local)**: a temporary address Windows assigns itself when it couldn't get an IP from a DHCP server.

> [!TIP]
> **If `ipconfig` shows 169.254.x.x, it's not an "IP setting problem"; it's a sign that the PC couldn't talk to a DHCP server.** So before fixing the IP by hand, check the cable, the switch port, and the DHCP server. On the other hand, on a network that has no DHCP server by design, like many equipment networks, leaving a device on "obtain an IP address automatically" will always give you 169.254. Devices on those networks need static IPs.

## How a computer decides "same network or not"

Back to the opening question. Before sending data to an IP, a PC does this calculation.

![Flow where the destination IP and my IP are each ANDed with the mask: if equal, send directly; if not, send to the default gateway](/images/ip-subnet-cidr/same-network.svg)

1. Compare **destination IP AND my mask** with **my IP AND my mask**.
2. **If equal, it's the same network.** Find the destination's MAC address with ARP and send directly.
3. **If different, it's another network.** Don't send directly; hand it to the **default gateway (router)**.

Let's plug in the opening scenario. I changed my PC to `192.168.10.50/24`, and the machine next to it is `192.168.1.60/24`.

- Destination IP: `192.168.1.60` AND `255.255.255.0` = `192.168.1.0`
- My network: `192.168.10.50` AND `255.255.255.0` = `192.168.10.0`

They're different, so the PC treats the neighbor as "another network" and sends to the gateway. If the equipment network has no router, the data has nowhere to go. **Physically they're on the same switch, but logically they're now in different neighborhoods.**

> [!WARNING]
> **When two devices have different masks, you get a weird "works in only one direction" problem.** Say A is `192.168.10.20/24` and B is `192.168.10.200/25`. From A's point of view, B is inside `192.168.10.0/24`, so it's the same network. A sends directly, and B receives the request. But from B's point of view, A (.20) is outside its own network `192.168.10.128/25` (.128 – .255). So B doesn't reply directly to A; it sends the reply to its gateway. If there's no gateway, or the gateway doesn't know the way, the reply disappears. A packet capture on B shows **the request coming in and the reply going out somewhere else.** That's why, when traffic fails, you should check both sides' masks, not just the IPs.

## Try it yourself: calculate your PC's network range

> [!NOTE]
> The output below is an **example** to show the format. All IP addresses and names are example values, and the real output will differ on your PC.

### See your IP and mask with ipconfig

```powershell
ipconfig
```

```text
Ethernet adapter Ethernet:

   Connection-specific DNS Suffix  . :
   IPv4 Address. . . . . . . . . . . : 192.168.10.20
   Subnet Mask . . . . . . . . . . . : 255.255.255.0
   Default Gateway . . . . . . . . . : 192.168.10.1
```

### See the CIDR length with Get-NetIPAddress

PowerShell shows the mask directly as a /number (PrefixLength).

```powershell
Get-NetIPAddress -AddressFamily IPv4 | Select-Object InterfaceAlias, IPAddress, PrefixLength
```

```text
InterfaceAlias               IPAddress      PrefixLength
--------------               ---------      ------------
Ethernet                     192.168.10.20            24
Loopback Pseudo-Interface 1  127.0.0.1                 8
```

`127.0.0.1/8` is the loopback we just saw. Every Windows PC has it.

### Do the math

From the result above (`192.168.10.20/24`), your network looks like this.

| Item | Value | How to get it |
|---|---|---|
| Network address | 192.168.10.0 | Set the host part (last octet) to all 0s |
| Broadcast address | 192.168.10.255 | Set the host part to all 1s |
| Assignable range | 192.168.10.1 – 192.168.10.254 | Everything in between |
| Number of hosts | 254 | 2⁸ − 2 |

Fill in the same table with your own PC's result. Then check whether the IP you want to reach is inside the "assignable range." That tells you right away whether you can reach it directly or need to go through the gateway.

## On the floor: assigning static IPs to equipment

Most devices on an equipment network use static IPs. The usual mistakes are almost always the same.

1. **Mask typo**: enter `255.255.0.0` where it should be `255.255.255.0`, and that one device thinks it's on a /16 network. This is a classic cause of the "one direction only" problem above.
2. **Duplicate IP**: give a device an IP that's already in use, and the two devices take turns dropping off. When Windows detects a conflict, `ipconfig` shows "(Duplicate)" next to the IPv4 address. That's why every network should have an **IP register** (a table of which IP is used by which device).
3. **Gateway on a different network**: the gateway must be inside your own network range. If you're `192.168.10.20/24` and set the gateway to `192.168.1.1`, you'll never get out to other networks.

> [!WARNING]
> **On an equipment PC with two NICs (office network + equipment network), set a default gateway on only one of them.** If both NICs have a gateway, Windows ends up with two "default exits to other networks" and picks one by metric (priority). Traffic meant for an office server can then go out the equipment side, causing intermittent drops. Usually you set the gateway only on the office NIC, and if you must reach other subnets on the equipment side, add a static route for just those ranges with `route -p add`.

## Summary

- An IP address is 32 bits. The four dotted octets are just a human-readable form.
- **A subnet mask is the line between the neighborhood (network) and the house number (host).** AND it with the IP to get the network address.
- CIDR `/24` is the number of 1s in the mask. The bigger the number, the smaller the network.
- Usable hosts = 2ⁿ − 2. The network and broadcast addresses can't be assigned.
- Company networks use private ranges (10/8, 172.16/12, 192.168/16). 169.254 means DHCP failed.
- Same network: send directly. Different network: send to the gateway. Mismatched masks cause one-way traffic.

| Question | Look at | Calculation |
|---|---|---|
| What's my neighborhood? | IP + mask | IP AND mask |
| How many hosts fit? | /number | 2^(32 − number) − 2 |
| Is the other device a neighbor? | Its IP | Its IP AND my mask = my network address? |
| Block size of a mask octet? | Mask value | 256 − mask value |

## References

- [RFC 1918 - Address Allocation for Private Internets](https://www.rfc-editor.org/rfc/rfc1918)
- [RFC 4632 - Classless Inter-domain Routing (CIDR)](https://www.rfc-editor.org/rfc/rfc4632)
- [RFC 950 - Internet Standard Subnetting Procedure](https://www.rfc-editor.org/rfc/rfc950)
- [RFC 3021 - Using 31-Bit Prefixes on IPv4 Point-to-Point Links](https://www.rfc-editor.org/rfc/rfc3021)
- [Microsoft Learn - Get-NetIPAddress](https://learn.microsoft.com/en-us/powershell/module/nettcpip/get-netipaddress)
