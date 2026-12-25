---
title: '🌐 [Network] How DHCP Works: Automatic IP Assignment (DORA), Leases, Reservations, and When to Use Static IPs'
description: 'How DHCP hands out IPs with DORA, lease times and renewal (T1, T2), choosing between reservations and static IPs, DHCP relay, and rogue DHCP servers, from a practical point of view.'
pubDate: 2026-12-30
category: infra
tags: ['network', 'dhcp', 'til']
series: 사내 서버망 구축 공부
draft: false
---

The DHCP server crashes on Friday evening, and nothing goes wrong all weekend. Then, starting Monday morning, people call one by one saying they can't get online. The server died three days ago, so why is it blowing up only now?

In [part 2](/en/blog/ip-subnet-cidr/), we set an IP, mask, and gateway by hand. You can't do that one by one for dozens of office PCs. **DHCP** does it for you. This post covers how DHCP hands out IPs, and how to decide between DHCP and static IPs in a factory.

## What this post covers

- What DHCP does and what information it hands out
- The four steps of getting an IP: DORA
- Lease times and renewal (T1, T2)
- Reservations vs static IPs: which to use when
- Using DHCP across routers: DHCP relay
- Why a router someone plugged in can wreck the network
- Checking with `ipconfig /release` and `/renew`

## DHCP: a server that lends out IPs

**DHCP (Dynamic Host Configuration Protocol)** automatically hands out an IP address and network settings when a device joins the network. A library is a good analogy: the DHCP server **lends (leases)** IP addresses like books, and if you don't renew before the due date, it takes the address back and lends it to someone else.

DHCP hands out more than an IP. It sends all of this together.

| Information | DHCP option number | Example |
|---|---|---|
| IP address | (base) | `192.168.10.50` |
| Subnet mask | 1 | `255.255.255.0` |
| Default gateway (router) | 3 | `192.168.10.1` |
| DNS servers | 6 | `192.168.10.5` |
| DNS domain name | 15 | `corp.example.com` |
| Lease time | 51 | 8 days |

On the DHCP server you define the range of IPs to hand out, called a **scope** or **pool**. For example, out of `192.168.10.0/24`, hand out only `.100 – .200` and keep the rest for static IPs on servers and network gear.

## The four steps of getting an IP: DORA

When a new PC with no IP joins the network, it exchanges four messages, known by their initials as **DORA**.

![A PC with no IP broadcasts Discover, the DHCP server proposes an IP with Offer, the PC accepts with Request, and the server confirms with Ack](/images/dhcp-basics/dora.svg)

1. **Discover** (PC → everyone, broadcast): "Is there a DHCP server? I need an IP." The PC has no IP yet, so it sends from `0.0.0.0` to the broadcast address.
2. **Offer** (server → PC): "How about `192.168.10.50`? Here are the mask, gateway, and DNS."
3. **Request** (PC → everyone, broadcast): "I'll take `192.168.10.50`." It's broadcast so that, if several servers made offers, **all of them learn which server's offer was chosen.**
4. **Ack** (server → PC): "Confirmed. It's yours for 8 days."

DHCP uses UDP: port 67 on the server, 68 on the client. As we saw in [part 5](/en/blog/tcp-udp-ports/), you can't set up a connection when you don't even have an IP yet, so it starts with connectionless UDP broadcasts.

> [!TIP]
> **After receiving the Ack and before using the IP, Windows checks once more with ARP: "is anyone using this IP?"** If some device already has that IP configured statically, Windows declines the address and asks again. Put static IPs inside the DHCP range and you get these conflicts over and over. So **the DHCP range and the static IP block must never overlap.** Widening a DHCP scope until it overlaps existing static-IP devices is a common accident.

## Leases and renewal: extend before it runs out

An IP from DHCP comes with a **lease time.** The default on a Windows DHCP server is 8 days. The PC doesn't wait until the lease is over; it renews partway through.

