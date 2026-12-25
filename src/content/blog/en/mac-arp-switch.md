---
title: '🌐 [Network] MAC Addresses, ARP, and How Switches Forward Frames'
description: 'How MAC addresses are structured, how ARP turns an IP into a MAC, and how a switch learns its MAC address table, plus broadcast domains and why networks get split.'
pubDate: 2026-12-27
category: infra
tags: ['network', 'mac', 'arp', 'switch', 'til']
series: 사내 서버망 구축 공부
draft: false
---

You replace a machine with a new one and give it exactly the same IP as before. For a few minutes nothing can talk to it, and then suddenly everything works. This happens a lot on factory floors. Same IP, same cable, so why?

The answer lies below IP, in **MAC addresses and ARP**. In [part 1](/en/blog/osi-tcpip-layers/), we said L2 is the layer that hands traffic to the next device on the same network. This post looks at how that "delivery within one network" actually happens.

## What this post covers

- What a MAC address looks like and what it means
- ARP, which finds a MAC address from an IP address
- How a switch learns its MAC address table and forwards frames
- The difference between hubs, switches, and routers
- Broadcast domains and why networks get split
- Checking with `arp -a` and `Get-NetNeighbor`

## A MAC address: the name tag on a NIC

A **MAC address** is a 48-bit address attached to every network interface card (NIC). It's written as six groups of two hex digits, like `00-11-22-AA-BB-CC`. Windows separates them with hyphens (`-`); Linux and network gear use colons (`:`) or dots (`.`), but it's the same value.

A MAC address has two parts.

| Part | Length | Meaning |
|---|---|---|
| First 3 bytes (OUI) | 24 bits | Manufacturer ID, assigned to each vendor by the IEEE |
| Last 3 bytes | 24 bits | A serial number the vendor gives each NIC |

If an IP address is like a street address that says where you are, a MAC address is closer to **a person's name**. Move to a different network and the name stays the same. But a name alone doesn't tell you which neighborhood someone lives in. So IP is used to find your way across networks, and MAC is used to actually knock on the door within one network.

Remember one special MAC address: **`FF-FF-FF-FF-FF-FF` is the broadcast address.** It means "everyone on this network."

> [!TIP]
> **If there's a device on the network you can't identify, look up the first six hex digits (the OUI) to find the vendor.** When `arp -a` shows an IP but you have no idea what it is, checking the OUI against the IEEE registry or an OUI lookup site usually tells you whether it's a PLC vendor, an industrial PC, or a home router someone plugged in. Note that virtual machines and smartphones sometimes generate random MACs; addresses whose second hex digit is 2, 6, A, or E (locally administered addresses) won't map to a vendor.

## ARP: finding the MAC address for an IP

PC A (`192.168.10.20`) wants to send data to a server (`192.168.10.30`) on the same network. It knows the IP, but to build a frame it needs the server's **MAC address**. That's what **ARP (Address Resolution Protocol)** is for.

![PC A broadcasts an ARP request, and only the server with that IP replies by unicast with its MAC address](/images/mac-arp-switch/arp-sequence.svg)

1. **ARP request (broadcast)**: PC A shouts to the whole network: "Who has 192.168.10.30? Tell 192.168.10.20."
2. Every device on the network hears it, but devices with a different IP ignore it.
3. **ARP reply (unicast)**: only the server answers PC A directly: "192.168.10.30 is at 00-11-22-AA-BB-CC."
4. PC A stores this pair in its **ARP cache** and, for a while, sends straight away without asking again.

When the destination is on another network, ARP asks for **the gateway's MAC address** instead of the destination's. As we saw in the [previous post](/en/blog/gateway-routing/), traffic for other networks goes to the gateway first.

> [!WARNING]
> **The ARP cache is why a replaced machine with the same IP is briefly unreachable.** Nearby PCs and the gateway still remember "this IP belongs to the old machine's MAC," so they keep sending frames to a MAC that no longer exists. Once the cache entry expires, they ask again, and things start working. Normally a new device sends a **gratuitous ARP** when it comes up ("this IP is now my MAC") to fix caches immediately, but some devices don't send it, or ignore it when received. If you're in a hurry, delete that entry from an elevated prompt on the PC with `arp -d <IP>`, and ask the network team to clear the gateway's cache.

Windows also uses ARP when it gets a new IP. It first asks whether anyone is already using that IP, and if someone answers, it treats it as an **IP conflict** and doesn't use the address. The "(Duplicate)" label from [part 2](/en/blog/ip-subnet-cidr/) comes from this check.

## Switches: devices that learn which port to use

The device that actually moves frames within a network is the **switch**. A switch doesn't know at first who's on which port. It **learns** as frames pass through.

