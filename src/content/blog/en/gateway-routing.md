---
title: '🌐 [Network] Default Gateways and Routing Tables: How Traffic Reaches Other Networks'
description: 'What a default gateway does, how to read a routing table, the longest prefix match rule, and practical use of route print, tracert, and static routes.'
pubDate: 2026-12-26
category: infra
tags: ['network', 'routing', 'gateway', 'til']
series: 사내 서버망 구축 공부
draft: false
---

In the [previous post](/en/blog/ip-subnet-cidr/), we saw that a PC sends directly when the destination is on the same network, and hands traffic to the **default gateway** when it isn't. But what happens after that hand-off? How does the gateway know the way, and what happens when it doesn't?

At work, problems like "devices on the same network can talk, but the server room is unreachable" mostly live in this area. This post covers **routing**, the thing that connects one network to another.

## What this post covers

- What exactly a default gateway is
- How a router picks a path: the routing table
- The rule for choosing among several matching routes: longest prefix match
- Reading your PC's routing table with `route print`
- Following the path with `tracert`
- Sending only specific ranges another way: static routes

## The default gateway: the exit out of your neighborhood

Inside an apartment complex, you can walk to a neighbor's door. To go to another neighborhood, though, you have to leave through the main gate. Ask the guard at the gate how to get somewhere, and they'll point you the right way.

On a network, **that main gate is the default gateway.** Everything leaving your network goes to the gateway first. The gateway is usually a **router** or an **L3 switch**, and the gateway address is the IP that device has on your network.