![A lease timeline: at 50% (T1) the PC asks the original server to renew, at 87.5% (T2) it broadcasts to any server, and at 100% it loses the IP](/images/dhcp-basics/lease-timeline.svg)

| Point | Name | What the PC does |
|---|---|---|
| 50% | T1 (renew) | Asks the server that gave the IP directly (unicast): "please extend" |
| 87.5% | T2 (rebind) | If the original server doesn't answer, broadcasts to any DHCP server |
| 100% | Expired | If still no answer, gives up the IP |

The PC also tries to renew when it reboots or when the cable is plugged back in.

> [!WARNING]
> **The lease is why nothing seems to happen right after a DHCP server goes down.** PCs that already have an IP keep using it until their lease runs out. Then the PCs whose leases expire first, and the PCs that were off over the weekend and get turned on Monday, can't get an IP. So **the outage shows up days after the server failed, and at different times on different PCs.** When cause and symptom are this far apart in time, the cause is hard to find. Always include the DHCP server in monitoring, and for important networks, consider running two DHCP servers with failover. A shorter lease makes a server failure show up sooner; a longer lease rides out a server failure longer. Which is better depends on the network.

## Reservations vs static IPs: which to use when

For devices **whose IP must not change**, like servers and equipment, there are two options.

| Method | Configured on | Pros | Cons |
|---|---|---|---|
| **Static IP** | The device itself | Works even without a DHCP server. Suits equipment networks | Configured device by device; IP management gets scattered |
| **DHCP reservation** | The DHCP server | Managed in one place; gateway or DNS changes apply everywhere | Depends on the DHCP server; misses if the MAC changes |

The usual split looks like this.

- **Static IP**: DHCP servers, DNS servers, routers and switches, and **PLCs and equipment on the equipment network** (a DHCP failure must not affect production)
- **DHCP reservation**: printers, shared office PCs, and other things that need a fixed IP but aren't directly tied to production
- **Plain DHCP**: office PCs, laptops

> [!NOTE]
> **A DHCP reservation recognizes a device by its MAC address, so if the MAC changes, the reservation silently misses.** This happens when a NIC is replaced, when a laptop switches from wired to wireless (a different NIC means a different MAC), or when a virtual machine is recreated with a newly generated MAC. The device then gets any IP from the pool instead of its reserved one. If "the printer that worked yesterday suddenly doesn't," check whether its current MAC matches the one in the reservation. Recent Windows versions and smartphones may also use **random MAC addresses** on Wi-Fi, so reservations may not match wireless devices at all.

## DHCP relay: a DHCP server beyond the router

Discover is a broadcast, and as we saw in [part 4](/en/blog/mac-arp-switch/), **routers don't forward broadcasts.** So does every network need its own DHCP server?

No. Turn on **DHCP relay** on the router or L3 switch, and it picks up Discover messages on that network and forwards them by unicast to a DHCP server on another network. The router attaches information like "this request came from the `192.168.20.0/24` network," and the DHCP server uses it to pick an IP from the right scope. The feature has different names by vendor; on Cisco it's `ip helper-address`.

That's how a company network split into many subnets can still run on one or two DHCP servers.

## Rogue DHCP servers: the router someone plugged in

> [!DANGER]
> **If someone plugs a home router into an office or equipment network port, the whole network can go haywire.** Home routers have their DHCP server turned on by default. If that router's Offer arrives before the real DHCP server's, PCs get the wrong IP and gateway, like `192.168.0.x`. Those PCs then can't reach internal servers or the internet. The symptom is "some PCs, at random," which makes it hard to track down. If the **DHCP Server** line in `ipconfig /all` isn't a server you know, suspect this right away. Managed switches have a feature called **DHCP snooping** that only allows DHCP replies from designated ports, which prevents this kind of accident.

## Try it yourself

> [!NOTE]
> The output below is an **example** to show the format. Addresses and dates are example values.

### See the DHCP information you received

```powershell
ipconfig /all
```