![The switch records each incoming frame's source MAC and port in its MAC address table, forwards known destinations to one port, and floods unknown destinations to all ports](/images/mac-arp-switch/switch-learning.svg)

1. **Learning**: when a frame arrives, the switch records the **source MAC** and the incoming port in its **MAC address table**: "..:11:11 is on port 1."
2. **Forwarding**: if the **destination MAC** is in the table, the frame goes out that port only.
3. **Flooding**: if the destination MAC isn't known yet, the frame goes out every port except the one it came in on. Broadcasts (`FF-FF-...`) also go to every port.
4. **Aging**: MACs that haven't been seen for a while are removed from the table. Many switches default to about 300 seconds.

Because of this, while PC A and the server are talking, PC B doesn't receive their frames. Each port carries its own conversation, so several pairs can talk at once.

### Hubs, switches, and routers

| Device | Layer | Decides by | What it does |
|---|---|---|---|
| Hub | L1 | Nothing | Copies every signal to every port. Rarely used today |
| Switch (L2) | L2 | MAC address | Forwards within one network, only to the destination port |
| Router / L3 switch | L3 | IP address | Connects networks to each other |

## Broadcast domains: how far a shout carries

Broadcasts like ARP requests spread across the whole network, no matter how many switches they pass. But **routers don't forward broadcasts.** So the area a broadcast reaches is one network (subnet), called a **broadcast domain**.

> [!NOTE]
> **Leave hundreds of devices on one flat network, and broadcasts keep knocking on every one of them.** ARP, DHCP, device discovery packets and so on are all broadcasts, so as the device count grows, so does the number of "not for me" packets every device has to process. Low-powered PLCs and embedded devices are sensitive to this load. Worse is when a miswired cable creates a loop between switches: broadcasts circle the loop endlessly (a broadcast storm) and the entire network stops at once. Splitting networks into reasonable sizes keeps such problems inside one area. A switch's STP (Spanning Tree) feature prevents loops, but cheap switches on equipment networks sometimes don't have it.

## Try it yourself

> [!NOTE]
> The output below is an **example** to show the format. All addresses are example values.

### See the ARP cache with arp -a

```powershell
arp -a
```

```text
Interface: 192.168.10.20 --- 0x5
  Internet Address      Physical Address      Type
  192.168.10.1          00-11-22-33-44-01     dynamic
  192.168.10.30         00-11-22-aa-bb-cc     dynamic
  192.168.10.255        ff-ff-ff-ff-ff-ff     static
  224.0.0.22            01-00-5e-00-00-16     static
```

| Column | Meaning |
|---|---|
| Internet Address | IP address |
| Physical Address | The MAC address for that IP |
| Type | dynamic = learned via ARP (expires), static = fixed |

`192.168.10.255` is the broadcast address and `224.x.x.x` is for multicast, so they're static from the start. Only devices you've talked to recently show up as dynamic. **A device missing from `arp -a` isn't "not there"; it just hasn't talked to you recently.** Send it one `ping` and look again.

### See the state too with Get-NetNeighbor

```powershell
Get-NetNeighbor -AddressFamily IPv4 | Where-Object State -ne 'Permanent'
```

PowerShell shows each entry's state (`Reachable`, `Stale`, `Unreachable`, and so on). `Unreachable` means it asked and got no answer: the other device is off, or there's no L2 connectivity.

### Clear the cache

```powershell
# Requires an elevated prompt
arp -d 192.168.10.30   # one entry
arp -d *               # everything
```

## On the floor

- **If a replaced machine is unreachable**, suspect ARP before the IP. On a PC that talks to it, use `arp -a` to check whether the IP's MAC is the new machine's; if it's the old MAC, clear the cache.
- **If you suspect an IP conflict**, ping each of the two devices in turn and watch whether the MAC in `arp -a` changes. If the same IP keeps flipping between MACs, it's a conflict.
- **If an unknown device shows up**, look up its vendor by OUI. Someone plugging in a home router that hands out DHCP addresses, so devices get the wrong IPs, happens more often than you'd think.

## Summary

- **A MAC address is a 48-bit name tag on a NIC.** The first 24 bits identify the vendor (OUI).
- Frames within a network are actually sent by MAC. **ARP turns an IP into a MAC.** Requests are broadcast; replies are unicast.
- A switch **learns from source MACs and forwards by destination MAC.** If it doesn't know, it sends to everyone.
- **Routers don't forward broadcasts.** The reach of a broadcast is one network.
- Right after replacing a machine, suspect the ARP cache and check with `arp -a` and `arp -d`.

| To do this | Command |
|---|---|
| See the ARP cache | `arp -a` |
| See states too | `Get-NetNeighbor -AddressFamily IPv4` |
| Delete an entry | `arp -d <IP>` (elevated) |
| See my MAC | Physical Address in `ipconfig /all`, `getmac` |

## References

- [RFC 826 - An Ethernet Address Resolution Protocol](https://www.rfc-editor.org/rfc/rfc826)
- [RFC 5227 - IPv4 Address Conflict Detection](https://www.rfc-editor.org/rfc/rfc5227)
- [IEEE Registration Authority - OUI](https://standards.ieee.org/products-programs/regauth/)
- [Microsoft Learn - arp](https://learn.microsoft.com/en-us/windows-server/administration/windows-commands/arp)
- [Microsoft Learn - Get-NetNeighbor](https://learn.microsoft.com/en-us/powershell/module/nettcpip/get-netneighbor)
