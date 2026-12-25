---
title: '🌐 [Network] How DNS Works: Turning Names into IP Addresses, and Internal DNS'
description: 'How DNS turns names into IPs, the Windows name resolution order (hosts file, cache, DNS server), A, CNAME, and PTR records, why nslookup and Resolve-DnsName differ, and naming an internal DNS zone.'
pubDate: 2026-12-29
category: infra
tags: ['network', 'dns', 'til']
series: 사내 서버망 구축 공부
draft: false
---

You move the database server to a new IP and update DNS. Some PCs connect to the new server; others keep going to the old one. Meanwhile `nslookup` shows the new IP, but the program still connects to the old one. Both problems become obvious once you know a little about DNS.

Up to [part 2](/en/blog/ip-subnet-cidr/), we talked only in IP addresses. But connection strings and config files often use **names** like `srv-db-01`. This post covers **DNS**, which turns names into IP addresses.

## What this post covers

- What DNS does and how names are structured
- How internet DNS finds an answer (recursive lookups)
- The order Windows uses to resolve a name: hosts file, cache, DNS server
- Common records: A, CNAME, PTR, SRV
- The crucial difference between `nslookup` and `Resolve-DnsName`
- What to watch out for when naming an internal DNS zone

## DNS: the internet's phone book

People remember names like `srv-db-01` or `example.com`; computers only talk to IP addresses like `192.168.10.30`. **DNS (Domain Name System)** connects the two. It's like tapping a name in your phone's contacts and having it dial the number.

Using names has another benefit: **you can keep the name even when the server's IP changes.** Hard-code IPs into dozens of programs' config files and you have to edit all of them every time a server moves. Use a name, and you only change it in DNS.

DNS names are hierarchical, separated by dots. **Further right means higher up.**

> `srv-db-01` . `corp` . `example` . `com` . (root)

The invisible dot at the far right is the **root**. Below it are **top-level domains (TLDs)** like `.com`, then a domain the company registered like `example.com`, and below that, any names the company wants to create.

## How internet DNS finds an answer

Your PC doesn't travel around the world's DNS servers itself. It just **asks its configured DNS server**, and that server goes looking on its behalf.

![The PC asks its DNS server, which goes to the root, then the .com servers, then the example.com servers to get the A record, in a recursive lookup](/images/dns-basics/dns-hierarchy.svg)

1. PC → DNS server: "What's the IP of `www.example.com`?" (usually over [UDP port 53](/en/blog/tcp-udp-ports/))
2. DNS server → root server: "Who handles `.com`?"
3. DNS server → `.com` server: "Who handles `example.com`?"
4. DNS server → the server responsible for `example.com` (the **authoritative** server): "What's the IP of `www`?" → gets the answer.
5. The DNS server returns the answer to the PC and **stores it in its cache.**

Looking things up on someone else's behalf like this is a **recursive query**. Once found, an answer stays in the cache for the **TTL (time to live)** set on the record, so the same question gets answered immediately.

## The order Windows uses to resolve a name

When a program tries to connect to `srv-db-01`, Windows looks for the answer in a fixed order. **It stops at the first place that answers.**

![When resolving a name, Windows checks the hosts file, the DNS cache, the DNS server, and then LLMNR and NetBIOS, using the first answer it finds](/images/dns-basics/resolve-order.svg)

1. **hosts file** (`C:\Windows\System32\drivers\etc\hosts`): a file where you write names and IPs by hand. If a name is here, DNS isn't even asked. (Windows actually preloads this file into the DNS cache.)
2. **DNS cache**: answers received recently. Until the TTL expires, the answer comes from here.
3. **DNS server**: the server listed under "DNS Servers" in `ipconfig /all`.
4. **LLMNR / NetBIOS**: for short, dotless names that DNS couldn't answer, Windows asks the local network by broadcast or multicast: "who has this name?" As we saw in [part 4](/en/blog/mac-arp-switch/), broadcasts don't cross routers, so this only finds devices on the same network.

> [!WARNING]
> **`nslookup` skips the hosts file and the DNS cache and asks the DNS server directly.** That's how you end up with "`nslookup` shows the new IP but the program goes to the old one": the program follows the order above and finds an answer in the hosts file or cache first. To see the answer a program actually gets, use `Resolve-DnsName` (it goes through the hosts file and cache by default), or just run `ping srv-db-01` and look at the IP on the first line. A line someone added to a hosts file for testing and forgot about can stay a source of outages for years.

> [!TIP]
> **On a network with no DNS server, like many equipment networks, using a name in a connection string can add seconds to every connection.** When the DNS server doesn't respond, Windows retries over time, then tries LLMNR and NetBIOS in turn before it finds an answer or gives up. That time is added straight onto program startup and reconnects. On a network without DNS, **use the IP directly, or pin the name in the hosts file.** If you use the hosts file, document which PCs have which entries.

## Common records

A DNS server stores **records** for each name. Each type does something different.

| Record | Meaning | Example |
|---|---|---|
| A | Name → IPv4 address | `srv-db-01` → `192.168.10.30` |
| AAAA | Name → IPv6 address | |
| CNAME | Name → another name (alias) | `mes-db` → `srv-db-01` |
| PTR | IP → name (reverse) | `192.168.10.30` → `srv-db-01` |
| SRV | Service location (which server, which port) | How Active Directory finds domain controllers |
| MX | Mail server | |