![A router sits between the 192.168.10.0/24 and 192.168.20.0/24 networks, and PCs on each side use the router's address on their own network as the default gateway](/images/gateway-routing/two-networks.svg)

**A router has one foot in each network.** The router in the picture is `192.168.10.1` on the left network and `192.168.20.1` on the right. So the PCs on the left use `.10.1` as their gateway, and the server on the right uses `.20.1`. This is why the gateway must be an address inside your own network: the exit has to be in your neighborhood for you to use it.

When PC A (`192.168.10.20`) sends data to the server (`192.168.20.30`), it flows like this.

1. PC A works out that the server is on another network. So it **keeps the destination IP as the server**, uses ARP to find the MAC address of the gateway `192.168.10.1`, and sends the frame to that MAC.
2. The router receives the frame and looks at the IP header. The destination is `192.168.20.30`, on the right-hand network it's directly attached to.
3. The router uses ARP on the right-hand network to find the server's MAC and sends a new frame.

This is exactly the scene from [part 1](/en/blog/osi-tcpip-layers/): "the IP address stays the same, but the MAC address changes at every router."

## The routing table: directions by destination

A router keeps a table of where to send each destination. That's the **routing table**. In fact, **your PC has a routing table too.** The default gateway is just one line in it.

A line in a routing table looks like this.

| Field | Meaning | Example |
|---|---|---|
| Destination | Which network the traffic is going to | `192.168.20.0/24` |
| Next hop (gateway) | Who to hand it to for that network | `192.168.10.1` |
| Interface | Which NIC to send it out of | `192.168.10.20` |
| Metric | Priority when there are several routes to the same destination (lower wins) | `25` |

Two kinds of lines are special.

- **`0.0.0.0/0`**: means "every destination." This is the default gateway line. If no other line matches, traffic goes here. That's why it's called the **default route**.
- **On-link**: your own network, reachable directly with no next hop. It doesn't go through the gateway.

## When several lines match: longest prefix match

One destination can match several lines at once; `0.0.0.0/0` matches everything, after all. The rule is simple: **the most specific line wins, meaning the one with the biggest /number.** This is called **longest prefix match**.

![For destination 10.20.5.7, the /0, /8, and /16 routes all match, but the longest one, /16, is chosen](/images/gateway-routing/longest-prefix.svg)

The destination `10.20.5.7` matches `0.0.0.0/0`, `10.0.0.0/8`, and `10.20.0.0/16`. The /16 is the longest, so traffic goes to `192.168.10.254`. The metric only comes into play between routes with the same /number.

> [!TIP]
> **This rule is what makes "send everything to the office gateway, except one range that goes to another router" possible.** Leave the default route (/0) alone and add a more specific route like `10.20.0.0/16`, and only that range takes the new path while everything else keeps going the usual way. Setting the gateway on only one NIC of a dual-NIC equipment PC and handling the other ranges with static routes works on the same principle. The flip side: one specific route someone added long ago can send a particular server down the wrong path. If exactly one range mysteriously fails, check the routing table for a route longer than that range first.

## Routing is decided separately in each direction

This is the most commonly missed point. **The path a request takes and the path the reply takes are decided independently.** Even if your PC has a route to the server, communication fails if the server side has no route back to your network.

> [!WARNING]
> **If you add a new subnet and "requests go out but no reply comes back," suspect the return path first.** Say you create an equipment network `10.20.0.0/16` and add a route on the office router: "for 10.20, go to the equipment router." Requests from office PCs reach the equipment. But if the equipment router doesn't know the way to the office network `192.168.10.0/24`, the equipment's reply goes out the equipment router's default route, the wrong way. **Routes always have to be added in pairs, on both routers.** If there's a firewall in between, it also needs routes and policies in both directions. And if traffic passes through different firewalls on the way out and on the way back (asymmetric routing), each firewall sees only half the connection and may block the reply.

## Try it yourself

> [!NOTE]
> The output below is an **example** to show the format. All addresses and names are example values, and the real output will differ on your PC.

### See the routing table with route print

```powershell
route print -4
```

```text
IPv4 Route Table
===========================================================================
Active Routes:
Network Destination        Netmask          Gateway       Interface  Metric
          0.0.0.0          0.0.0.0     192.168.10.1    192.168.10.20     25
        127.0.0.0        255.0.0.0         On-link         127.0.0.1    331
     192.168.10.0    255.255.255.0         On-link     192.168.10.20    281
    192.168.10.20  255.255.255.255         On-link     192.168.10.20    281
   192.168.10.255  255.255.255.255         On-link     192.168.10.20    281
===========================================================================
Persistent Routes:
  None
```

Here's how to read it.

| Line | Meaning |
|---|---|
| `0.0.0.0 / 0.0.0.0 → 192.168.10.1` | Default route. If nothing else matches, go to the gateway |
| `127.0.0.0 / 255.0.0.0 → On-link` | Loopback. Myself |
| `192.168.10.0 / 255.255.255.0 → On-link` | My network. Direct, no gateway |
| `192.168.10.20 / 255.255.255.255` | My own IP (/32) |
| `192.168.10.255 / 255.255.255.255` | My network's broadcast address |
| Persistent Routes | Routes added with `route -p` that survive a reboot |

In PowerShell, `Get-NetRoute -AddressFamily IPv4` shows the same information.

### Follow the path with tracert

```powershell
tracert -d 192.168.20.30
```

```text
Tracing route to 192.168.20.30 over a maximum of 30 hops

  1    <1 ms    <1 ms    <1 ms  192.168.10.1
  2     1 ms    <1 ms    <1 ms  192.168.20.30

Trace complete.
```

`tracert` lists the routers along the way, one per line. Each line is a **hop**. In the example, traffic goes through one gateway (`192.168.10.1`) and then reaches the server. `-d` skips turning IPs into names, so results come back faster.

`tracert` sends packets with a **TTL (Time To Live, the number of hops left)** starting at 1 and going up by one each time. Every router decrements the TTL as it forwards a packet; when it hits 0, the router drops the packet and sends back an ICMP message saying "this packet's lifetime ended here." `tracert` collects those replies to draw the path.

> [!TIP]
> **Seeing `* * * Request timed out.` in `tracert` doesn't mean the path is broken at that hop.** That router or firewall may simply be configured not to send ICMP replies. What actually matters is **which hop was the last to reply** and **whether the destination is ever reached after it.** As a bonus, the TTL in a `ping` reply hints at what's on the other end. Windows usually starts at 128 and Linux at 64, so a reply TTL of 127 means a Windows host one router away.

### Send only a specific range another way: static routes

If the equipment network `10.20.0.0/16` has to go through the router at `192.168.10.254`, add it from an elevated PowerShell like this.

```powershell
# -p: persistent route that survives a reboot
route -p add 10.20.0.0 mask 255.255.0.0 192.168.10.254

# The same thing, PowerShell style
New-NetRoute -DestinationPrefix "10.20.0.0/16" -InterfaceAlias "Ethernet" -NextHop 192.168.10.254
```

Remove it with `route delete 10.20.0.0`. **Without `-p`, the route disappears on reboot.** It's safer to test without `-p` first and make it persistent once you've confirmed it works.

## On the floor

Factories often have separate office, server, and equipment networks, connected by L3 switches or firewalls. When something breaks, narrow it down like this.

1. **Do devices on the same network work?** If so, L2 is fine. The problem is between networks.
2. **Can you `ping` the gateway?** If not, check your PC's gateway setting, IP, and mask first.
3. **Where does `tracert` stop?** The device right after that point likely doesn't know the way or is blocking.
4. **Is there a return path?** Check that the routers and firewalls on the other side have a route and an allow policy back to your network.

When you report it to the equipment or network team, saying **"the gateway responds, but tracert stops after hop 2"** instead of "the server doesn't work" tells them exactly which device to check.

## Summary

- **The default gateway is the exit out of your network.** It's usually your network's address on a router or L3 switch.
- Routers and PCs both use a **routing table** to choose a path. The default gateway is one line: `0.0.0.0/0`.
- When several routes match, **the longest prefix (biggest /number)** wins. The metric comes second.
- **The outbound and return paths are separate.** Add routes in pairs on both sides.
- Read the table with `route print`, follow the path with `tracert`, and add static routes with `route -p add`.

| To do this | Command |
|---|---|
| See my routing table | `route print -4`, `Get-NetRoute` |
| See the routers along the way | `tracert -d <IP>` |
| Add a static route (persistent) | `route -p add <network> mask <mask> <next hop>` |
| Delete a static route | `route delete <network>` |

## References

- [RFC 1812 - Requirements for IP Version 4 Routers](https://www.rfc-editor.org/rfc/rfc1812)
- [RFC 4632 - Classless Inter-domain Routing (CIDR)](https://www.rfc-editor.org/rfc/rfc4632)
- [Microsoft Learn - route](https://learn.microsoft.com/en-us/windows-server/administration/windows-commands/route_ws2008)
- [Microsoft Learn - tracert](https://learn.microsoft.com/en-us/windows-server/administration/windows-commands/tracert)
- [Microsoft Learn - New-NetRoute](https://learn.microsoft.com/en-us/powershell/module/nettcpip/new-netroute)