```text
Ethernet adapter Ethernet:

   DHCP Enabled. . . . . . . . . . . : Yes
   IPv4 Address. . . . . . . . . . . : 192.168.10.150(Preferred)
   Subnet Mask . . . . . . . . . . . : 255.255.255.0
   Lease Obtained. . . . . . . . . . : Monday, December 21, 2026 8:58:12 AM
   Lease Expires . . . . . . . . . . : Tuesday, December 29, 2026 8:58:12 AM
   Default Gateway . . . . . . . . . : 192.168.10.1
   DHCP Server . . . . . . . . . . . : 192.168.10.5
   DNS Servers . . . . . . . . . . . : 192.168.10.5
```

| Line | What to check |
|---|---|
| DHCP Enabled | "Yes" means DHCP; "No" means a static IP |
| Lease Obtained / Expires | The lease period (8 days in the example) |
| DHCP Server | **The server that gave you the IP. Is it one you know?** |

### Get a new IP

```powershell
ipconfig /release   # give back the current IP
ipconfig /renew     # ask again (runs DORA again)
```

> [!WARNING]
> **Run `ipconfig /release` on a PC you're connected to over Remote Desktop, and the session drops instantly with no way back in.** The moment it gives up its IP, the PC disappears from the network. Remotely, run only `/renew` without `/release`, or run both on one line: `ipconfig /release && ipconfig /renew` in Command Prompt (cmd), or `ipconfig /release; ipconfig /renew` in Windows PowerShell. It's still risky, so doing it on site is safer when you can.

### If you got 169.254

If `/renew` leaves you with `169.254.x.x`, you got no answer from a DHCP server. It's the link-local address from [part 2](/en/blog/ip-subnet-cidr/). Check the cable, the switch port, the DHCP server, and (if the server is on another network) the DHCP relay settings, in that order.

## On the floor

- **Static IPs are the default for equipment networks.** To keep a DHCP server failure from turning into a production outage days later, devices that affect production shouldn't depend on DHCP.
- **Document the DHCP range and the static block separately.** For example: `.1 – .19` network gear, `.20 – .99` servers and fixed devices, `.100 – .200` DHCP, `.201 – .254` spare. Writing rules like these into the IP register cuts conflicts dramatically.
- **If "some PCs fail at random," check the DHCP Server line in `ipconfig /all` first.** If it's an IP you don't recognize, there's a rogue DHCP server.

## Summary

- **DHCP is a server that lends out the IP, mask, gateway, and DNS all at once.**
- Getting an IP goes **Discover → Offer → Request → Ack (DORA).** With no IP yet, it starts with broadcasts.
- The PC tries to **renew at 50% (T1) and rebind at 87.5% (T2)** of the lease. That's why a DHCP server failure shows up days later.
- Devices whose IPs must not change get **static IPs (equipment) or DHCP reservations (printers, etc.).** The pool and the static block must not overlap.
- Use **DHCP relay** for a DHCP server beyond a router, and **DHCP snooping** against rogue DHCP servers.

| To do this | Command |
|---|---|
| Check your IP and DHCP server | `ipconfig /all` |
| Release / renew the IP | `ipconfig /release`, `ipconfig /renew` |
| Check DHCP status in PowerShell | `Get-NetIPInterface -AddressFamily IPv4 \| Select InterfaceAlias, Dhcp` |

## References

- [RFC 2131 - Dynamic Host Configuration Protocol](https://www.rfc-editor.org/rfc/rfc2131)
- [RFC 2132 - DHCP Options and BOOTP Vendor Extensions](https://www.rfc-editor.org/rfc/rfc2132)
- [RFC 3046 - DHCP Relay Agent Information Option](https://www.rfc-editor.org/rfc/rfc3046)
- [Microsoft Learn - Dynamic Host Configuration Protocol (DHCP) overview](https://learn.microsoft.com/en-us/windows-server/networking/technologies/dhcp/dhcp-top)
- [Microsoft Learn - ipconfig](https://learn.microsoft.com/en-us/windows-server/administration/windows-commands/ipconfig)