> [!TIP]
> **Point programs at a role name backed by a CNAME instead of a server's real name, and server swaps get easy.** For example, have every program connect to `mes-db`, and in DNS make `mes-db` a CNAME for `srv-db-01`. When you later move to a new server `srv-db-02`, you change one CNAME. **The trick is to lower the TTL in advance.** With a one-hour TTL, PCs keep using the old cached answer for up to an hour after the change. A day before the switch, drop the TTL to about 5 minutes, and raise it again once the switch is done.

## Naming an internal DNS zone

To give your internal servers names, you create an **internal DNS zone**. Which domain name you use matters more than you might think.

| Approach | Example | Verdict |
|---|---|---|
| A subdomain of a domain the company owns | `corp.example.com` | Recommended. Never collides with internet names |
| `.local` | `example.local` | Best avoided (see below) |
| Any made-up name | `factory.lan`, `mes.corp` | Risk of colliding with a real internet domain someday |

> [!WARNING]
> **`.local` was once a common choice for internal domains, but it's now reserved for mDNS (multicast DNS) (RFC 6762).** Apple devices, some Linux systems, printers, and IoT devices try to resolve names ending in `.local` by local multicast instead of asking the DNS server, so they can fail to find `.local` names registered in your internal DNS. If you're starting fresh, a subdomain of the company domain (something like `corp.example.com`) is the safe choice. Microsoft recommends the same for Active Directory domain names. If you already use `.local`, there's no need to change it right away, but now you know why some devices can't resolve those names.

## Try it yourself

> [!NOTE]
> The output below is an **example** to show the format. All names and addresses are example values.

### Resolve-DnsName: see the answer a program gets

```powershell
Resolve-DnsName srv-db-01.corp.example.com
```

```text
Name                           Type   TTL   Section    IPAddress
----                           ----   ---   -------    ---------
srv-db-01.corp.example.com     A      3600  Answer     192.168.10.30
```

`TTL` is how many seconds this answer stays in the cache. In the example, one hour.

### nslookup: ask the DNS server directly

```powershell
nslookup srv-db-01.corp.example.com
```

```text
Server:  dns01.corp.example.com
Address:  192.168.10.5

Name:    srv-db-01.corp.example.com
Address:  192.168.10.30
```

The first two lines show **which DNS server answered.** To ask a specific DNS server, add its IP at the end, as in `nslookup name 192.168.10.5`.

### View and clear the cache

```powershell
ipconfig /displaydns   # show the cache
ipconfig /flushdns     # clear the cache
Clear-DnsClientCache   # PowerShell equivalent
```

If you changed DNS and a PC still goes to the old IP, clear that PC's cache and try again. Failed lookups are also cached for a while, so if a name "didn't exist a moment ago but I just added it," clear the cache to see it right away.

### Reverse lookup

```powershell
Resolve-DnsName 192.168.10.30
```

This finds a name from an IP. It only works if a PTR record exists. It's handy when a log shows only an IP and you want to know which server it is.

## On the floor

- **If a name won't connect, try the IP.** If the IP works and only the name fails, the problem is DNS, not the network.
- **Check the IP on the first line of `ping name`.** It's the fastest way to see where a program will actually go. If it's not what you expect, suspect the hosts file and the cache first.
- **Lower the TTL before swapping servers.** Having a list of PCs ready to tell "run `ipconfig /flushdns`" right after the switch also helps.

## Summary

- **DNS is a phone book that turns names into IPs.** With names, you don't have to change configs when a server's IP changes.
- The PC only asks its DNS server; the DNS server looks things up starting from the root and **caches the answer for the TTL.**
- Windows checks **hosts file → cache → DNS server → LLMNR/NetBIOS**, in that order.
- **`nslookup` skips the hosts file and cache.** Check the answer a program gets with `Resolve-DnsName` or `ping`.
- For internal DNS names, **a subdomain of the company domain** is safer than `.local`.

| To do this | Command |
|---|---|
| The answer a program gets | `Resolve-DnsName <name>`, `ping <name>` |
| Ask a DNS server directly | `nslookup <name> [DNS server]` |
| View / clear the cache | `ipconfig /displaydns`, `ipconfig /flushdns` |
| Find a name from an IP | `Resolve-DnsName <IP>` |
| hosts file location | `C:\Windows\System32\drivers\etc\hosts` |

## References

- [RFC 1034 - Domain Names: Concepts and Facilities](https://www.rfc-editor.org/rfc/rfc1034)
- [RFC 1035 - Domain Names: Implementation and Specification](https://www.rfc-editor.org/rfc/rfc1035)
- [RFC 6762 - Multicast DNS](https://www.rfc-editor.org/rfc/rfc6762)
- [Microsoft Learn - Resolve-DnsName](https://learn.microsoft.com/en-us/powershell/module/dnsclient/resolve-dnsname)
- [Microsoft Learn - nslookup](https://learn.microsoft.com/en-us/windows-server/administration/windows-commands/nslookup)
- [Microsoft Learn - Selecting the forest root domain](https://learn.microsoft.com/en-us/windows-server/identity/ad-ds/plan/selecting-the-forest-root-domain)
