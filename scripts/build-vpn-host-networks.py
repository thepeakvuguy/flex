#!/usr/bin/env python3
"""Build data/vpn-host-networks.json.

Counts known VPN server addresses (from public provider lists collected by
X4BNet/lists_vpn) on each hosting ASN (X4BNet's datacenter ASN list, mapped
with iptoasn.com). ASNs that carry many known VPN servers let the site mark
addresses on that network as a possible VPN host network when the live
providers only see "hosting".
"""

import bisect
import collections
import datetime
import gzip
import ipaddress
import json
import pathlib
import re
import urllib.request

UA = {'User-Agent': 'flex-ip-lookup/1.0'}
X4B = 'https://raw.githubusercontent.com/X4BNet/lists_vpn/main'
PROVIDERS = {
    'Proton VPN': f'{X4B}/input/vpn/ips/protonvpn.txt',
    'Mullvad': f'{X4B}/input/vpn/ips/mullvadvpn.txt',
    'PIA': f'{X4B}/input/vpn/ips/pia.txt',
}
MIN_SERVERS = 30


def fetch(url):
    request = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(request, timeout=60) as response:
        return response.read()


def load_ranges(raw, version):
    starts, ends, asns = [], [], []
    for line in raw.decode('utf-8', 'replace').splitlines():
        parts = line.split('\t')
        if len(parts) < 3:
            continue
        starts.append(int(ipaddress.ip_address(parts[0])))
        ends.append(int(ipaddress.ip_address(parts[1])))
        asns.append(parts[2])
    return starts, ends, asns


def asn_for(ip, tables):
    number = int(ipaddress.ip_address(ip))
    starts, ends, asns = tables[6 if ':' in ip else 4]
    index = bisect.bisect_right(starts, number) - 1
    if index >= 0 and number <= ends[index]:
        return asns[index]
    return None


def main():
    v4 = load_ranges(gzip.decompress(fetch('https://iptoasn.com/data/ip2asn-v4.tsv.gz')), 4)
    v6 = load_ranges(gzip.decompress(fetch('https://iptoasn.com/data/ip2asn-v6.tsv.gz')), 6)
    tables = {4: v4, 6: v6}

    datacenter_asns = set()
    for line in fetch(f'{X4B}/input/datacenter/ASN.txt').decode('utf-8', 'replace').splitlines():
        match = re.match(r'\s*AS(\d+)\b', line)
        if match:
            datacenter_asns.add(match.group(1))

    # One listed server network counts once per provider (by its first address).
    seen = set()
    counts = collections.defaultdict(lambda: collections.defaultdict(int))
    for brand, url in PROVIDERS.items():
        for line in fetch(url).decode('utf-8', 'replace').splitlines():
            text = line.split('#', 1)[0].strip()
            if not text:
                continue
            try:
                network = ipaddress.ip_network(text, strict=False)
            except ValueError:
                continue
            asn = asn_for(str(network.network_address), tables)
            key = (brand, str(network))
            if asn and asn not in ('0', 'NA') and key not in seen:
                seen.add(key)
                counts[asn][brand] += 1

    hosts = {}
    for asn, brands in counts.items():
        total = sum(brands.values())
        if asn in datacenter_asns and total >= MIN_SERVERS:
            hosts[asn] = {
                'servers': total,
                'brands': dict(sorted(brands.items(), key=lambda item: (-item[1], item[0]))),
            }

    payload = {
        'updated': datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ'),
        'source': 'X4BNet/lists_vpn provider server lists, ASN map from iptoasn.com',
        'minServers': MIN_SERVERS,
        'hosts': dict(sorted(hosts.items(), key=lambda item: -item[1]['servers'])),
    }
    target = pathlib.Path(__file__).resolve().parent.parent / 'data' / 'vpn-host-networks.json'
    target.write_text(json.dumps(payload, separators=(',', ':')) + '\n', encoding='utf-8')
    print(f'{target}: {len(hosts)} host networks')
    print('AS49981:', hosts.get('49981'))


if __name__ == '__main__':
    main()
